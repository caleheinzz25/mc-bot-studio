import { invoke } from "@tauri-apps/api/core";
import { appendLog, getCurrentBotId, sendChat, useAllBotStatuses } from "../bot";
import type { TriggerConditionType, TriggerRule } from "../../types/automation";
import {
  activeTriggerActionsByBot,
  getRuleActions,
  getSessionConfigsFor,
  savedConfigs,
  sequenceRunningByBot,
  sessionConfigsByBot,
} from "./store";
import { flushPendingOnce, releaseBotFromSyncBarriers } from "./syncBarrier";

const lastTriggerFire = new Map<string, number>();
const pendingInventoryRechecks = new Map<string, number>();

function schedulePendingRecheck(fireKey: string, botId: string, waitMs: number) {
  if (pendingInventoryRechecks.has(fireKey)) return;
  const timerId = window.setTimeout(() => {
    pendingInventoryRechecks.delete(fireKey);
    void recheckInventoryTriggers(botId);
  }, Math.max(50, waitMs));
  pendingInventoryRechecks.set(fireKey, timerId);
}
const lastInventoryByBot = new Map<
  string,
  { items: Record<string, number>; emptySlots: number }
>();
const lastVitalsByBot = new Map<
  string,
  {
    health?: number | null;
    food?: number | null;
    xpLevel?: number | null;
    minDurability?: number | null;
  }
>();

export function clearLastInventorySnapshot(botId: string) {
  lastInventoryByBot.delete(botId);
  lastVitalsByBot.delete(botId);
  for (const [key, timerId] of pendingInventoryRechecks.entries()) {
    if (key.startsWith(`${botId}::`)) {
      window.clearTimeout(timerId);
      pendingInventoryRechecks.delete(key);
    }
  }
}

export async function recheckInventoryTriggers(botId: string) {
  if (!useAllBotStatuses()()[botId]?.connected) return;
  let snap = lastInventoryByBot.get(botId);
  if (!snap) {
    try {
      const fresh = await invoke<{ items: Record<string, number>; emptySlots: number } | null>(
        "get_bot_inventory",
        { accountId: botId },
      );
      if (fresh) {
        snap = fresh;
        lastInventoryByBot.set(botId, fresh);
      }
    } catch {
      // ignore
    }
  }
  if (snap) {
    void evaluateInventoryTriggers(snap.items, snap.emptySlots, botId);
  }

  let vitals = lastVitalsByBot.get(botId);
  if (!vitals) {
    try {
      const freshVitals = await invoke<{
        health?: number | null;
        food?: number | null;
        xpLevel?: number | null;
        minDurability?: number | null;
      } | null>("get_bot_vitals", { accountId: botId });
      if (freshVitals) {
        vitals = freshVitals;
        lastVitalsByBot.set(botId, freshVitals);
      }
    } catch {
      // ignore
    }
  }
  if (vitals) {
    if (typeof vitals.health === "number") void evaluateHealthTriggers(vitals.health, botId);
    if (typeof vitals.food === "number") void evaluateHungerTriggers(vitals.food, botId);
    if (typeof vitals.minDurability === "number") {
      void evaluateDurabilityTriggers(vitals.minDurability, botId);
    }
    if (typeof vitals.xpLevel === "number") void evaluateXpTriggers(vitals.xpLevel, botId);
  }
}

function getEffectiveActiveTriggers(botId: string): TriggerRule[] {
  const seen = new Set<string>();
  const combined: TriggerRule[] = [];

  for (const sessionItem of getSessionConfigsFor(botId)) {
    if (sessionItem.category !== "triggers") continue;
    const saved = savedConfigs().find(
      (c) => c.id === sessionItem.id && c.category === "triggers",
    );
    for (const rule of saved?.triggers ?? []) {
      if (rule.enabled && getRuleActions(rule).length > 0 && !seen.has(rule.id)) {
        seen.add(rule.id);
        combined.push(rule);
      }
    }
  }

  return combined;
}

const triggerActionQueueByBot = new Map<string, Promise<void>>();

async function runRuleActions(rule: TriggerRule, botId: string) {
  const prev = triggerActionQueueByBot.get(botId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => runRuleActionsImpl(rule, botId));
  triggerActionQueueByBot.set(botId, next);
  return next;
}

