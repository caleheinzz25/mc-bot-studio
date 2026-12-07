use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use azalea::core::entity_id::MinecraftEntityId;
use azalea::ecs::prelude::{Or, With};
use azalea::entity::metadata;
use azalea::inventory::Menu;
use azalea::pathfinder::goals::RadiusGoal;
use azalea::pathfinder::PathfinderOpts;
use azalea::prelude::*;
use azalea::protocol::packets::game::{
    ServerboundSelectTrade,
    c_merchant_offers::MerchantOffer,
};
use azalea::registry::builtin::VillagerProfession;
use azalea::registry::item::ItemStack;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TradePair {
    pub input: String,
    pub output: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VillagerTradeRequest {
    pub pairs: Vec<TradePair>,
    pub fallback_slot: usize,
    pub qty: usize,
    pub villager_filter: String,
    pub skip_missing: bool,
    pub max_pay: Option<i32>,
    pub next_villager_on_exceed: bool,
    pub wait_restock: bool,
}

impl Default for VillagerTradeRequest {
    fn default() -> Self {
        Self {
            pairs: Vec::new(),
            fallback_slot: 0,
            qty: 1,
            villager_filter: "nearest".to_string(),
            skip_missing: true,
            max_pay: None,
            next_villager_on_exceed: true,
            wait_restock: false,
        }
    }
}

fn normalize_item_id(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.contains(':') {
        trimmed
    } else {
        format!("minecraft:{trimmed}")
    }
}

pub fn parse_villager_trade_args(args: &[&str]) -> Result<VillagerTradeRequest, String> {
    if args.is_empty() || !args[0].eq_ignore_ascii_case("villager") {
        return Err("Only '#trade villager ...' is supported right now".to_string());
    }

    let mut req = VillagerTradeRequest::default();

    for token in &args[1..] {
        if let Some(val) = token.strip_prefix("trades=") {
            for pair in val.split(',').filter(|s| !s.trim().is_empty()) {
                let Some((inp, out)) = pair.split_once("->") else {
                    return Err(format!("Invalid trade pair '{pair}', expected input->output"));
                };
                req.pairs.push(TradePair {
                    input: normalize_item_id(inp),
                    output: normalize_item_id(out),
                });
            }
        } else if let Some(val) = token.strip_prefix("slot=") {
            req.fallback_slot = val
                .parse::<usize>()
                .map_err(|_| format!("Invalid slot '{val}'"))?;
        } else if let Some(val) = token.strip_prefix("qty=") {
            req.qty = val
                .parse::<usize>()
                .map_err(|_| format!("Invalid qty '{val}'"))?
                .max(1);
        } else if let Some(val) = token.strip_prefix("villager=") {
            req.villager_filter = val.trim().to_ascii_lowercase();
        } else if let Some(val) = token.strip_prefix("missing=") {
            req.skip_missing = val.eq_ignore_ascii_case("skip");
        } else if let Some(val) = token.strip_prefix("max_pay=") {
            let parsed = val
                .parse::<i32>()
                .map_err(|_| format!("Invalid max_pay '{val}'"))?;
            if parsed > 0 {
                req.max_pay = Some(parsed);
            }
        } else if let Some(val) = token.strip_prefix("on_exceed=") {
            req.next_villager_on_exceed = val.eq_ignore_ascii_case("next_villager");
        } else if let Some(val) = token.strip_prefix("wait=").or_else(|| token.strip_prefix("restock=")) {
            req.wait_restock = val.eq_ignore_ascii_case("true");
        }
    }

    Ok(req)
}

fn parse_profession(name: &str) -> Option<VillagerProfession> {
    match name {
        "armorer" => Some(VillagerProfession::Armorer),
        "butcher" => Some(VillagerProfession::Butcher),
        "cartographer" => Some(VillagerProfession::Cartographer),
        "cleric" => Some(VillagerProfession::Cleric),
        "farmer" => Some(VillagerProfession::Farmer),
        "fisherman" => Some(VillagerProfession::Fisherman),
        "fletcher" => Some(VillagerProfession::Fletcher),
        "leatherworker" => Some(VillagerProfession::Leatherworker),
        "librarian" => Some(VillagerProfession::Librarian),
        "mason" => Some(VillagerProfession::Mason),
        "nitwit" => Some(VillagerProfession::Nitwit),
        "shepherd" => Some(VillagerProfession::Shepherd),
        "toolsmith" => Some(VillagerProfession::Toolsmith),
        "weaponsmith" => Some(VillagerProfession::Weaponsmith),
        _ => None,
    }
}

fn profession_to_str(prof: VillagerProfession) -> &'static str {
    match prof {
        VillagerProfession::Armorer => "armorer",
        VillagerProfession::Butcher => "butcher",
        VillagerProfession::Cartographer => "cartographer",
        VillagerProfession::Cleric => "cleric",
        VillagerProfession::Farmer => "farmer",
        VillagerProfession::Fisherman => "fisherman",
        VillagerProfession::Fletcher => "fletcher",
        VillagerProfession::Leatherworker => "leatherworker",
        VillagerProfession::Librarian => "librarian",
        VillagerProfession::Mason => "mason",
        VillagerProfession::Nitwit => "nitwit",
        VillagerProfession::Shepherd => "shepherd",
        VillagerProfession::Toolsmith => "toolsmith",
        VillagerProfession::Weaponsmith => "weaponsmith",
        _ => "custom",
    }
}

