use std::str::FromStr;

use azalea::block::BlockStates;
use azalea::ecs::prelude::Without;
use azalea::entity::inventory::Inventory;
use azalea::entity::{LocalEntity, Position};
use azalea::interact::StartUseItemEvent;
use azalea::inventory::operations::{PickupClick, SwapClick, ThrowClick};
use azalea::pathfinder::goals::{BlockPosGoal, RadiusGoal};
use azalea::pathfinder::PathfinderOpts;
use azalea::prelude::*;
use azalea::protocol::packets::game::s_interact::InteractionHand;
use azalea::registry::builtin::BlockKind;
use azalea::registry::item::components::Food;
use azalea::registry::item::ItemStack;
use azalea::{BlockPos, Vec3};
use tauri::{AppHandle, Emitter};

use super::inventory::{snapshot_inventory_from_inv, snapshot_inventory_grid_from_inv};
use super::state::{
    BotChatEventPayload, BotInstance, BotInventoryGrid, BotInventorySnapshot, BotManager,
    BotVitalsSnapshot,
};
use super::trade;

fn parse_coord(token: &str) -> Result<i32, String> {
    let cleaned = token.trim_matches(',');
    let val: f64 = cleaned
        .parse()
        .map_err(|_| format!("Invalid coordinate '{}'", token))?;
    if !val.is_finite() {
        return Err(format!("Non-finite coordinate '{}'", token));
    }
    Ok(val.floor() as i32)
}

pub fn parse_goto_args(args: &[&str]) -> Result<(BlockPos, PathfinderOpts), String> {
    if args.len() < 3 {
        return Err(
            "Invalid #goto syntax. Expected: #goto <x> <y> <z> [sprint=true|false] [mining=true|false]"
                .to_string(),
        );
    }

    let x = parse_coord(args[0])?;
    let y = parse_coord(args[1])?;
    let z = parse_coord(args[2])?;

    let mut opts = PathfinderOpts::new();
    for flag in &args[3..] {
        let lower = flag.to_ascii_lowercase();
        if let Some(val) = lower
            .strip_prefix("mining=")
            .or_else(|| lower.strip_prefix("allow_mining="))
        {
            match val {
                "true" => opts = opts.allow_mining(true),
                "false" => opts = opts.allow_mining(false),
                _ => return Err(format!("Invalid mining option '{}'", flag)),
            }
        }
    }

    Ok((BlockPos::new(x, y, z), opts))
}

fn normalize_item_id(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.contains(':') {
        trimmed
    } else {
        format!("minecraft:{trimmed}")
    }
}

fn find_hotbar_slot(client: &Client, target_item: Option<&str>, require_food: bool) -> Option<u8> {
    let inv = client.component::<Inventory>().ok()?;
    let player = inv.inventory_menu.try_as_player()?;
    let target = target_item.map(normalize_item_id);
    for (idx, stack) in player.inventory.iter().skip(27).enumerate() {
        if let ItemStack::Present(data) = stack {
            if let Some(ref want) = target
                && data.kind.to_string() != *want
            {
                continue;
            }
            if require_food && data.get_component::<Food>().is_none() {
                continue;
            }
            return Some(idx as u8);
        }
    }
    None
}

fn container_block_states() -> BlockStates {
    let kinds = [
        BlockKind::Chest,
        BlockKind::TrappedChest,
        BlockKind::Barrel,
        BlockKind::EnderChest,
        BlockKind::ShulkerBox,
        BlockKind::WhiteShulkerBox,
        BlockKind::OrangeShulkerBox,
        BlockKind::MagentaShulkerBox,
        BlockKind::LightBlueShulkerBox,
        BlockKind::YellowShulkerBox,
        BlockKind::LimeShulkerBox,
        BlockKind::PinkShulkerBox,
        BlockKind::GrayShulkerBox,
        BlockKind::LightGrayShulkerBox,
        BlockKind::CyanShulkerBox,
        BlockKind::PurpleShulkerBox,
        BlockKind::BlueShulkerBox,
        BlockKind::BrownShulkerBox,
        BlockKind::GreenShulkerBox,
        BlockKind::RedShulkerBox,
        BlockKind::BlackShulkerBox,
    ];
    let mut set = std::collections::HashSet::new();
    for kind in kinds {
        set.extend(BlockStates::from(kind));
    }
    BlockStates { set }
}

