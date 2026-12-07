use std::collections::BTreeMap;

use azalea::entity::inventory::Inventory;
use azalea::registry::item::components::{Damage, MaxDamage};
use azalea::registry::item::ItemStack;

use super::state::{BotInventoryGrid, BotInventorySnapshot, InventorySlotInfo};

fn slot_info_from_stack(stack: &ItemStack) -> InventorySlotInfo {
    match stack {
        ItemStack::Empty => InventorySlotInfo {
            item_id: None,
            count: 0,
            damage: None,
            max_damage: None,
        },
        ItemStack::Present(data) => {
            let max_damage = data.get_component::<MaxDamage>().map(|m| m.amount);
            let damage = max_damage.map(|_| data.get_component::<Damage>().map(|d| d.amount).unwrap_or(0));
            InventorySlotInfo {
                item_id: Some(data.kind.to_string()),
                count: data.count,
                damage,
                max_damage,
            }
        }
    }
}

pub fn snapshot_inventory_grid_from_inv(inv: &Inventory) -> Option<BotInventoryGrid> {
    let player = inv.inventory_menu.try_as_player()?;
    let armor = player.armor.iter().map(slot_info_from_stack).collect();
    let offhand = slot_info_from_stack(&player.offhand);
    let main = player.inventory.iter().take(27).map(slot_info_from_stack).collect();
    let hotbar = player.inventory.iter().skip(27).take(9).map(slot_info_from_stack).collect();
    Some(BotInventoryGrid {
        armor,
        offhand,
        main,
        hotbar,
        selected_hotbar_slot: inv.selected_hotbar_slot,
    })
}

pub fn min_equipped_durability_from_inv(inv: &Inventory) -> Option<i32> {
    let player = inv.inventory_menu.try_as_player()?;
    let mut min_remaining: Option<i32> = None;

    let slots = player
        .armor
        .iter()
        .chain(std::iter::once(&player.offhand))
        .chain(player.inventory.iter().skip(27));

    for stack in slots {
        if let ItemStack::Present(data) = stack
            && let Some(max_dmg) = data.get_component::<MaxDamage>()
        {
            let dmg = data.get_component::<Damage>().map(|d| d.amount).unwrap_or(0);
            let remaining = (max_dmg.amount - dmg).max(0);
            min_remaining = Some(min_remaining.map_or(remaining, |m| m.min(remaining)));
        }
    }

    min_remaining
}

pub fn snapshot_inventory_from_inv(inv: &Inventory) -> Option<BotInventorySnapshot> {
    let player = inv.inventory_menu.try_as_player()?;
    let mut items: BTreeMap<String, i32> = BTreeMap::new();
    let mut empty_slots = 0usize;

    for stack in player.inventory.iter().chain(std::iter::once(&player.offhand)) {
        match stack {
            ItemStack::Empty => empty_slots += 1,
            ItemStack::Present(data) => {
                let id = data.kind.to_string();
                *items.entry(id).or_insert(0) += data.count;
            }
        }
    }

    Some(BotInventorySnapshot { items, empty_slots })
}