fn entity_profession_label(entity_ref: &azalea::EntityRef) -> String {
    if entity_ref
        .get_component::<metadata::WanderingTrader>()
        .is_some()
    {
        return "wandering_trader".to_string();
    }
    if let Some(data) = entity_ref.get_component::<metadata::VillagerVillagerData>() {
        return profession_to_str(data.0.profession).to_string();
    }
    "custom".to_string()
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TradeChatPayload {
    account_id: String,
    message: String,
}

fn emit_trade_log(app: Option<&AppHandle>, account_id: &str, msg: impl AsRef<str>) {
    if let Some(app) = app {
        let _ = app.emit(
            "bot-chat",
            TradeChatPayload {
                account_id: account_id.to_string(),
                message: format!("[Trade] {}", msg.as_ref()),
            },
        );
    }
}

fn offer_matches_pair(offer: &MerchantOffer, pair: &TradePair) -> bool {
    let input_id = offer.base_cost_a.item.to_string();
    let output_id = match &offer.result {
        ItemStack::Present(data) => data.kind.to_string(),
        ItemStack::Empty => return false,
    };
    input_id == pair.input && output_id == pair.output
}

fn effective_cost_a(offer: &MerchantOffer) -> i32 {
    (offer.base_cost_a.count + offer.special_price_diff).max(1)
}

fn select_matching_offer_indices(
    offers: &[MerchantOffer],
    req: &VillagerTradeRequest,
) -> Vec<usize> {
    if req.pairs.is_empty() {
        if let Some(offer) = offers.get(req.fallback_slot) {
            if !offer.out_of_stock
                && offer.uses < offer.max_uses
                && req.max_pay.is_none_or(|max| effective_cost_a(offer) <= max)
            {
                return vec![req.fallback_slot];
            }
        }
        return Vec::new();
    }

    let mut matched = Vec::new();
    for pair in &req.pairs {
        if let Some((idx, _)) = offers.iter().enumerate().find(|(_, offer)| {
            offer_matches_pair(offer, pair)
                && !offer.out_of_stock
                && offer.uses < offer.max_uses
                && req.max_pay.is_none_or(|max| effective_cost_a(offer) <= max)
        }) {
            if !matched.contains(&idx) {
                matched.push(idx);
            }
        } else if !req.skip_missing {
            return Vec::new();
        }
    }
    matched
}

fn describe_offer_mismatch(offers: &[MerchantOffer], req: &VillagerTradeRequest) -> String {
    if req.pairs.is_empty() {
        return match offers.get(req.fallback_slot) {
            None => format!("no offer at slot {}", req.fallback_slot),
            Some(offer) if offer.out_of_stock || offer.uses >= offer.max_uses => {
                format!("slot {} out of stock ({}/{})", req.fallback_slot, offer.uses, offer.max_uses)
            }
            Some(offer) => {
                let cost = effective_cost_a(offer);
                format!(
                    "slot {} costs {} > max_pay={}",
                    req.fallback_slot,
                    cost,
                    req.max_pay.unwrap_or(cost)
                )
            }
        };
    }

    let mut reasons = Vec::new();
    for pair in &req.pairs {
        let matching_offers: Vec<&MerchantOffer> = offers
            .iter()
            .filter(|o| offer_matches_pair(o, pair))
            .collect();
        if matching_offers.is_empty() {
            reasons.push(format!("no {}->{} offer", pair.input, pair.output));
            continue;
        }
        let in_stock: Vec<&&MerchantOffer> = matching_offers
            .iter()
            .filter(|o| !o.out_of_stock && o.uses < o.max_uses)
            .collect();
        if in_stock.is_empty() {
            let first = matching_offers[0];
            reasons.push(format!(
                "{} out of stock ({}/{})",
                pair.output, first.uses, first.max_uses
            ));
            continue;
        }
        let min_cost = in_stock
            .iter()
            .map(|o| effective_cost_a(o))
            .min()
            .unwrap_or(0);
        if let Some(max_pay) = req.max_pay {
            if min_cost > max_pay {
                reasons.push(format!(
                    "{} costs {} > max_pay={}",
                    pair.output, min_cost, max_pay
                ));
            }
        }
    }
    if reasons.is_empty() {
        "no matching/affordable trade".to_string()
    } else {
        reasons.join(", ")
    }
}

async fn walk_within_reach(
    client: &Client,
    entity_ref: &azalea::EntityRef,
    target_pos: azalea::Vec3,
    no_mine_opts: &PathfinderOpts,
) -> f64 {
    let mut dist = entity_ref.distance_to_client().unwrap_or(f64::MAX);
    if dist <= 2.8 {
        return dist;
    }

    let _ = tokio::time::timeout(
        Duration::from_secs(6),
        client.goto_with_opts(RadiusGoal::new(target_pos, 2.5), no_mine_opts.clone()),
    )
    .await;
    dist = entity_ref.distance_to_client().unwrap_or(f64::MAX);
    if dist <= 4.2 {
        return dist;
    }

    // Villagers in trading halls often stand behind trapdoors/blocks; try adjacent aisle spots.
    const OFFSETS: [(f64, f64); 8] = [
        (1.5, 0.0),
        (-1.5, 0.0),
        (0.0, 1.5),
        (0.0, -1.5),
        (2.0, 0.0),
        (-2.0, 0.0),
        (0.0, 2.0),
        (0.0, -2.0),
    ];
    for (dx, dz) in OFFSETS {
        let aisle_pos = azalea::Vec3::new(target_pos.x + dx, target_pos.y, target_pos.z + dz);
        let _ = tokio::time::timeout(
            Duration::from_secs(3),
            client.goto_with_opts(RadiusGoal::new(aisle_pos, 1.2), no_mine_opts.clone()),
        )
        .await;
        dist = entity_ref.distance_to_client().unwrap_or(f64::MAX);
        if dist <= 4.2 {
            break;
        }
    }
    dist
}

fn find_candidate_villagers(
    client: &Client,
    filter: &str,
) -> Result<Vec<azalea::EntityRef>, String> {
    let entities = if filter == "wandering_trader" {
        client
            .nearest_entities::<With<metadata::WanderingTrader>>()
            .map_err(|e| format!("Failed to query wandering traders: {e:?}"))?
    } else if let Some(prof) = parse_profession(filter) {
        client
            .nearest_entities_by::<&metadata::VillagerVillagerData, With<metadata::Villager>>(
                move |data: &metadata::VillagerVillagerData| data.0.profession == prof,
            )
            .map_err(|e| format!("Failed to query {filter} villagers: {e:?}"))?
    } else {
        client
            .nearest_entities::<Or<(With<metadata::Villager>, With<metadata::WanderingTrader>)>>()
            .map_err(|e| format!("Failed to query villagers: {e:?}"))?
    };

    Ok(entities.into_vec())
}

pub async fn run_villager_trade(
    client: Client,
    account_id: String,
    req: VillagerTradeRequest,
    merchant_offers: Arc<Mutex<Option<(i32, Vec<MerchantOffer>)>>>,
    villager_cooldowns: Arc<Mutex<HashMap<MinecraftEntityId, Instant>>>,
    app: Option<AppHandle>,
) {
    let all_candidates = match find_candidate_villagers(&client, &req.villager_filter) {
        Ok(list) => list,
        Err(err) => {
            emit_trade_log(app.as_ref(), &account_id, err);
            return;
        }
    };

    if all_candidates.is_empty() {
        emit_trade_log(
            app.as_ref(),
            &account_id,
            format!("No matching villager found nearby (filter: {})", req.villager_filter),
        );
        return;
    }

    let now = Instant::now();
    let candidates: Vec<azalea::EntityRef> = {
        let mut cd = villager_cooldowns.lock().unwrap();
        cd.retain(|_, until| *until > now);
        all_candidates
            .into_iter()
            .filter(|ent| {
                ent.component::<MinecraftEntityId>()
                    .ok()
                    .is_none_or(|id| !cd.contains_key(&*id))
            })
            .collect()
    };

    if candidates.is_empty() {
        emit_trade_log(
            app.as_ref(),
            &account_id,
            "All matching villagers are on 60s cooldown (out of stock / skipped). Waiting 5s...",
        );
        tokio::time::sleep(Duration::from_secs(5)).await;
        return;
    }

    emit_trade_log(
        app.as_ref(),
        &account_id,
        format!(
            "Found {} eligible villager(s) (filter: {}). Walking to nearest...",
            candidates.len(),
            req.villager_filter
        ),
    );

    let no_mine_opts = PathfinderOpts::new().allow_mining(false);

    for (cand_idx, entity_ref) in candidates.into_iter().enumerate() {
        let mc_id = entity_ref.component::<MinecraftEntityId>().ok().map(|id| *id);
        let Ok(target_pos) = entity_ref.position() else {
            continue;
        };

        let dist = walk_within_reach(&client, &entity_ref, target_pos, &no_mine_opts).await;
        if dist > 4.5 {
            emit_trade_log(
                app.as_ref(),
                &account_id,
                format!(
                    "Villager #{} unreachable (distance {:.1}m); trying next.",
                    cand_idx + 1,
                    dist
                ),
            );
            continue;
        }

        let _ = entity_ref.look_at();
        tokio::time::sleep(Duration::from_millis(100)).await;

        *merchant_offers.lock().unwrap() = None;
        entity_ref.interact();

        // Wait up to 3s for Merchant menu + MerchantOffers packet.
        let mut opened: Option<(i32, Vec<MerchantOffer>)> = None;
        for _ in 0..60 {
            tokio::time::sleep(Duration::from_millis(50)).await;
            let inv_ok = client
                .get_inventory()
                .ok()
                .and_then(|h| h.menu().ok().flatten().map(|m| (h.id(), m)))
                .is_some_and(|(id, m)| id != 0 && matches!(m, Menu::Merchant { .. }));

            if inv_ok {
                if let Some((cid, offers)) = merchant_offers.lock().unwrap().clone() {
                    opened = Some((cid, offers));
                    break;
                }
            }
        }

        let Some((container_id, offers)) = opened else {
            emit_trade_log(
                app.as_ref(),
                &account_id,
                format!("Villager #{} did not open merchant offers; trying next.", cand_idx + 1),
            );
            continue;
        };

        if let Some(app_handle) = app.as_ref() {
            let prof_label = entity_profession_label(&entity_ref);
            let discovered: Vec<(usize, String, i32, String, i32)> = offers
                .iter()
                .enumerate()
                .filter_map(|(slot, offer)| {
                    let ItemStack::Present(res) = &offer.result else {
                        return None;
                    };
                    Some((
                        slot,
                        offer.base_cost_a.item.to_string(),
                        offer.base_cost_a.count,
                        res.kind.to_string(),
                        res.count,
                    ))
                })
                .collect();
            crate::db::catalog::record_discovered_trades(app_handle, &prof_label, &discovered);
        }

        let matched_indices = select_matching_offer_indices(&offers, &req);
        if matched_indices.is_empty() {
            if let Ok(handle) = client.get_inventory() {
                if handle.id() == container_id {
                    handle.close();
                }
            }
            if let Some(id) = mc_id {
                villager_cooldowns
                    .lock()
                    .unwrap()
                    .insert(id, Instant::now() + Duration::from_secs(60));
            }
            if !req.next_villager_on_exceed {
                emit_trade_log(app.as_ref(), &account_id, "No matching affordable trade found. Stopping.");
                return;
            }
            let reason = describe_offer_mismatch(&offers, &req);
            emit_trade_log(
                app.as_ref(),
                &account_id,
                format!(
                    "Villager #{} skipped ({}); checking next villager...",
                    cand_idx + 1,
                    reason
                ),
            );
            continue;
        }

        let mut total_done = 0usize;
        let mut exhausted_villager = false;
        for offer_idx in matched_indices {
            let offer = &offers[offer_idx];
            let remaining_uses = (offer.max_uses - offer.uses).max(0) as usize;
            let count = req.qty.min(remaining_uses);
            if count == 0 {
                continue;
            }
            if count >= remaining_uses {
                exhausted_villager = true;
            }

            client.write_packet(ServerboundSelectTrade {
                item: offer_idx as u32,
            });
            tokio::time::sleep(Duration::from_millis(150)).await;

            for _ in 0..count {
                let Ok(handle) = client.get_inventory() else {
                    break;
                };
                if handle.id() != container_id {
                    break;
                }
                handle.shift_click(2usize);
                total_done += 1;
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
        }

        if let Ok(handle) = client.get_inventory() {
            if handle.id() == container_id {
                handle.close();
            }
        }

        if exhausted_villager
            && let Some(id) = mc_id
        {
            villager_cooldowns
                .lock()
                .unwrap()
                .insert(id, Instant::now() + Duration::from_secs(60));
        }

        emit_trade_log(
            app.as_ref(),
            &account_id,
            format!("Completed {total_done} trade operation(s) with villager #{}.", cand_idx + 1),
        );
        return;
    }

    emit_trade_log(app.as_ref(), &account_id, "Finished checking nearby villagers; no eligible trade executed.");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_villager_trade_full_flags() {
        let req = parse_villager_trade_args(&[
            "villager",
            "trades=minecraft:emerald->minecraft:enchanted_book,book->emerald",
            "qty=12",
            "villager=librarian",
            "missing=require",
            "max_pay=24",
            "on_exceed=next_villager",
            "wait=true",
        ])
        .unwrap();

        assert_eq!(
            req.pairs,
            vec![
                TradePair {
                    input: "minecraft:emerald".to_string(),
                    output: "minecraft:enchanted_book".to_string(),
                },
                TradePair {
                    input: "minecraft:book".to_string(),
                    output: "minecraft:emerald".to_string(),
                },
            ]
        );
        assert_eq!(req.qty, 12);
        assert_eq!(req.villager_filter, "librarian");
        assert!(!req.skip_missing);
        assert_eq!(req.max_pay, Some(24));
        assert!(req.next_villager_on_exceed);
        assert!(req.wait_restock);
    }

    #[test]
    fn parse_villager_trade_rejects_non_villager() {
        assert!(parse_villager_trade_args(&["player", "Steve"]).is_err());
        assert!(parse_villager_trade_args(&["villager", "trades=badpair"]).is_err());
    }
}