enum PendingBotAction {
    Immediate(Result<(), String>),
    Async(std::pin::Pin<Box<dyn std::future::Future<Output = ()> + Send>>),
}

fn dispatch_sync_command(
    client: &Client,
    parts: &[&str],
    cmd: &str,
) -> Option<Result<(), String>> {
    match cmd {
        "#goto" => {
            let (pos, opts) = match parse_goto_args(&parts[1..]) {
                Ok(parsed) => parsed,
                Err(err) => return Some(Err(err)),
            };
            client.start_goto_with_opts(BlockPosGoal(pos), opts);
            Some(Ok(()))
        }
        "#stop" => {
            client.stop_pathfinding();
            Some(Ok(()))
        }
        "#jump" => {
            client.jump();
            Some(Ok(()))
        }
        "#sneak" => {
            let arg = parts.get(1).map(|s| s.to_ascii_lowercase());
            let crouching = match arg.as_deref() {
                Some("off" | "false" | "0") => false,
                _ => true,
            };
            let _ = client.set_crouching(crouching);
            Some(Ok(()))
        }
        "#slot" => {
            let slot_num: u8 = match parts.get(1).and_then(|s| s.parse::<u8>().ok()) {
                Some(n) if (1..=9).contains(&n) => n - 1,
                _ => return Some(Err("Invalid #slot syntax. Expected: #slot <1-9>".to_string())),
            };
            client.set_selected_hotbar_slot(slot_num);
            Some(Ok(()))
        }
        "#equip" => {
            let Some(item_arg) = parts.get(1) else {
                return Some(Err("Invalid #equip syntax. Expected: #equip <item>".to_string()));
            };
            if let Some(slot) = find_hotbar_slot(client, Some(item_arg), false) {
                client.set_selected_hotbar_slot(slot);
                return Some(Ok(()));
            }
            let main_slot = client.component::<Inventory>().ok().and_then(|inv| {
                let player = inv.inventory_menu.try_as_player()?;
                let want = normalize_item_id(item_arg);
                player.inventory.iter().take(27).position(|stack| {
                    matches!(stack, ItemStack::Present(data) if data.kind.to_string() == want)
                })
            });
            if let Some(idx) = main_slot
                && let Ok(Some(container)) = client.open_inventory()
            {
                container.click(SwapClick {
                    source_slot: (9 + idx) as u16,
                    target_slot: 0,
                });
                container.close();
                client.set_selected_hotbar_slot(0);
                Some(Ok(()))
            } else {
                Some(Err(format!("Item '{}' not found in inventory", item_arg)))
            }
        }
        "#eat" => {
            let item_arg = parts.get(1).copied();
            if let Some(slot) = find_hotbar_slot(client, item_arg, item_arg.is_none()) {
                client.set_selected_hotbar_slot(slot);
                client.start_use_item();
                Some(Ok(()))
            } else {
                Some(Err("No edible food found in hotbar".to_string()))
            }
        }
        "#use" => {
            let mut hand = InteractionHand::MainHand;
            for part in &parts[1..] {
                let lower = part.to_ascii_lowercase();
                if lower == "hand=off" || lower == "hand=offhand" {
                    hand = InteractionHand::OffHand;
                } else if !lower.contains('=')
                    && let Some(slot) = find_hotbar_slot(client, Some(part), false)
                {
                    client.set_selected_hotbar_slot(slot);
                }
            }
            client.ecs.write().write_message(StartUseItemEvent {
                entity: client.entity,
                hand,
                force_block: None,
            });
            Some(Ok(()))
        }
        "#interact" => {
            let mut hand = InteractionHand::MainHand;
            let mut coords: Vec<&str> = Vec::new();
            for part in &parts[1..] {
                let lower = part.to_ascii_lowercase();
                if lower == "hand=off" || lower == "hand=offhand" {
                    hand = InteractionHand::OffHand;
                } else if !lower.starts_with("hand=") {
                    coords.push(part);
                }
            }
            if coords.first().is_some_and(|c| c.eq_ignore_ascii_case("nearest"))
                && let Ok(Some(ent)) = client
                    .nearest_entity_by::<&Position, Without<LocalEntity>>(|_: &Position| true)
            {
                client.entity_interact(ent.id());
                return Some(Ok(()));
            }
            client.ecs.write().write_message(StartUseItemEvent {
                entity: client.entity,
                hand,
                force_block: None,
            });
            Some(Ok(()))
        }
        "#mine" => {
            if parts.len() >= 4
                && let (Ok(x), Ok(y), Ok(z)) = (
                    parse_coord(parts[1]),
                    parse_coord(parts[2]),
                    parse_coord(parts[3]),
                )
            {
                client.start_mining(BlockPos::new(x, y, z));
                return Some(Ok(()));
            }
            let Some(block_arg) = parts.get(1) else {
                return Some(Err(
                    "Invalid #mine syntax. Expected: #mine <block_id|x y z>".to_string(),
                ));
            };
            let normalized = normalize_item_id(block_arg);
            let Ok(kind) = BlockKind::from_str(&normalized) else {
                return Some(Err(format!("Unknown block '{}'", block_arg)));
            };
            let preferred_tool = parts
                .iter()
                .find_map(|p| p.to_ascii_lowercase().strip_prefix("tool=").map(str::to_string));
            if let Some(tool_kind) = preferred_tool.as_deref()
                && tool_kind != "auto"
                && let Ok(inv) = client.component::<Inventory>()
                && let Some(player) = inv.inventory_menu.try_as_player()
                && let Some(slot) = player.inventory.iter().skip(27).position(|stack| {
                    matches!(stack, ItemStack::Present(data) if data.kind.to_string().contains(tool_kind))
                })
            {
                client.set_selected_hotbar_slot(slot as u8);
            }
            let Ok(pos_now) = client.position() else {
                return Some(Err("Bot position unavailable".to_string()));
            };
            let near = BlockPos::from(pos_now);
            let Ok(world) = client.world() else {
                return Some(Err("Bot world unavailable".to_string()));
            };
            let target_pos = {
                let world_guard = world.read();
                let states = BlockStates::from(kind);
                world_guard.find_blocks(near, &states).next()
            };
            if let Some(target) = target_pos {
                client.start_mining(target);
                Some(Ok(()))
            } else {
                Some(Err(format!("No '{}' block found nearby", normalized)))
            }
        }
        "#look" => {
            let mut yaw: Option<f32> = None;
            let mut pitch: Option<f32> = None;
            for flag in &parts[1..] {
                let lower = flag.to_ascii_lowercase();
                if let Some(v) = lower.strip_prefix("yaw=") {
                    yaw = v.parse::<f32>().ok();
                } else if let Some(v) = lower.strip_prefix("pitch=") {
                    pitch = v.parse::<f32>().ok();
                }
            }
            if yaw.is_some() || pitch.is_some() {
                let _ = client.set_direction(yaw.unwrap_or(0.0), pitch.unwrap_or(0.0));
                return Some(Ok(()));
            }
            if parts.len() >= 4
                && let (Ok(x), Ok(y), Ok(z)) = (
                    parts[1].parse::<f64>(),
                    parts[2].parse::<f64>(),
                    parts[3].parse::<f64>(),
                )
            {
                client.look_at(Vec3::new(x, y, z));
                return Some(Ok(()));
            }
            Some(Err(
                "Invalid #look syntax. Expected: #look yaw=<deg> pitch=<deg> or #look <x> <y> <z>"
                    .to_string(),
            ))
        }
        "#drop" => {
            let Some(item_arg) = parts.get(1) else {
                return Some(Err(
                    "Invalid #drop syntax. Expected: #drop <item> [all|qty=<n>]".to_string(),
                ));
            };
            let target = normalize_item_id(item_arg);
            let drop_all = parts.iter().any(|p| p.eq_ignore_ascii_case("all"));
            let mut qty_limit: i32 = parts
                .iter()
                .find_map(|p| p.to_ascii_lowercase().strip_prefix("qty=").and_then(|v| v.parse().ok()))
                .unwrap_or(1);

            if let Ok(Some(container)) = client.open_inventory() {
                if let Some(slots) = container.slots() {
                    for (idx, stack) in slots.iter().enumerate() {
                        if let ItemStack::Present(data) = stack
                            && data.kind.to_string() == target
                        {
                            if drop_all {
                                container.click(ThrowClick::All { slot: idx as u16 });
                            } else {
                                while qty_limit > 0 {
                                    container.click(ThrowClick::Single { slot: idx as u16 });
                                    qty_limit -= 1;
                                }
                            }
                            if !drop_all && qty_limit <= 0 {
                                break;
                            }
                        }
                    }
                }
                container.close();
            }
            Some(Ok(()))
        }
        _ => None,
    }
}

