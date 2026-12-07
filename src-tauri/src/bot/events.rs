use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use azalea::app::{App, AppExit, Plugin, Update};
use azalea::core::entity_id::MinecraftEntityId;
use azalea::disconnect::DisconnectEvent;
use azalea::ecs::prelude::{Changed, MessageReader, MessageWriter, Query, Res, Resource, Without};
use azalea::entity::inventory::Inventory;
use azalea::entity::metadata::{Health, Player};
use azalea::entity::{LocalEntity, Position};
use azalea::join::ConnectionFailedEvent;
use azalea::packet::game::ReceiveGamePacketEvent;
use azalea::prelude::*;
use azalea::protocol::packets::game::ClientboundGamePacket;
use tauri::Emitter;

use super::inventory::{min_equipped_durability_from_inv, snapshot_inventory_from_inv};
use super::state::{
    AzaleaState, BotChatEventPayload, BotDeathEventPayload, BotDisconnectEventPayload,
    BotDurabilityEventPayload, BotHealthEventPayload, BotHitEventPayload, BotHungerEventPayload,
    BotInventoryEventPayload, BotNearbyPlayerEventPayload, BotXpEventPayload,
};

#[derive(Resource, Clone)]
struct CancelFlag(Arc<AtomicBool>);

pub struct ExitControlPlugin {
    pub auto_reconnect: bool,
    pub cancel_flag: Arc<AtomicBool>,
}

impl Plugin for ExitControlPlugin {
    fn build(&self, app: &mut App) {
        app.insert_resource(CancelFlag(self.cancel_flag.clone()))
            .add_systems(Update, (monitor_game_packets, monitor_inventory_changes));
        if self.auto_reconnect {
            app.add_systems(Update, exit_on_cancel);
        } else {
            app.add_systems(Update, exit_on_disconnect_or_fail);
        }
    }
}

fn monitor_inventory_changes(query: Query<(&AzaleaState, &Inventory), Changed<Inventory>>) {
    for (state, inv) in &query {
        if let Some(snap) = snapshot_inventory_from_inv(inv) {
            let mut last = state.last_inventory.lock().unwrap();
            if last.as_ref() != Some(&snap) {
                *last = Some(snap.clone());
                if let Some(app) = &state.app {
                    let _ = app.emit(
                        "bot-inventory",
                        BotInventoryEventPayload {
                            account_id: state.account_id.clone(),
                            items: snap.items,
                            empty_slots: snap.empty_slots,
                        },
                    );
                }
            }
        }
        if let Some(min_dur) = min_equipped_durability_from_inv(inv) {
            state.vitals.lock().unwrap().min_durability = Some(min_dur);
            let mut last = state.last_min_durability.lock().unwrap();
            if *last != Some(min_dur) {
                *last = Some(min_dur);
                if let Some(app) = &state.app {
                    let _ = app.emit(
                        "bot-durability",
                        BotDurabilityEventPayload {
                            account_id: state.account_id.clone(),
                            min_durability: min_dur,
                        },
                    );
                }
            }
        }
    }
}

