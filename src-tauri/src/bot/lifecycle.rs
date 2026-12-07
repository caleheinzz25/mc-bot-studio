use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use azalea::app::PluginGroup;
use azalea::auto_reconnect::AutoReconnectPlugin;
use azalea::bot::DefaultBotPlugins;
use azalea::prelude::*;
use tauri::{AppHandle, Emitter};

use super::auth;
use super::events::{handle_azalea_event, ExitControlPlugin};
use super::state::{AzaleaState, BotDisconnectEventPayload, BotManager, BotStatus};

#[tauri::command]
pub fn set_nearby_player_monitor(
    manager: tauri::State<'_, BotManager>,
    enabled: bool,
    max_distance: f64,
    interval_secs: u64,
) {
    let mut cfg = manager.nearby_monitor.lock().unwrap();
    cfg.enabled = enabled;
    cfg.max_distance = if max_distance.is_finite() && max_distance > 0.0 {
        max_distance
    } else {
        32.0
    };
    cfg.interval_secs = interval_secs.max(1);
}

#[tauri::command]
pub fn get_bot_status(
    manager: tauri::State<'_, BotManager>,
    account_id: Option<String>,
) -> BotStatus {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    manager
        .get(&key)
        .map(|inst| inst.status.lock().unwrap().clone())
        .unwrap_or_else(|| BotStatus {
            account_id: key,
            ..Default::default()
        })
}

#[tauri::command]
pub fn get_all_bot_statuses(manager: tauri::State<'_, BotManager>) -> HashMap<String, BotStatus> {
    manager.all_statuses()
}