fn dispatch_bot_command(
    client: &Client,
    account_id: &str,
    instance: &BotInstance,
    app: &AppHandle,
    message: &str,
) -> Option<PendingBotAction> {
    let parts: Vec<&str> = message.split_whitespace().collect();
    let cmd = parts.first()?.to_ascii_lowercase();

    match cmd.as_str() {
        "#interact" => {
            let mut hand = InteractionHand::MainHand;
            let mut coords: Vec<&str> = Vec::new();
            for part in &parts[1..] {
                let lower = part.to_ascii_lowercase();
                if lower == "hand=off" || lower == "hand=offhand" {
                    hand = InteractionHand::OffHand;
                } else if !lower.starts_with("hand=") {
                    coords.push(part);
                }
            }
            if coords.len() >= 3
                && let (Ok(x), Ok(y), Ok(z)) = (
                    parse_coord(coords[0]),
                    parse_coord(coords[1]),
                    parse_coord(coords[2]),
                )
            {
                let target_pos = BlockPos::new(x, y, z);
                let client_clone = client.clone();
                let app_clone = app.clone();
                let acc_id = account_id.to_string();
                let fut = Box::pin(async move {
                    let emit_interact = |msg: String| {
                        let _ = app_clone.emit(
                            "bot-chat",
                            BotChatEventPayload {
                                account_id: acc_id.clone(),
                                message: format!("[Interact] {msg}"),
                            },
                        );
                    };

                    if let Ok(pos_now) = client_clone.position()
                        && pos_now.distance_to(target_pos.center()) > 4.2
                    {
                        let no_mine_opts = PathfinderOpts::new().allow_mining(false);
                        let _ = tokio::time::timeout(
                            std::time::Duration::from_secs(10),
                            client_clone.goto_with_opts(
                                RadiusGoal::new(target_pos.center(), 3.2),
                                no_mine_opts,
                            ),
                        )
                        .await;
                    }

                    if let Ok(pos_now) = client_clone.position()
                        && pos_now.distance_to(target_pos.center()) > 4.8
                    {
                        emit_interact(format!(
                            "Could not reach block at {} {} {} (still {:.1} blocks away).",
                            target_pos.x,
                            target_pos.y,
                            target_pos.z,
                            pos_now.distance_to(target_pos.center())
                        ));
                        return;
                    }

                    client_clone.look_at(target_pos.center());
                    tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                    client_clone.ecs.write().write_message(StartUseItemEvent {
                        entity: client_clone.entity,
                        hand,
                        force_block: Some(target_pos),
                    });
                });
                return Some(PendingBotAction::Async(fut));
            }
            dispatch_sync_command(client, &parts, &cmd).map(PendingBotAction::Immediate)
        }
        "#chest_deposit" | "#chest_withdraw" => {
            let use_current_gui = parts
                .get(1)
                .is_some_and(|p| p.eq_ignore_ascii_case("current") || p.eq_ignore_ascii_case("gui"));
            let (waypoint_pos, item_filter) = if use_current_gui {
                (None, parts.get(2).copied().unwrap_or("all").to_string())
            } else if parts
                .get(1)
                .is_some_and(|p| p.eq_ignore_ascii_case("nearest"))
            {
                (None, parts.get(2).copied().unwrap_or("all").to_string())
            } else {
                if parts.len() < 5 {
                    return Some(PendingBotAction::Immediate(Err(format!(
                        "Invalid {} syntax. Expected: {} [x y z|nearest|current] <item|all>",
                        cmd, cmd
                    ))));
                }
                let Ok(x) = parse_coord(parts[1]) else {
                    return Some(PendingBotAction::Immediate(Err(
                        "Invalid X coordinate".to_string(),
                    )));
                };
                let Ok(y) = parse_coord(parts[2]) else {
                    return Some(PendingBotAction::Immediate(Err(
                        "Invalid Y coordinate".to_string(),
                    )));
                };
                let Ok(z) = parse_coord(parts[3]) else {
                    return Some(PendingBotAction::Immediate(Err(
                        "Invalid Z coordinate".to_string(),
                    )));
                };
                (Some(BlockPos::new(x, y, z)), parts[4].to_string())
            };

            let is_deposit = cmd == "#chest_deposit";
            let client_clone = client.clone();
            let app_clone = app.clone();
            let acc_id = account_id.to_string();

            let fut = Box::pin(async move {
                let emit_chest = |msg: String| {
                    let _ = app_clone.emit(
                        "bot-chat",
                        BotChatEventPayload {
                            account_id: acc_id.clone(),
                            message: format!("[Chest] {msg}"),
                        },
                    );
                };

                if use_current_gui {
                    let mut open_handle = None;
                    for _ in 0..50 {
                        if let Ok(handle) = client_clone.get_inventory()
                            && handle.id() != 0
                            && handle.slots().is_some()
                        {
                            open_handle = Some(handle);
                            break;
                        }
                        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                    }
                    let Some(container) = open_handle else {
                        emit_chest("No open GUI/container found (timed out waiting for menu).".to_string());
                        return;
                    };
                    let moved = transfer_container_items(&container, is_deposit, &item_filter).await;
                    tokio::time::sleep(std::time::Duration::from_millis(150)).await;
                    container.close();
                    emit_chest(format!(
                        "{} {moved} stack(s) ({}) in current GUI.",
                        if is_deposit { "Deposited" } else { "Withdrew" },
                        item_filter
                    ));
                    return;
                }

                let no_mine_opts = PathfinderOpts::new().allow_mining(false);
                if let Some(wp) = waypoint_pos
                    && let Ok(pos_now) = client_clone.position()
                    && pos_now.distance_to(wp.center()) > 3.5
                {
                    emit_chest(format!("Walking to waypoint {} {} {}...", wp.x, wp.y, wp.z));
                    client_clone
                        .goto_with_opts(RadiusGoal::new(wp.center(), 3.0), no_mine_opts.clone())
                        .await;
                }

                let search_center = waypoint_pos.unwrap_or_else(|| {
                    client_clone
                        .position()
                        .map(BlockPos::from)
                        .unwrap_or(BlockPos::new(0, 64, 0))
                });
                let target_pos = {
                    let Ok(world) = client_clone.world() else {
                        emit_chest("World not loaded yet.".to_string());
                        return;
                    };
                    let world_guard = world.read();
                    let states = container_block_states();
                    world_guard.find_blocks(search_center, &states).next()
                };
                let Some(target_pos) = target_pos else {
                    emit_chest("No chest, barrel, or shulker box found nearby.".to_string());
                    return;
                };

                if let Ok(pos_now) = client_clone.position()
                    && pos_now.distance_to(target_pos.center()) > 4.0
                {
                    emit_chest(format!(
                        "Walking to container at {} {} {}...",
                        target_pos.x, target_pos.y, target_pos.z
                    ));
                    client_clone
                        .goto_with_opts(RadiusGoal::new(target_pos.center(), 3.2), no_mine_opts)
                        .await;
                }

                if let Ok(pos_now) = client_clone.position()
                    && pos_now.distance_to(target_pos.center()) > 5.0
                {
                    emit_chest(format!(
                        "Could not reach container at {} {} {} (still {:.1} blocks away).",
                        target_pos.x,
                        target_pos.y,
                        target_pos.z,
                        pos_now.distance_to(target_pos.center())
                    ));
                    return;
                }

                client_clone.look_at(target_pos.center());
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;

                if let Ok(Some(container)) = client_clone.open_container_at(target_pos).await {
                    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                    let moved = transfer_container_items(&container, is_deposit, &item_filter).await;
                    tokio::time::sleep(std::time::Duration::from_millis(150)).await;
                    container.close();
                    emit_chest(format!(
                        "{} {moved} stack(s) ({}) at {} {} {}.",
                        if is_deposit { "Deposited" } else { "Withdrew" },
                        item_filter,
                        target_pos.x,
                        target_pos.y,
                        target_pos.z
                    ));
                } else {
                    emit_chest(format!(
                        "Timed out opening container at {} {} {}.",
                        target_pos.x, target_pos.y, target_pos.z
                    ));
                }
            });
            Some(PendingBotAction::Async(fut))
        }
        "#trade" => {
            let req = match trade::parse_villager_trade_args(&parts[1..]) {
                Ok(req) => req,
                Err(err) => return Some(PendingBotAction::Immediate(Err(err))),
            };
            let client_clone = client.clone();
            let acc_id = account_id.to_string();
            let offers_ref = instance.merchant_offers.clone();
            let cooldowns_ref = instance.villager_cooldowns.clone();
            let app_clone = app.clone();
            let fut = Box::pin(async move {
                trade::run_villager_trade(
                    client_clone,
                    acc_id,
                    req,
                    offers_ref,
                    cooldowns_ref,
                    Some(app_clone),
                )
                .await;
            });
            Some(PendingBotAction::Async(fut))
        }
        _ => dispatch_sync_command(client, &parts, &cmd).map(PendingBotAction::Immediate),
    }
}