fn monitor_game_packets(
    mut events: MessageReader<ReceiveGamePacketEvent>,
    query: Query<(&AzaleaState, Option<&MinecraftEntityId>, Option<&Health>)>,
) {
    for event in events.read() {
        let Ok((state, mc_id, health_comp)) = query.get(event.entity) else {
            continue;
        };
        touch_last_packet(state);
        match &*event.packet {
            ClientboundGamePacket::MerchantOffers(offers_pkt) => {
                *state.merchant_offers.lock().unwrap() =
                    Some((offers_pkt.container_id, offers_pkt.offers.clone()));
            }
            ClientboundGamePacket::DamageEvent(dmg_pkt) => {
                if mc_id.is_some_and(|id| *id == dmg_pkt.entity_id) {
                    try_emit_hit(state, 0.0, health_comp.map(|h| **h).unwrap_or(20.0));
                }
            }
            ClientboundGamePacket::SetHealth(hp_pkt) => {
                {
                    let mut vitals = state.vitals.lock().unwrap();
                    vitals.health = Some(hp_pkt.health);
                    vitals.food = Some(hp_pkt.food);
                }
                let prev_health = {
                    let mut last = state.last_health.lock().unwrap();
                    let prev = *last;
                    *last = Some(hp_pkt.health);
                    prev
                };
                if let Some(prev) = prev_health
                    && hp_pkt.health < prev
                {
                    try_emit_hit(state, prev - hp_pkt.health, hp_pkt.health);
                }
                if prev_health != Some(hp_pkt.health)
                    && let Some(app) = &state.app
                {
                    let _ = app.emit(
                        "bot-health",
                        BotHealthEventPayload {
                            account_id: state.account_id.clone(),
                            health: hp_pkt.health,
                        },
                    );
                }
                let prev_food = {
                    let mut last = state.last_food.lock().unwrap();
                    let prev = *last;
                    *last = Some(hp_pkt.food);
                    prev
                };
                if prev_food != Some(hp_pkt.food)
                    && let Some(app) = &state.app
                {
                    let _ = app.emit(
                        "bot-hunger",
                        BotHungerEventPayload {
                            account_id: state.account_id.clone(),
                            food: hp_pkt.food,
                        },
                    );
                }
            }
            ClientboundGamePacket::SetExperience(xp_pkt) => {
                state.vitals.lock().unwrap().xp_level = Some(xp_pkt.experience_level);
                let prev_lvl = {
                    let mut last = state.last_xp_level.lock().unwrap();
                    let prev = *last;
                    *last = Some(xp_pkt.experience_level);
                    prev
                };
                if prev_lvl != Some(xp_pkt.experience_level)
                    && let Some(app) = &state.app
                {
                    let _ = app.emit(
                        "bot-xp",
                        BotXpEventPayload {
                            account_id: state.account_id.clone(),
                            level: xp_pkt.experience_level,
                        },
                    );
                }
            }
            _ => {}
        }
    }
}

fn exit_on_cancel(cancel: Res<CancelFlag>, mut app_exit: MessageWriter<AppExit>) {
    if cancel.0.load(Ordering::Relaxed) {
        app_exit.write(AppExit::Success);
    }
}

fn exit_on_disconnect_or_fail(
    cancel: Res<CancelFlag>,
    mut failed: MessageReader<ConnectionFailedEvent>,
    mut disconnected: MessageReader<DisconnectEvent>,
    mut app_exit: MessageWriter<AppExit>,
) {
    if cancel.0.load(Ordering::Relaxed)
        || failed.read().next().is_some()
        || disconnected.read().next().is_some()
    {
        app_exit.write(AppExit::Success);
    }
}

const PACKET_TIMEOUT: Duration = Duration::from_secs(25);
const HIT_DEBOUNCE: Duration = Duration::from_millis(200);

fn touch_last_packet(state: &AzaleaState) {
    *state.last_packet_at.lock().unwrap() = Some(Instant::now());
}

fn try_emit_hit(state: &AzaleaState, damage: f32, health: f32) {
    let should_emit = {
        let mut last = state.last_hit_at.lock().unwrap();
        let ok = last.map(|t| t.elapsed() >= HIT_DEBOUNCE).unwrap_or(true);
        if ok {
            *last = Some(Instant::now());
        }
        ok
    };
    if should_emit && let Some(app) = &state.app {
        let _ = app.emit(
            "bot-hit",
            BotHitEventPayload {
                account_id: state.account_id.clone(),
                damage,
                health,
            },
        );
    }
}

