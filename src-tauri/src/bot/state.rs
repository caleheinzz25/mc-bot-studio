use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use azalea::core::entity_id::MinecraftEntityId;
use azalea::prelude::*;
use azalea::protocol::packets::game::c_merchant_offers::MerchantOffer;
use serde::Serialize;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BotStatus {
    pub account_id: String,
    pub connected: bool,
    pub connecting: bool,
    pub username: Option<String>,
    pub address: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BotVitalsSnapshot {
    pub health: Option<f32>,
    pub food: Option<u32>,
    pub xp_level: Option<u32>,
    pub min_durability: Option<i32>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub z: Option<f64>,
}

#[derive(Default, Clone)]
pub struct BotInstance {
    pub client: Arc<Mutex<Option<Client>>>,
    pub status: Arc<Mutex<BotStatus>>,
    pub cancelled: Arc<AtomicBool>,
    pub active_cancel: Arc<Mutex<Option<Arc<AtomicBool>>>>,
    pub generation: Arc<AtomicU64>,
    pub vitals: Arc<Mutex<BotVitalsSnapshot>>,
    pub villager_cooldowns: Arc<Mutex<HashMap<MinecraftEntityId, Instant>>>,
    pub merchant_offers: Arc<Mutex<Option<(i32, Vec<MerchantOffer>)>>>,
}

impl BotInstance {
    pub fn new(account_id: &str) -> Self {
        Self {
            status: Arc::new(Mutex::new(BotStatus {
                account_id: account_id.to_string(),
                ..Default::default()
            })),
            ..Default::default()
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct NearbyMonitorConfig {
    pub enabled: bool,
    pub max_distance: f64,
    pub interval_secs: u64,
}

impl Default for NearbyMonitorConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            max_distance: 32.0,
            interval_secs: 5,
        }
    }
}

#[derive(Default, Clone)]
pub struct BotManager {
    pub instances: Arc<Mutex<HashMap<String, BotInstance>>>,
    pub nearby_monitor: Arc<Mutex<NearbyMonitorConfig>>,
}

impl BotManager {
    pub fn get_or_create(&self, account_id: &str) -> BotInstance {
        let mut map = self.instances.lock().unwrap();
        map.entry(account_id.to_string())
            .or_insert_with(|| BotInstance::new(account_id))
            .clone()
    }

    pub fn get(&self, account_id: &str) -> Option<BotInstance> {
        self.instances.lock().unwrap().get(account_id).cloned()
    }

    pub fn all_statuses(&self) -> HashMap<String, BotStatus> {
        self.instances
            .lock()
            .unwrap()
            .iter()
            .map(|(k, inst)| (k.clone(), inst.status.lock().unwrap().clone()))
            .collect()
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BotInventorySnapshot {
    pub items: BTreeMap<String, i32>,
    pub empty_slots: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InventorySlotInfo {
    pub item_id: Option<String>,
    pub count: i32,
    pub damage: Option<i32>,
    pub max_damage: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotInventoryGrid {
    pub armor: Vec<InventorySlotInfo>,
    pub offhand: InventorySlotInfo,
    pub main: Vec<InventorySlotInfo>,
    pub hotbar: Vec<InventorySlotInfo>,
    pub selected_hotbar_slot: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotChatEventPayload {
    pub account_id: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotDisconnectEventPayload {
    pub account_id: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotInventoryEventPayload {
    pub account_id: String,
    pub items: BTreeMap<String, i32>,
    pub empty_slots: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotHealthEventPayload {
    pub account_id: String,
    pub health: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotHitEventPayload {
    pub account_id: String,
    pub damage: f32,
    pub health: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotHungerEventPayload {
    pub account_id: String,
    pub food: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotXpEventPayload {
    pub account_id: String,
    pub level: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotNearbyPlayerEventPayload {
    pub account_id: String,
    pub distance: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotDurabilityEventPayload {
    pub account_id: String,
    pub min_durability: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotDeathEventPayload {
    pub account_id: String,
}

#[derive(Default, Clone, Component)]
pub struct AzaleaState {
    pub account_id: String,
    pub client: Arc<Mutex<Option<Client>>>,
    pub status: Arc<Mutex<BotStatus>>,
    pub app: Option<AppHandle>,
    pub auto_reconnect: bool,
    pub cancel_flag: Arc<AtomicBool>,
    pub nearby_monitor: Arc<Mutex<NearbyMonitorConfig>>,
    pub last_packet_at: Arc<Mutex<Option<Instant>>>,
    pub timed_out: Arc<AtomicBool>,
    pub last_health: Arc<Mutex<Option<f32>>>,
    pub last_hit_at: Arc<Mutex<Option<Instant>>>,
    pub last_food: Arc<Mutex<Option<u32>>>,
    pub last_xp_level: Arc<Mutex<Option<u32>>>,
    pub last_min_durability: Arc<Mutex<Option<i32>>>,
    pub vitals: Arc<Mutex<BotVitalsSnapshot>>,
    pub tick_counter: Arc<Mutex<u64>>,
    pub last_inventory: Arc<Mutex<Option<BotInventorySnapshot>>>,
    pub merchant_offers: Arc<Mutex<Option<(i32, Vec<MerchantOffer>)>>>,
}