async fn transfer_container_items(
    container: &azalea::container::ContainerHandleRef,
    is_deposit: bool,
    item_filter: &str,
) -> usize {
    let mut moved = 0usize;
    if let Some(slots) = container.slots() {
        let total = slots.len();
        let container_slots = total.saturating_sub(36);
        let (start, end) = if is_deposit {
            (container_slots, total)
        } else {
            (0, container_slots)
        };
        let match_all = item_filter.eq_ignore_ascii_case("all");
        let want = normalize_item_id(item_filter);

        for idx in start..end {
            if let Some(ItemStack::Present(data)) = slots.get(idx)
                && (match_all || data.kind.to_string() == want)
            {
                container.shift_click(idx);
                moved += 1;
                tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            }
        }
    }
    moved
}

#[tauri::command]
pub async fn get_bot_inventory(
    manager: tauri::State<'_, BotManager>,
    account_id: Option<String>,
) -> Result<Option<BotInventorySnapshot>, String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let Some(instance) = manager.get(&key) else {
        return Ok(None);
    };
    let Some(client) = instance.client.lock().unwrap().clone() else {
        return Ok(None);
    };
    let res = tokio::task::spawn_blocking(move || {
        let inv = client.component::<Inventory>().ok()?;
        snapshot_inventory_from_inv(&inv)
    })
    .await
    .ok()
    .flatten();
    Ok(res)
}