#[tauri::command]
pub async fn connect_bot(
    manager: tauri::State<'_, BotManager>,
    app: AppHandle,
    account_id: Option<String>,
    username: String,
    address: String,
    auth_type: Option<String>,
    auto_reconnect: Option<bool>,
) -> Result<(), String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let instance = manager.get_or_create(&key);

    {
        let mut status = instance.status.lock().unwrap();
        if status.connected || status.connecting {
            return Err("Bot is already connected or connecting".to_string());
        }
        status.account_id = key.clone();
        status.connecting = true;
        status.username = Some(username.clone());
        status.address = Some(address.clone());
    }
    let my_gen = instance.generation.fetch_add(1, Ordering::Relaxed) + 1;
    let cancel_ref = Arc::new(AtomicBool::new(false));
    if let Some(prev_cancel) = instance.active_cancel.lock().unwrap().replace(cancel_ref.clone()) {
        prev_cancel.store(true, Ordering::Relaxed);
    }
    instance.cancelled.store(false, Ordering::Relaxed);

    let _ = app.emit("bot-status", instance.status.lock().unwrap().clone());

    let account = if auth_type.as_deref() == Some("microsoft") {
        match auth::authenticate_microsoft(&app, &username).await {
            Ok(acc) => acc,
            Err(err) => {
                if instance.generation.load(Ordering::Relaxed) == my_gen {
                    let mut status = instance.status.lock().unwrap();
                    status.connecting = false;
                    let _ = app.emit("bot-status", status.clone());
                }
                return Err(err);
            }
        }
    } else {
        Account::offline(&username)
    };

    let client_ref = instance.client.clone();
    let status_ref = instance.status.clone();
    let gen_ref = instance.generation.clone();
    let nearby_ref = manager.nearby_monitor.clone();
    let vitals_ref = instance.vitals.clone();
    let offers_ref = instance.merchant_offers.clone();
    let app_handle = app.clone();
    let enable_reconnect = auto_reconnect.unwrap_or(false);
    let acc_id_thread = key.clone();

    std::thread::spawn(move || {
        let rt = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .expect("failed to build tokio runtime for azalea");

        rt.block_on(async move {
            loop {
                if cancel_ref.load(Ordering::Relaxed) || gen_ref.load(Ordering::Relaxed) != my_gen {
                    break;
                }

                let state = AzaleaState {
                    account_id: acc_id_thread.clone(),
                    client: client_ref.clone(),
                    status: status_ref.clone(),
                    app: Some(app_handle.clone()),
                    auto_reconnect: enable_reconnect,
                    cancel_flag: cancel_ref.clone(),
                    nearby_monitor: nearby_ref.clone(),
                    last_packet_at: Arc::new(Mutex::new(None)),
                    timed_out: Arc::new(AtomicBool::new(false)),
                    last_health: Arc::new(Mutex::new(None)),
                    last_hit_at: Arc::new(Mutex::new(None)),
                    last_food: Arc::new(Mutex::new(None)),
                    last_xp_level: Arc::new(Mutex::new(None)),
                    last_min_durability: Arc::new(Mutex::new(None)),
                    vitals: vitals_ref.clone(),
                    tick_counter: Arc::new(Mutex::new(0)),
                    last_inventory: Arc::new(Mutex::new(None)),
                    merchant_offers: offers_ref.clone(),
                };

                let mut builder =
                    ClientBuilder::new_without_plugins().add_plugins(azalea::DefaultPlugins);
                if enable_reconnect {
                    builder = builder
                        .add_plugins(DefaultBotPlugins)
                        .reconnect_after(Duration::from_secs(10));
                } else {
                    builder = builder
                        .add_plugins(DefaultBotPlugins.build().disable::<AutoReconnectPlugin>());
                }
                let start_fut = builder
                    .add_plugins(ExitControlPlugin {
                        auto_reconnect: enable_reconnect,
                        cancel_flag: cancel_ref.clone(),
                    })
                    .set_handler(handle_azalea_event)
                    .set_state(state)
                    .start(account.clone(), address.clone());

                tokio::select! {
                    _ = start_fut => {}
                    _ = async {
                        while !cancel_ref.load(Ordering::Relaxed)
                            && gen_ref.load(Ordering::Relaxed) == my_gen
                        {
                            tokio::time::sleep(Duration::from_millis(200)).await;
                        }
                    } => {}
                }

                if !enable_reconnect
                    || cancel_ref.load(Ordering::Relaxed)
                    || gen_ref.load(Ordering::Relaxed) != my_gen
                {
                    break;
                }

                *client_ref.lock().unwrap() = None;
                {
                    let mut status = status_ref.lock().unwrap();
                    status.connected = false;
                    status.connecting = true;
                }
                let _ = app_handle.emit("bot-status", status_ref.lock().unwrap().clone());
                let _ = app_handle.emit(
                    "bot-disconnect",
                    BotDisconnectEventPayload {
                        account_id: acc_id_thread.clone(),
                        reason: "Connection failed or server unreachable. Reconnecting in 10s..."
                            .to_string(),
                    },
                );

                for _ in 0..50 {
                    if cancel_ref.load(Ordering::Relaxed)
                        || gen_ref.load(Ordering::Relaxed) != my_gen
                    {
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
            }

            if gen_ref.load(Ordering::Relaxed) == my_gen {
                *client_ref.lock().unwrap() = None;
                let was_connecting = {
                    let mut status = status_ref.lock().unwrap();
                    let prev = status.connecting;
                    status.connected = false;
                    status.connecting = false;
                    prev
                };
                let _ = app_handle.emit("bot-status", status_ref.lock().unwrap().clone());
                if was_connecting && !cancel_ref.load(Ordering::Relaxed) {
                    let _ = app_handle.emit(
                        "bot-disconnect",
                        BotDisconnectEventPayload {
                            account_id: acc_id_thread,
                            reason: "Connection failed or server unreachable.".to_string(),
                        },
                    );
                }
            }
        });
    });

    Ok(())
}

#[tauri::command]
pub async fn disconnect_bot(
    manager: tauri::State<'_, BotManager>,
    app: AppHandle,
    account_id: Option<String>,
) -> Result<(), String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let Some(instance) = manager.get(&key) else {
        return Err("Bot is not connected".to_string());
    };
    instance.generation.fetch_add(1, Ordering::Relaxed);
    instance.cancelled.store(true, Ordering::Relaxed);
    if let Some(active_cancel) = instance.active_cancel.lock().unwrap().as_ref() {
        active_cancel.store(true, Ordering::Relaxed);
    }
    let client = instance.client.lock().unwrap().take();
    let was_connecting = {
        let mut status = instance.status.lock().unwrap();
        let prev = status.connecting;
        status.connected = false;
        status.connecting = false;
        let _ = app.emit("bot-status", status.clone());
        prev
    };
    if let Some(client) = client {
        let _ = tokio::time::timeout(
            Duration::from_secs(2),
            tokio::task::spawn_blocking(move || client.disconnect()),
        )
        .await;
        Ok(())
    } else if was_connecting {
        Ok(())
    } else {
        Err("Bot is not connected".to_string())
    }
}
