use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::items::format_display_name;
use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VillagerTradeRecord {
    pub id: i64,
    pub profession: String,
    pub level: i32,
    pub slot: i32,
    pub input_item: String,
    pub input_count: i32,
    pub output_item: String,
    pub output_count: i32,
    pub label: String,
}

pub fn seed_villager_trades(conn: &mut Connection) -> Result<(), String> {
    let trades: &[(&str, i32, i32, &str, i32, &str, i32, &str)] = &[
        // Librarian
        ("librarian", 1, 0, "minecraft:paper", 24, "minecraft:emerald", 1, "24 Paper -> 1 Emerald"),
        ("librarian", 1, 1, "minecraft:emerald", 12, "minecraft:enchanted_book", 1, "12 Emerald -> Enchanted Book"),
        ("librarian", 1, 2, "minecraft:emerald", 9, "minecraft:bookshelf", 1, "9 Emerald -> 1 Bookshelf"),
        ("librarian", 2, 3, "minecraft:book", 4, "minecraft:emerald", 1, "4 Book -> 1 Emerald"),
        ("librarian", 2, 4, "minecraft:emerald", 1, "minecraft:lantern", 1, "1 Emerald -> 1 Lantern"),
        ("librarian", 3, 5, "minecraft:ink_sac", 5, "minecraft:emerald", 1, "5 Ink Sac -> 1 Emerald"),
        ("librarian", 3, 6, "minecraft:emerald", 1, "minecraft:glass", 4, "1 Emerald -> 4 Glass"),
        ("librarian", 4, 7, "minecraft:writable_book", 1, "minecraft:emerald", 1, "1 Book and Quill -> 1 Emerald"),
        ("librarian", 4, 8, "minecraft:emerald", 5, "minecraft:clock", 1, "5 Emerald -> 1 Clock"),
        ("librarian", 4, 9, "minecraft:emerald", 4, "minecraft:compass", 1, "4 Emerald -> 1 Compass"),
        ("librarian", 5, 10, "minecraft:emerald", 20, "minecraft:name_tag", 1, "20 Emerald -> 1 Name Tag"),
        // Farmer
        ("farmer", 1, 0, "minecraft:wheat", 20, "minecraft:emerald", 1, "20 Wheat -> 1 Emerald"),
        ("farmer", 1, 1, "minecraft:potato", 26, "minecraft:emerald", 1, "26 Potato -> 1 Emerald"),
        ("farmer", 1, 2, "minecraft:carrot", 22, "minecraft:emerald", 1, "22 Carrot -> 1 Emerald"),
        ("farmer", 1, 3, "minecraft:beetroot", 15, "minecraft:emerald", 1, "15 Beetroot -> 1 Emerald"),
        ("farmer", 1, 4, "minecraft:emerald", 1, "minecraft:bread", 6, "1 Emerald -> 6 Bread"),
        ("farmer", 2, 5, "minecraft:pumpkin", 6, "minecraft:emerald", 1, "6 Pumpkin -> 1 Emerald"),
        ("farmer", 2, 6, "minecraft:emerald", 1, "minecraft:pumpkin_pie", 4, "1 Emerald -> 4 Pumpkin Pie"),
        ("farmer", 2, 7, "minecraft:emerald", 1, "minecraft:apple", 4, "1 Emerald -> 4 Apple"),
        ("farmer", 3, 8, "minecraft:melon", 4, "minecraft:emerald", 1, "4 Melon -> 1 Emerald"),
        ("farmer", 3, 9, "minecraft:emerald", 3, "minecraft:cookie", 18, "3 Emerald -> 18 Cookie"),
        ("farmer", 4, 10, "minecraft:emerald", 1, "minecraft:cake", 1, "1 Emerald -> 1 Cake"),
        ("farmer", 4, 11, "minecraft:emerald", 1, "minecraft:suspicious_stew", 1, "1 Emerald -> 1 Suspicious Stew"),
        ("farmer", 5, 12, "minecraft:emerald", 3, "minecraft:golden_carrot", 3, "3 Emerald -> 3 Golden Carrot"),
        ("farmer", 5, 13, "minecraft:emerald", 4, "minecraft:glistering_melon_slice", 3, "4 Emerald -> 3 Glistering Melon"),
        // Fletcher
        ("fletcher", 1, 0, "minecraft:stick", 32, "minecraft:emerald", 1, "32 Stick -> 1 Emerald"),
        ("fletcher", 1, 1, "minecraft:emerald", 1, "minecraft:arrow", 16, "1 Emerald -> 16 Arrow"),
        ("fletcher", 1, 2, "minecraft:gravel", 10, "minecraft:flint", 10, "10 Gravel + 1 Emerald -> 10 Flint"),
        ("fletcher", 2, 3, "minecraft:flint", 26, "minecraft:emerald", 1, "26 Flint -> 1 Emerald"),
        ("fletcher", 2, 4, "minecraft:emerald", 2, "minecraft:bow", 1, "2 Emerald -> 1 Bow"),
        ("fletcher", 3, 5, "minecraft:string", 14, "minecraft:emerald", 1, "14 String -> 1 Emerald"),
        ("fletcher", 3, 6, "minecraft:emerald", 3, "minecraft:crossbow", 1, "3 Emerald -> 1 Crossbow"),
        ("fletcher", 4, 7, "minecraft:feather", 24, "minecraft:emerald", 1, "24 Feather -> 1 Emerald"),
        ("fletcher", 5, 8, "minecraft:tripwire_hook", 8, "minecraft:emerald", 1, "8 Tripwire Hook -> 1 Emerald"),
        ("fletcher", 5, 9, "minecraft:emerald", 2, "minecraft:tipped_arrow", 5, "2 Emerald -> 5 Tipped Arrow"),
        // Armorer
        ("armorer", 1, 0, "minecraft:coal", 15, "minecraft:emerald", 1, "15 Coal -> 1 Emerald"),
        ("armorer", 1, 1, "minecraft:emerald", 5, "minecraft:iron_helmet", 1, "5 Emerald -> Iron Helmet"),
        ("armorer", 1, 2, "minecraft:emerald", 9, "minecraft:iron_chestplate", 1, "9 Emerald -> Iron Chestplate"),
        ("armorer", 1, 3, "minecraft:emerald", 7, "minecraft:iron_leggings", 1, "7 Emerald -> Iron Leggings"),
        ("armorer", 1, 4, "minecraft:emerald", 4, "minecraft:iron_boots", 1, "4 Emerald -> Iron Boots"),
        ("armorer", 2, 5, "minecraft:iron_ingot", 4, "minecraft:emerald", 1, "4 Iron Ingot -> 1 Emerald"),
        ("armorer", 2, 6, "minecraft:emerald", 36, "minecraft:bell", 1, "36 Emerald -> 1 Bell"),
        ("armorer", 2, 7, "minecraft:emerald", 1, "minecraft:chainmail_boots", 1, "1 Emerald -> Chainmail Boots"),
        ("armorer", 2, 8, "minecraft:emerald", 3, "minecraft:chainmail_leggings", 1, "3 Emerald -> Chainmail Leggings"),
        ("armorer", 3, 9, "minecraft:lava_bucket", 1, "minecraft:emerald", 1, "1 Lava Bucket -> 1 Emerald"),
        ("armorer", 3, 10, "minecraft:diamond", 1, "minecraft:emerald", 1, "1 Diamond -> 1 Emerald"),
        ("armorer", 3, 11, "minecraft:emerald", 1, "minecraft:chainmail_helmet", 1, "1 Emerald -> Chainmail Helmet"),
        ("armorer", 3, 12, "minecraft:emerald", 4, "minecraft:chainmail_chestplate", 1, "4 Emerald -> Chainmail Chestplate"),
        ("armorer", 3, 13, "minecraft:emerald", 5, "minecraft:shield", 1, "5 Emerald -> 1 Shield"),
        ("armorer", 4, 14, "minecraft:emerald", 14, "minecraft:diamond_leggings", 1, "14 Emerald -> Diamond Leggings"),
        ("armorer", 4, 15, "minecraft:emerald", 8, "minecraft:diamond_boots", 1, "8 Emerald -> Diamond Boots"),
        ("armorer", 5, 16, "minecraft:emerald", 8, "minecraft:diamond_helmet", 1, "8 Emerald -> Diamond Helmet"),
        ("armorer", 5, 17, "minecraft:emerald", 16, "minecraft:diamond_chestplate", 1, "16 Emerald -> Diamond Chestplate"),
        // Toolsmith
        ("toolsmith", 1, 0, "minecraft:coal", 15, "minecraft:emerald", 1, "15 Coal -> 1 Emerald"),
        ("toolsmith", 1, 1, "minecraft:emerald", 1, "minecraft:stone_axe", 1, "1 Emerald -> Stone Axe"),
        ("toolsmith", 1, 2, "minecraft:emerald", 1, "minecraft:stone_shovel", 1, "1 Emerald -> Stone Shovel"),
        ("toolsmith", 1, 3, "minecraft:emerald", 1, "minecraft:stone_pickaxe", 1, "1 Emerald -> Stone Pickaxe"),
        ("toolsmith", 1, 4, "minecraft:emerald", 1, "minecraft:stone_hoe", 1, "1 Emerald -> Stone Hoe"),
        ("toolsmith", 2, 5, "minecraft:iron_ingot", 4, "minecraft:emerald", 1, "4 Iron Ingot -> 1 Emerald"),
        ("toolsmith", 2, 6, "minecraft:emerald", 36, "minecraft:bell", 1, "36 Emerald -> 1 Bell"),
        ("toolsmith", 3, 7, "minecraft:flint", 30, "minecraft:emerald", 1, "30 Flint -> 1 Emerald"),
        ("toolsmith", 3, 8, "minecraft:emerald", 1, "minecraft:iron_axe", 1, "1 Emerald -> Iron Axe"),
        ("toolsmith", 3, 9, "minecraft:emerald", 2, "minecraft:iron_shovel", 1, "2 Emerald -> Iron Shovel"),
        ("toolsmith", 3, 10, "minecraft:emerald", 3, "minecraft:iron_pickaxe", 1, "3 Emerald -> Iron Pickaxe"),
        ("toolsmith", 3, 11, "minecraft:emerald", 4, "minecraft:diamond_hoe", 1, "4 Emerald -> Diamond Hoe"),
        ("toolsmith", 4, 12, "minecraft:diamond", 1, "minecraft:emerald", 1, "1 Diamond -> 1 Emerald"),
        ("toolsmith", 4, 13, "minecraft:emerald", 12, "minecraft:diamond_axe", 1, "12 Emerald -> Diamond Axe"),
        ("toolsmith", 4, 14, "minecraft:emerald", 5, "minecraft:diamond_shovel", 1, "5 Emerald -> Diamond Shovel"),
        ("toolsmith", 5, 15, "minecraft:emerald", 13, "minecraft:diamond_pickaxe", 1, "13 Emerald -> Diamond Pickaxe"),
        // Weaponsmith
        ("weaponsmith", 1, 0, "minecraft:coal", 15, "minecraft:emerald", 1, "15 Coal -> 1 Emerald"),
        ("weaponsmith", 1, 1, "minecraft:emerald", 3, "minecraft:iron_axe", 1, "3 Emerald -> Iron Axe"),
        ("weaponsmith", 1, 2, "minecraft:emerald", 7, "minecraft:iron_sword", 1, "7 Emerald -> Iron Sword"),
        ("weaponsmith", 2, 3, "minecraft:iron_ingot", 4, "minecraft:emerald", 1, "4 Iron Ingot -> 1 Emerald"),
        ("weaponsmith", 2, 4, "minecraft:emerald", 36, "minecraft:bell", 1, "36 Emerald -> 1 Bell"),
        ("weaponsmith", 3, 5, "minecraft:flint", 24, "minecraft:emerald", 1, "24 Flint -> 1 Emerald"),
        ("weaponsmith", 4, 6, "minecraft:diamond", 1, "minecraft:emerald", 1, "1 Diamond -> 1 Emerald"),
        ("weaponsmith", 4, 7, "minecraft:emerald", 12, "minecraft:diamond_axe", 1, "12 Emerald -> Diamond Axe"),
        ("weaponsmith", 5, 8, "minecraft:emerald", 8, "minecraft:diamond_sword", 1, "8 Emerald -> Diamond Sword"),
        // Cleric
        ("cleric", 1, 0, "minecraft:rotten_flesh", 32, "minecraft:emerald", 1, "32 Rotten Flesh -> 1 Emerald"),
        ("cleric", 1, 1, "minecraft:emerald", 1, "minecraft:redstone", 2, "1 Emerald -> 2 Redstone"),
        ("cleric", 2, 2, "minecraft:gold_ingot", 3, "minecraft:emerald", 1, "3 Gold Ingot -> 1 Emerald"),
        ("cleric", 2, 3, "minecraft:emerald", 1, "minecraft:lapis_lazuli", 1, "1 Emerald -> 1 Lapis Lazuli"),
        ("cleric", 3, 4, "minecraft:rabbit_foot", 2, "minecraft:emerald", 1, "2 Rabbit's Foot -> 1 Emerald"),
        ("cleric", 3, 5, "minecraft:emerald", 4, "minecraft:glowstone", 1, "4 Emerald -> 1 Glowstone"),
        ("cleric", 4, 6, "minecraft:turtle_scute", 4, "minecraft:emerald", 1, "4 Turtle Scute -> 1 Emerald"),
        ("cleric", 4, 7, "minecraft:glass_bottle", 9, "minecraft:emerald", 1, "9 Glass Bottle -> 1 Emerald"),
        ("cleric", 4, 8, "minecraft:emerald", 5, "minecraft:ender_pearl", 1, "5 Emerald -> 1 Ender Pearl"),
        ("cleric", 5, 9, "minecraft:nether_wart", 22, "minecraft:emerald", 1, "22 Nether Wart -> 1 Emerald"),
        ("cleric", 5, 10, "minecraft:emerald", 3, "minecraft:experience_bottle", 1, "3 Emerald -> Bottle o' Enchanting"),
        // Cartographer
        ("cartographer", 1, 0, "minecraft:paper", 24, "minecraft:emerald", 1, "24 Paper -> 1 Emerald"),
        ("cartographer", 1, 1, "minecraft:emerald", 7, "minecraft:map", 1, "7 Emerald -> 1 Empty Map"),
        ("cartographer", 2, 2, "minecraft:glass_pane", 11, "minecraft:emerald", 1, "11 Glass Pane -> 1 Emerald"),
        ("cartographer", 2, 3, "minecraft:emerald", 13, "minecraft:filled_map", 1, "13 Emerald -> Explorer Map"),
        ("cartographer", 3, 4, "minecraft:compass", 1, "minecraft:emerald", 1, "1 Compass -> 1 Emerald"),
        ("cartographer", 4, 5, "minecraft:emerald", 7, "minecraft:item_frame", 1, "7 Emerald -> 1 Item Frame"),
        ("cartographer", 4, 6, "minecraft:emerald", 3, "minecraft:white_banner", 1, "3 Emerald -> 1 Banner"),
        ("cartographer", 5, 7, "minecraft:emerald", 8, "minecraft:globe_banner_pattern", 1, "8 Emerald -> Globe Banner Pattern"),
        // Butcher
        ("butcher", 1, 0, "minecraft:chicken", 14, "minecraft:emerald", 1, "14 Raw Chicken -> 1 Emerald"),
        ("butcher", 1, 1, "minecraft:porkchop", 7, "minecraft:emerald", 1, "7 Raw Porkchop -> 1 Emerald"),
        ("butcher", 1, 2, "minecraft:rabbit", 4, "minecraft:emerald", 1, "4 Raw Rabbit -> 1 Emerald"),
        ("butcher", 1, 3, "minecraft:emerald", 1, "minecraft:rabbit_stew", 1, "1 Emerald -> 1 Rabbit Stew"),
        ("butcher", 2, 4, "minecraft:coal", 15, "minecraft:emerald", 1, "15 Coal -> 1 Emerald"),
        ("butcher", 2, 5, "minecraft:emerald", 1, "minecraft:cooked_porkchop", 5, "1 Emerald -> 5 Cooked Porkchop"),
        ("butcher", 2, 6, "minecraft:emerald", 1, "minecraft:cooked_chicken", 8, "1 Emerald -> 8 Cooked Chicken"),
        ("butcher", 3, 7, "minecraft:mutton", 7, "minecraft:emerald", 1, "7 Raw Mutton -> 1 Emerald"),
        ("butcher", 3, 8, "minecraft:beef", 10, "minecraft:emerald", 1, "10 Raw Beef -> 1 Emerald"),
        ("butcher", 4, 9, "minecraft:dried_kelp_block", 10, "minecraft:emerald", 1, "10 Dried Kelp Block -> 1 Emerald"),
        ("butcher", 5, 10, "minecraft:sweet_berries", 10, "minecraft:emerald", 1, "10 Sweet Berries -> 1 Emerald"),
        // Leatherworker
        ("leatherworker", 1, 0, "minecraft:leather", 6, "minecraft:emerald", 1, "6 Leather -> 1 Emerald"),
        ("leatherworker", 1, 1, "minecraft:emerald", 3, "minecraft:leather_leggings", 1, "3 Emerald -> Leather Pants"),
        ("leatherworker", 1, 2, "minecraft:emerald", 7, "minecraft:leather_chestplate", 1, "7 Emerald -> Leather Tunic"),
        ("leatherworker", 2, 3, "minecraft:flint", 26, "minecraft:emerald", 1, "26 Flint -> 1 Emerald"),
        ("leatherworker", 2, 4, "minecraft:emerald", 5, "minecraft:leather_helmet", 1, "5 Emerald -> Leather Cap"),
        ("leatherworker", 2, 5, "minecraft:emerald", 4, "minecraft:leather_boots", 1, "4 Emerald -> Leather Boots"),
        ("leatherworker", 3, 6, "minecraft:rabbit_hide", 9, "minecraft:emerald", 1, "9 Rabbit Hide -> 1 Emerald"),
        ("leatherworker", 4, 7, "minecraft:turtle_scute", 4, "minecraft:emerald", 1, "4 Turtle Scute -> 1 Emerald"),
        ("leatherworker", 4, 8, "minecraft:emerald", 6, "minecraft:leather_horse_armor", 1, "6 Emerald -> Leather Horse Armor"),
        ("leatherworker", 5, 9, "minecraft:emerald", 6, "minecraft:saddle", 1, "6 Emerald -> 1 Saddle"),
        // Mason
        ("mason", 1, 0, "minecraft:clay_ball", 10, "minecraft:emerald", 1, "10 Clay -> 1 Emerald"),
        ("mason", 1, 1, "minecraft:emerald", 1, "minecraft:brick", 10, "1 Emerald -> 10 Brick"),
        ("mason", 2, 2, "minecraft:stone", 20, "minecraft:emerald", 1, "20 Stone -> 1 Emerald"),
        ("mason", 2, 3, "minecraft:emerald", 1, "minecraft:chiseled_stone_bricks", 4, "1 Emerald -> 4 Chiseled Stone Bricks"),
        ("mason", 3, 4, "minecraft:granite", 16, "minecraft:emerald", 1, "16 Granite -> 1 Emerald"),
        ("mason", 3, 5, "minecraft:andesite", 16, "minecraft:emerald", 1, "16 Andesite -> 1 Emerald"),
        ("mason", 3, 6, "minecraft:diorite", 16, "minecraft:emerald", 1, "16 Diorite -> 1 Emerald"),
        ("mason", 3, 7, "minecraft:emerald", 1, "minecraft:polished_andesite", 4, "1 Emerald -> 4 Polished Andesite"),
        ("mason", 3, 8, "minecraft:emerald", 1, "minecraft:polished_granite", 4, "1 Emerald -> 4 Polished Granite"),
        ("mason", 3, 9, "minecraft:emerald", 1, "minecraft:polished_diorite", 4, "1 Emerald -> 4 Polished Diorite"),
        ("mason", 3, 10, "minecraft:emerald", 1, "minecraft:dripstone_block", 4, "1 Emerald -> 4 Dripstone Block"),
        ("mason", 4, 11, "minecraft:quartz", 12, "minecraft:emerald", 1, "12 Nether Quartz -> 1 Emerald"),
        ("mason", 4, 12, "minecraft:emerald", 1, "minecraft:terracotta", 1, "1 Emerald -> 1 Terracotta"),
        ("mason", 4, 13, "minecraft:emerald", 1, "minecraft:white_glazed_terracotta", 1, "1 Emerald -> Glazed Terracotta"),
        ("mason", 5, 14, "minecraft:emerald", 1, "minecraft:quartz_block", 1, "1 Emerald -> 1 Quartz Block"),
        ("mason", 5, 15, "minecraft:emerald", 1, "minecraft:quartz_pillar", 1, "1 Emerald -> 1 Quartz Pillar"),
        // Shepherd
        ("shepherd", 1, 0, "minecraft:white_wool", 18, "minecraft:emerald", 1, "18 White Wool -> 1 Emerald"),
        ("shepherd", 1, 1, "minecraft:brown_wool", 18, "minecraft:emerald", 1, "18 Brown Wool -> 1 Emerald"),
        ("shepherd", 1, 2, "minecraft:black_wool", 18, "minecraft:emerald", 1, "18 Black Wool -> 1 Emerald"),
        ("shepherd", 1, 3, "minecraft:gray_wool", 18, "minecraft:emerald", 1, "18 Gray Wool -> 1 Emerald"),
        ("shepherd", 1, 4, "minecraft:emerald", 2, "minecraft:shears", 1, "2 Emerald -> 1 Shears"),
        ("shepherd", 2, 5, "minecraft:white_dye", 12, "minecraft:emerald", 1, "12 Dye -> 1 Emerald"),
        ("shepherd", 2, 6, "minecraft:emerald", 1, "minecraft:white_carpet", 4, "1 Emerald -> 4 Carpet"),
        ("shepherd", 3, 7, "minecraft:emerald", 3, "minecraft:white_bed", 1, "3 Emerald -> 1 Bed"),
        ("shepherd", 4, 8, "minecraft:emerald", 3, "minecraft:white_banner", 1, "3 Emerald -> 1 Banner"),
        ("shepherd", 5, 9, "minecraft:emerald", 2, "minecraft:painting", 3, "2 Emerald -> 3 Painting"),
        // Fisherman
        ("fisherman", 1, 0, "minecraft:string", 20, "minecraft:emerald", 1, "20 String -> 1 Emerald"),
        ("fisherman", 1, 1, "minecraft:coal", 10, "minecraft:emerald", 1, "10 Coal -> 1 Emerald"),
        ("fisherman", 1, 2, "minecraft:emerald", 1, "minecraft:cooked_cod", 6, "1 Emerald -> 6 Cooked Cod"),
        ("fisherman", 1, 3, "minecraft:emerald", 3, "minecraft:cod_bucket", 1, "3 Emerald -> Bucket of Cod"),
        ("fisherman", 2, 4, "minecraft:cod", 15, "minecraft:emerald", 1, "15 Raw Cod -> 1 Emerald"),
        ("fisherman", 2, 5, "minecraft:emerald", 1, "minecraft:cooked_salmon", 6, "1 Emerald -> 6 Cooked Salmon"),
        ("fisherman", 2, 6, "minecraft:emerald", 2, "minecraft:campfire", 1, "2 Emerald -> 1 Campfire"),
        ("fisherman", 3, 7, "minecraft:salmon", 13, "minecraft:emerald", 1, "13 Raw Salmon -> 1 Emerald"),
        ("fisherman", 3, 8, "minecraft:emerald", 6, "minecraft:fishing_rod", 1, "6 Emerald -> Fishing Rod"),
        ("fisherman", 4, 9, "minecraft:tropical_fish", 6, "minecraft:emerald", 1, "6 Tropical Fish -> 1 Emerald"),
        ("fisherman", 5, 10, "minecraft:pufferfish", 4, "minecraft:emerald", 1, "4 Pufferfish -> 1 Emerald"),
        ("fisherman", 5, 11, "minecraft:oak_boat", 1, "minecraft:emerald", 1, "1 Boat -> 1 Emerald"),
        // Wandering Trader
        ("wandering_trader", 1, 0, "minecraft:emerald", 3, "minecraft:blue_ice", 1, "3 Emerald -> 1 Blue Ice"),
        ("wandering_trader", 1, 1, "minecraft:emerald", 1, "minecraft:packed_ice", 1, "1 Emerald -> 1 Packed Ice"),
        ("wandering_trader", 1, 2, "minecraft:emerald", 5, "minecraft:nautilus_shell", 1, "5 Emerald -> 1 Nautilus Shell"),
        ("wandering_trader", 1, 3, "minecraft:emerald", 4, "minecraft:slime_ball", 1, "4 Emerald -> 1 Slimeball"),
        ("wandering_trader", 1, 4, "minecraft:emerald", 5, "minecraft:moss_block", 2, "5 Emerald -> 2 Moss Block"),
        ("wandering_trader", 1, 5, "minecraft:emerald", 1, "minecraft:gunpowder", 1, "1 Emerald -> 1 Gunpowder"),
        ("wandering_trader", 1, 6, "minecraft:emerald", 3, "minecraft:podzol", 3, "3 Emerald -> 3 Podzol"),
        ("wandering_trader", 1, 7, "minecraft:emerald", 3, "minecraft:kelp", 1, "3 Emerald -> 1 Kelp"),
        ("wandering_trader", 1, 8, "minecraft:emerald", 5, "minecraft:oak_sapling", 1, "5 Emerald -> 1 Sapling"),
        ("wandering_trader", 1, 9, "minecraft:emerald", 5, "minecraft:pufferfish_bucket", 1, "5 Emerald -> Bucket of Pufferfish"),
        ("wandering_trader", 1, 10, "minecraft:emerald", 5, "minecraft:tropical_fish_bucket", 1, "5 Emerald -> Bucket of Tropical Fish"),
        ("wandering_trader", 1, 11, "minecraft:emerald", 3, "minecraft:tube_coral_block", 1, "3 Emerald -> Coral Block"),
    ];

    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM villager_trades", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if count >= trades.len() as i64 {
        return Ok(());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        for (prof, level, slot, in_item, in_cnt, out_item, out_cnt, label) in trades {
            let existing: Option<i64> = tx
                .query_row(
                    "SELECT id FROM villager_trades
                     WHERE profession = ?1 AND input_item = ?2 AND output_item = ?3 LIMIT 1",
                    params![prof, in_item, out_item],
                    |r| r.get(0),
                )
                .ok();
            if existing.is_none() {
                tx.execute(
                    "INSERT INTO villager_trades
                     (profession, level, slot, input_item, input_count, output_item, output_count, label)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![prof, level, slot, in_item, in_cnt, out_item, out_cnt, label],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_get_villager_trades(
    db: tauri::State<'_, DbState>,
    profession: String,
) -> Result<Vec<VillagerTradeRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let map_row = |row: &rusqlite::Row| -> rusqlite::Result<VillagerTradeRecord> {
        Ok(VillagerTradeRecord {
            id: row.get(0)?,
            profession: row.get(1)?,
            level: row.get(2)?,
            slot: row.get(3)?,
            input_item: row.get(4)?,
            input_count: row.get(5)?,
            output_item: row.get(6)?,
            output_count: row.get(7)?,
            label: row.get(8)?,
        })
    };

    if profession == "nearest" || profession.trim().is_empty() {
        let mut stmt = conn
            .prepare(
                "SELECT id, profession, level, slot, input_item, input_count, output_item, output_count, label
                 FROM villager_trades ORDER BY profession ASC, level ASC, slot ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, profession, level, slot, input_item, input_count, output_item, output_count, label
                 FROM villager_trades WHERE profession = ?1 ORDER BY level ASC, slot ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![profession], map_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }
}

fn upsert_trade_row(
    conn: &Connection,
    profession: &str,
    level: i32,
    slot: i32,
    input_item: &str,
    input_count: i32,
    output_item: &str,
    output_count: i32,
    label: &str,
) -> Result<VillagerTradeRecord, String> {
    let existing_id: Option<i64> = conn
        .query_row(
            "SELECT id FROM villager_trades
             WHERE profession = ?1 AND input_item = ?2 AND output_item = ?3 LIMIT 1",
            params![profession, input_item, output_item],
            |r| r.get(0),
        )
        .ok();

    let id = if let Some(id) = existing_id {
        conn.execute(
            "UPDATE villager_trades
             SET level = ?1, slot = ?2, input_count = ?3, output_count = ?4, label = ?5
             WHERE id = ?6",
            params![level, slot, input_count, output_count, label, id],
        )
        .map_err(|e| e.to_string())?;
        id
    } else {
        conn.execute(
            "INSERT INTO villager_trades
             (profession, level, slot, input_item, input_count, output_item, output_count, label)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                profession,
                level,
                slot,
                input_item,
                input_count,
                output_item,
                output_count,
                label
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };

    Ok(VillagerTradeRecord {
        id,
        profession: profession.to_string(),
        level,
        slot,
        input_item: input_item.to_string(),
        input_count,
        output_item: output_item.to_string(),
        output_count,
        label: label.to_string(),
    })
}

pub fn record_discovered_trades(
    app: &tauri::AppHandle,
    profession: &str,
    offers: &[(usize, String, i32, String, i32)],
) {
    use tauri::{Emitter, Manager};

    let Some(db) = app.try_state::<DbState>() else {
        return;
    };
    let Ok(conn) = db.0.lock() else {
        return;
    };

    let mut changed = false;
    for (slot, in_item, in_cnt, out_item, out_cnt) in offers {
        let label = format!(
            "{} {} -> {} {}",
            in_cnt,
            format_display_name(in_item),
            out_cnt,
            format_display_name(out_item)
        );
        if upsert_trade_row(
            &conn,
            profession,
            1,
            *slot as i32,
            in_item,
            *in_cnt,
            out_item,
            *out_cnt,
            &label,
        )
        .is_ok()
        {
            changed = true;
        }
    }

    if changed {
        let _ = app.emit("villager-trades-updated", ());
    }
}

#[tauri::command]
pub fn db_add_villager_trade(
    db: tauri::State<'_, DbState>,
    profession: String,
    input_item: String,
    input_count: i32,
    output_item: String,
    output_count: i32,
) -> Result<VillagerTradeRecord, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let prof = if profession.trim().is_empty() || profession == "nearest" {
        "custom".to_string()
    } else {
        profession.trim().to_ascii_lowercase()
    };
    let in_id = if input_item.contains(':') {
        input_item.trim().to_ascii_lowercase()
    } else {
        format!("minecraft:{}", input_item.trim().to_ascii_lowercase())
    };
    let out_id = if output_item.contains(':') {
        output_item.trim().to_ascii_lowercase()
    } else {
        format!("minecraft:{}", output_item.trim().to_ascii_lowercase())
    };
    let in_cnt = input_count.max(1);
    let out_cnt = output_count.max(1);
    let label = format!(
        "{} {} -> {} {}",
        in_cnt,
        format_display_name(&in_id),
        out_cnt,
        format_display_name(&out_id)
    );

    upsert_trade_row(&conn, &prof, 1, 99, &in_id, in_cnt, &out_id, out_cnt, &label)
}

#[tauri::command]
pub fn db_delete_villager_trade(db: tauri::State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM villager_trades WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