#[tauri::command]
pub async fn get_bot_inventory_grid(
    manager: tauri::State<'_, BotManager>,
    account_id: Option<String>,
) -> Result<Option<BotInventoryGrid>, String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let Some(instance) = manager.get(&key) else {
        return Ok(None);
    };
    let Some(client) = instance.client.lock().unwrap().clone() else {
        return Ok(None);
    };
    let res = tokio::task::spawn_blocking(move || {
        let inv = client.component::<Inventory>().ok()?;
        snapshot_inventory_grid_from_inv(&inv)
    })
    .await
    .ok()
    .flatten();
    Ok(res)
}

#[tauri::command]
pub async fn move_bot_inventory_slot(
    manager: tauri::State<'_, BotManager>,
    account_id: Option<String>,
    from_slot: u16,
    to_slot: u16,
) -> Result<(), String> {
    if from_slot > 45 || to_slot > 45 || from_slot == to_slot {
        return Err("Invalid inventory slot index".to_string());
    }
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let instance = manager
        .get(&key)
        .ok_or_else(|| "Bot is not connected".to_string())?;
    let client = instance
        .client
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Bot is not connected".to_string())?;

    tokio::task::spawn_blocking(move || {
        let container = client
            .open_inventory()
            .map_err(|e| format!("Failed to open player inventory: {e:?}"))?
            .ok_or_else(|| "Another container/GUI is currently open".to_string())?;

        let (from_present, to_present, same_kind) = container
            .slots()
            .map(|slots| {
                let from_stack = slots.get(from_slot as usize);
                let to_stack = slots.get(to_slot as usize);
                let from_id = match from_stack {
                    Some(ItemStack::Present(d)) => Some(d.kind),
                    _ => None,
                };
                let to_id = match to_stack {
                    Some(ItemStack::Present(d)) => Some(d.kind),
                    _ => None,
                };
                (
                    from_id.is_some(),
                    to_id.is_some(),
                    from_id.is_some() && from_id == to_id,
                )
            })
            .unwrap_or((false, false, false));

        if !from_present {
            container.close();
            return Err("Source slot is empty".to_string());
        }

        container.click(PickupClick::Left {
            slot: Some(from_slot),
        });
        container.click(PickupClick::Left {
            slot: Some(to_slot),
        });
        if to_present && !same_kind {
            container.click(PickupClick::Left {
                slot: Some(from_slot),
            });
        }
        container.close();
        Ok(())
    })
    .await
    .map_err(|e| format!("Inventory move task failed: {e}"))?
}