async function runRuleActionsImpl(rule: TriggerRule, botId: string) {
  const actions = getRuleActions(rule);
  activeTriggerActionsByBot.set(botId, (activeTriggerActionsByBot.get(botId) ?? 0) + 1);
  try {
    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      if (!act.command.trim()) continue;
      await sendChat(act.command, botId);
      appendLog(
        "system",
        `[Trigger: ${rule.name}] Executed (${i + 1}/${actions.length}): ${act.command}`,
        botId,
      );
      await flushPendingOnce(botId);
      if (act.delayMs > 0 && i < actions.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, act.delayMs));
        await flushPendingOnce(botId);
      }
    }
  } finally {
    const nextCount = Math.max(0, (activeTriggerActionsByBot.get(botId) ?? 1) - 1);
    activeTriggerActionsByBot.set(botId, nextCount);
    if (nextCount === 0 && !sequenceRunningByBot()[botId]) {
      releaseBotFromSyncBarriers(botId);
      await flushPendingOnce(botId);
    }
  }
}

export async function evaluateInventoryTriggers(
  items: Record<string, number>,
  emptySlots: number,
  botId: string = getCurrentBotId(),
) {
  lastInventoryByBot.set(botId, { items, emptySlots });
  if (!useAllBotStatuses()()[botId]?.connected) return;
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId);

  for (const rule of activeRules) {
    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;

    let matched = false;
    if (rule.conditionType === "inventory_has") {
      const targetItem = rule.conditionValue.trim();
      if (targetItem && (items[targetItem] ?? 0) > 0) {
        matched = true;
      }
    } else if (rule.conditionType === "inventory_missing") {
      const targetItem = rule.conditionValue.trim();
      if (targetItem && (items[targetItem] ?? 0) === 0) {
        matched = true;
      }
    } else if (rule.conditionType === "inventory_gt") {
      const [rawItem, rawThreshold] = rule.conditionValue.split(">");
      const targetItem = (rawItem ?? "").trim();
      const threshold = Number((rawThreshold ?? "").trim());
      if (targetItem && Number.isFinite(threshold) && (items[targetItem] ?? 0) > threshold) {
        matched = true;
      }
    } else if (rule.conditionType === "inventory_lt") {
      const [rawItem, rawThreshold] = rule.conditionValue.split("<");
      const targetItem = (rawItem ?? "").trim();
      const threshold = Number((rawThreshold ?? "").trim());
      if (targetItem && Number.isFinite(threshold) && (items[targetItem] ?? 0) < threshold) {
        matched = true;
      }
    } else if (rule.conditionType === "inventory_full" && emptySlots === 0) {
      matched = true;
    }

    if (!matched) continue;

    const elapsed = now - lastFired;
    if (elapsed < 5000) {
      schedulePendingRecheck(fireKey, botId, 5000 - elapsed + 50);
      continue;
    }

    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    } finally {
      schedulePendingRecheck(fireKey, botId, 5000 - (Date.now() - now) + 50);
    }
  }
}

export async function evaluateChatTriggers(
  message: string,
  botId: string = getCurrentBotId(),
) {
  const lower = message.toLowerCase();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "chat_contains",
  );

  for (const rule of activeRules) {
    const needle = rule.conditionValue.trim().toLowerCase();
    if (!needle || !lower.includes(needle)) continue;
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}

export async function evaluateHitTriggers(
  _damage: number,
  _health: number,
  botId: string = getCurrentBotId(),
) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "on_hit",
  );

  for (const rule of activeRules) {
    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    if (now - lastFired < 1000) continue;

    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}

export function evaluateHealthTriggers(health: number, botId: string = getCurrentBotId()) {
  const prev = lastVitalsByBot.get(botId) ?? {};
  lastVitalsByBot.set(botId, { ...prev, health });
  if (!useAllBotStatuses()()[botId]?.connected) return;
  return evaluateNumericThresholdTriggers("health_lt", health, "lt", 5000, botId);
}

async function evaluateNumericThresholdTriggers(
  conditionType: TriggerConditionType,
  value: number,
  comparator: "lt" | "lte" | "gte",
  cooldownMs: number,
  botId: string,
) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === conditionType,
  );

  for (const rule of activeRules) {
    const threshold = Number(rule.conditionValue.trim());
    if (!Number.isFinite(threshold)) continue;
    const matched =
      comparator === "lt"
        ? value < threshold
        : comparator === "lte"
          ? value <= threshold
          : value >= threshold;
    if (!matched) continue;

    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    const elapsed = now - lastFired;
    if (elapsed < cooldownMs) {
      schedulePendingRecheck(fireKey, botId, cooldownMs - elapsed + 50);
      continue;
    }

    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    } finally {
      schedulePendingRecheck(fireKey, botId, cooldownMs - (Date.now() - now) + 50);
    }
  }
}