pub async fn handle_azalea_event(
    bot: Client,
    event: Event,
    state: AzaleaState,
) -> Result<(), String> {
    match event {
        Event::Login => {
            *state.client.lock().unwrap() = Some(bot.clone());
            state.timed_out.store(false, Ordering::Relaxed);
            *state.last_health.lock().unwrap() = None;
            *state.last_hit_at.lock().unwrap() = None;
            *state.last_food.lock().unwrap() = None;
            *state.last_xp_level.lock().unwrap() = None;
            *state.last_min_durability.lock().unwrap() = None;
            *state.vitals.lock().unwrap() = Default::default();
            touch_last_packet(&state);
            {
                let mut status = state.status.lock().unwrap();
                status.connected = true;
                status.connecting = false;
                status.username = Some(bot.username());
            }
            if let Some(app) = &state.app {
                let status = state.status.lock().unwrap().clone();
                let _ = app.emit("bot-status", status);
            }
        }
        Event::Chat(m) => {
            touch_last_packet(&state);
            let text = m.message().to_string();
            if let Some(app) = &state.app {
                let _ = app.emit(
                    "bot-chat",
                    BotChatEventPayload {
                        account_id: state.account_id.clone(),
                        message: text,
                    },
                );
            }
        }
        Event::KeepAlive(_) => {
            touch_last_packet(&state);
        }
        Event::Disconnect(reason) => {
            *state.client.lock().unwrap() = None;
            *state.last_packet_at.lock().unwrap() = None;
            let was_timed_out = state.timed_out.swap(false, Ordering::Relaxed);
            let cancelled = state.cancel_flag.load(Ordering::Relaxed);
            let will_reconnect = state.auto_reconnect && !cancelled;
            {
                let mut status = state.status.lock().unwrap();
                status.connected = false;
                status.connecting = will_reconnect;
            }
            if let Some(app) = &state.app {
                let status = state.status.lock().unwrap().clone();
                let _ = app.emit("bot-status", status);
                if reason.is_some() || was_timed_out || !cancelled {
                    let base_reason = if was_timed_out {
                        "Connection timed out (no packets received from server for 25s).".to_string()
                    } else if let Some(reason) = reason {
                        reason.to_string()
                    } else {
                        "Connection lost.".to_string()
                    };
                    let full_reason = if will_reconnect {
                        format!("{base_reason} Reconnecting in 10s...")
                    } else {
                        base_reason
                    };
                    let _ = app.emit(
                        "bot-disconnect",
                        BotDisconnectEventPayload {
                            account_id: state.account_id.clone(),
                            reason: full_reason,
                        },
                    );
                }
            }
        }
        Event::ConnectionFailed(err) => {
            *state.client.lock().unwrap() = None;
            *state.last_packet_at.lock().unwrap() = None;
            let cancelled = state.cancel_flag.load(Ordering::Relaxed);
            let will_reconnect = state.auto_reconnect && !cancelled;
            {
                let mut status = state.status.lock().unwrap();
                status.connected = false;
                status.connecting = will_reconnect;
            }
            if let Some(app) = &state.app {
                let status = state.status.lock().unwrap().clone();
                let _ = app.emit("bot-status", status);
                if !cancelled {
                    let msg = if will_reconnect {
                        format!("Reconnect failed ({err}). Retrying in 10s...")
                    } else {
                        format!("Connection failed: {err}")
                    };
                    let _ = app.emit(
                        "bot-disconnect",
                        BotDisconnectEventPayload {
                            account_id: state.account_id.clone(),
                            reason: msg,
                        },
                    );
                }
            }
        }
        Event::Death(_) => {
            if let Some(app) = &state.app {
                let _ = app.emit(
                    "bot-death",
                    BotDeathEventPayload {
                        account_id: state.account_id.clone(),
                    },
                );
            }
        }
        Event::Tick => {
            let is_connected = state.status.lock().unwrap().connected;
            if is_connected && !state.timed_out.load(Ordering::Relaxed) {
                let elapsed = state
                    .last_packet_at
                    .lock()
                    .unwrap()
                    .map(|t| t.elapsed())
                    .unwrap_or(Duration::ZERO);
                if elapsed >= PACKET_TIMEOUT {
                    state.timed_out.store(true, Ordering::Relaxed);
                    bot.disconnect();
                    return Ok(());
                }
            }

            let tick = {
                let mut count = state.tick_counter.lock().unwrap();
                *count += 1;
                *count
            };
            let nearby_cfg = *state.nearby_monitor.lock().unwrap();
            let interval_ticks = nearby_cfg.interval_secs.max(1) * 20;
            if nearby_cfg.enabled
                && tick % interval_ticks == 0
                && is_connected
                && let Ok(Some(nearest)) = bot
                    .nearest_entity_by::<(&Position, &Player), Without<LocalEntity>>(
                        |_: (&Position, &Player)| true,
                    )
                && let Ok(pos) = nearest.component::<Position>()
                && let Ok(self_pos) = bot.position()
            {
                let dist = pos.distance_to(self_pos);
                if dist <= nearby_cfg.max_distance
                    && let Some(app) = &state.app
                {
                    let _ = app.emit(
                        "bot-nearby-player",
                        BotNearbyPlayerEventPayload {
                            account_id: state.account_id.clone(),
                            distance: dist,
                        },
                    );
                }
            }
        }
        _ => {}
    }

    Ok(())
}