#[tauri::command]
pub async fn get_bot_vitals(
    manager: tauri::State<'_, BotManager>,
    account_id: Option<String>,
) -> Result<Option<BotVitalsSnapshot>, String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let Some(instance) = manager.get(&key) else {
        return Ok(None);
    };
    let mut snap = instance.vitals.lock().unwrap().clone();
    let client = instance.client.lock().unwrap().clone();
    if let Some(client) = client {
        if let Ok(Some(pos)) = tokio::task::spawn_blocking(move || client.position().ok()).await {
            snap.x = Some(pos.x);
            snap.y = Some(pos.y);
            snap.z = Some(pos.z);
        }
    }
    Ok(Some(snap))
}

#[tauri::command]
pub async fn send_chat(
    manager: tauri::State<'_, BotManager>,
    app: AppHandle,
    account_id: Option<String>,
    message: String,
) -> Result<(), String> {
    let key = account_id.unwrap_or_else(|| "default".to_string());
    let instance = manager
        .get(&key)
        .ok_or_else(|| "Bot is not connected".to_string())?;
    let client = instance.client.lock().unwrap().clone();
    if let Some(client) = client {
        let trimmed = message.trim();
        if let Some(action) = dispatch_bot_command(&client, &key, &instance, &app, trimmed) {
            match action {
                PendingBotAction::Immediate(res) => return res,
                PendingBotAction::Async(fut) => {
                    fut.await;
                    return Ok(());
                }
            }
        }
        client.chat(message);
        Ok(())
    } else {
        Err("Bot is not connected".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_goto_basic_and_flags() {
        let (pos, _opts) = parse_goto_args(&["100", "64", "-200"]).unwrap();
        assert_eq!(pos, BlockPos::new(100, 64, -200));

        let (pos_float, _opts) =
            parse_goto_args(&["10.8,", "64.2,", "-5.1", "sprint=true", "mining=false"]).unwrap();
        assert_eq!(pos_float, BlockPos::new(10, 64, -6));
    }

    #[test]
    fn parse_goto_invalid_returns_err() {
        assert!(parse_goto_args(&["100", "64"]).is_err());
        assert!(parse_goto_args(&["abc", "64", "0"]).is_err());
        assert!(parse_goto_args(&["100", "64", "0", "mining=maybe"]).is_err());
    }
}