export function evaluateHungerTriggers(food: number, botId: string = getCurrentBotId()) {
  const prev = lastVitalsByBot.get(botId) ?? {};
  lastVitalsByBot.set(botId, { ...prev, food });
  if (!useAllBotStatuses()()[botId]?.connected) return;
  return evaluateNumericThresholdTriggers("hunger_lt", food, "lt", 5000, botId);
}

export function parseNearbyConditionValue(raw: string): {
  distance: number;
  intervalSecs: number;
} {
  const [rawDist, rawInt] = raw.split("@");
  const dist = Number((rawDist ?? "").trim());
  const interval = Number((rawInt ?? "").trim());
  return {
    distance: Number.isFinite(dist) && dist > 0 ? dist : 32,
    intervalSecs: Number.isFinite(interval) && interval >= 1 ? Math.floor(interval) : 5,
  };
}

export function syncNearbyMonitorConfig() {
  const activeNearby: Array<{ distance: number; intervalSecs: number }> = [];

  for (const sessionList of Object.values(sessionConfigsByBot())) {
    for (const item of sessionList) {
      if (item.category !== "triggers") continue;
      const saved = savedConfigs().find((c) => c.id === item.id && c.category === "triggers");
      for (const rule of saved?.triggers ?? []) {
        if (
          rule.enabled &&
          rule.conditionType === "player_nearby" &&
          getRuleActions(rule).length > 0
        ) {
          activeNearby.push(parseNearbyConditionValue(rule.conditionValue));
        }
      }
    }
  }

  if (activeNearby.length === 0) {
    void invoke("set_nearby_player_monitor", {
      enabled: false,
      maxDistance: 32,
      intervalSecs: 5,
    }).catch(() => {});
    return;
  }

  const maxDistance = Math.max(...activeNearby.map((r) => r.distance));
  const intervalSecs = Math.min(...activeNearby.map((r) => r.intervalSecs));
  void invoke("set_nearby_player_monitor", {
    enabled: true,
    maxDistance,
    intervalSecs,
  }).catch(() => {});
}

export async function evaluateNearbyPlayerTriggers(
  distance: number,
  botId: string = getCurrentBotId(),
) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "player_nearby",
  );

  for (const rule of activeRules) {
    const { distance: threshold, intervalSecs } = parseNearbyConditionValue(rule.conditionValue);
    if (distance > threshold) continue;

    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    if (now - lastFired < intervalSecs * 1000) continue;

    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}

export function evaluateDurabilityTriggers(
  minDurability: number,
  botId: string = getCurrentBotId(),
) {
  const prev = lastVitalsByBot.get(botId) ?? {};
  lastVitalsByBot.set(botId, { ...prev, minDurability });
  if (!useAllBotStatuses()()[botId]?.connected) return;
  return evaluateNumericThresholdTriggers("durability_lt", minDurability, "lt", 10000, botId);
}

export function evaluateXpTriggers(level: number, botId: string = getCurrentBotId()) {
  const prev = lastVitalsByBot.get(botId) ?? {};
  lastVitalsByBot.set(botId, { ...prev, xpLevel: level });
  if (!useAllBotStatuses()()[botId]?.connected) return;
  return evaluateNumericThresholdTriggers("xp_gte", level, "gte", 10000, botId);
}

export async function evaluateDeathTriggers(botId: string = getCurrentBotId()) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "on_death",
  );
  for (const rule of activeRules) {
    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    if (now - lastFired < 2000) continue;
    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}

export async function evaluateDisconnectTriggers(botId: string = getCurrentBotId()) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "disconnected",
  );
  for (const rule of activeRules) {
    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    if (now - lastFired < 3000) continue;
    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}

export async function evaluateIntervalTriggers(botId: string) {
  const now = Date.now();
  const activeRules = getEffectiveActiveTriggers(botId).filter(
    (r) => r.conditionType === "every_seconds",
  );
  for (const rule of activeRules) {
    const seconds = Number(rule.conditionValue.trim());
    if (!Number.isFinite(seconds) || seconds <= 0) continue;
    const fireKey = `${botId}::${rule.id}`;
    const lastFired = lastTriggerFire.get(fireKey) ?? 0;
    if (lastFired === 0) {
      lastTriggerFire.set(fireKey, now);
      continue;
    }
    if (now - lastFired < seconds * 1000) continue;
    lastTriggerFire.set(fireKey, now);
    try {
      await runRuleActions(rule, botId);
    } catch (err) {
      appendLog("error", `[Trigger: ${rule.name}] Failed: ${String(err)}`, botId);
    }
  }
}
