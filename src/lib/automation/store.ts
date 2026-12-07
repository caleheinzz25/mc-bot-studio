import { invoke } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";
import {
  appendLog,
  getCurrentBotId,
} from "../bot";
import type {
  ActivatedSessionConfig,
  ConfigCategory,
  SavedConfig,
  SavedSessionPreset,
  SequenceStep,
  StepKind,
  TriggerActionStep,
  TriggerRule,
} from "../../types/automation";

interface SavedConfigRecord {
  id: string;
  category: string;
  name: string;
  updatedAt: string;
  payloadJson: string;
}

export const [sequenceSteps, setSequenceSteps] = createSignal<SequenceStep[]>([]);
export const [triggers, setTriggers] = createSignal<TriggerRule[]>([]);
export const [manualMacros, setManualMacros] = createSignal<string[]>([]);
export const [savedConfigs, setSavedConfigs] = createSignal<SavedConfig[]>([]);
export const [savedSessionPresets, setSavedSessionPresets] = createSignal<SavedSessionPreset[]>([]);
export const [sessionConfigsByBot, setSessionConfigsByBot] = createSignal<
  Record<string, ActivatedSessionConfig[]>
>({});

export const [sequenceRunningByBot, setSequenceRunningByBot] = createSignal<
  Record<string, boolean>
>({});
export const [activeStepByBot, setActiveStepByBot] = createSignal<Record<string, string | null>>(
  {},
);

export const abortControllers = new Map<string, AbortController>();
export const pendingOnceByBot = new Map<string, string[]>();
export const activeTriggerActionsByBot = new Map<string, number>();

export function useSequenceRunning() {
  return () => Boolean(sequenceRunningByBot()[getCurrentBotId()]);
}

export function isBotSequenceRunning(botId: string): boolean {
  return Boolean(sequenceRunningByBot()[botId]);
}

export function useActiveStepId() {
  return () => activeStepByBot()[getCurrentBotId()] ?? null;
}

export function setBotRunning(botId: string, running: boolean) {
  setSequenceRunningByBot((prev) => ({ ...prev, [botId]: running }));
}

export function setBotActiveStep(botId: string, stepId: string | null) {
  setActiveStepByBot((prev) => ({ ...prev, [botId]: stepId }));
}

export function getSessionConfigsFor(botId: string): ActivatedSessionConfig[] {
  return sessionConfigsByBot()[botId] ?? [];
}

export function updateSessionConfigsFor(
  botId: string,
  updater: (prev: ActivatedSessionConfig[]) => ActivatedSessionConfig[],
) {
  setSessionConfigsByBot((prev) => ({
    ...prev,
    [botId]: updater(prev[botId] ?? []),
  }));
}

export function useSessionConfigs() {
  return () => getSessionConfigsFor(getCurrentBotId());
}

export function getTargetBotIds(): string[] {
  return [getCurrentBotId()];
}

export function isBotBusy(botId: string): boolean {
  return Boolean(sequenceRunningByBot()[botId]) || (activeTriggerActionsByBot.get(botId) ?? 0) > 0;
}

export function persistSequence(steps: SequenceStep[]) {
  setSequenceSteps(steps);
  void invoke("db_replace_sequence_steps", { steps }).catch((err) =>
    console.error("Failed to save sequence steps:", err),
  );
}

export function parseTriggerActions(rawActionCommand: string): TriggerActionStep[] {
  const trimmed = rawActionCommand.trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && typeof item.command === "string")
          .map((item) => ({
            command: String(item.command),
            delayMs: Number(item.delayMs) || 0,
          }));
      }
    } catch {
      // fall through to single command
    }
  }
  return trimmed ? [{ command: trimmed, delayMs: 500 }] : [];
}

function serializeTriggerActions(rule: TriggerRule): string {
  if (rule.actions && rule.actions.length > 0) {
    return JSON.stringify(rule.actions);
  }
  return rule.actionCommand;
}

export function persistTriggers(rules: TriggerRule[]) {
  setTriggers(rules);
  const dbRules = rules.map((r) => ({
    ...r,
    actionCommand: serializeTriggerActions(r),
  }));
  void invoke("db_replace_triggers", { rules: dbRules }).catch((err) =>
    console.error("Failed to save triggers:", err),
  );
}

export function persistManualMacros(commands: string[]) {
  setManualMacros(commands);
  void invoke("db_replace_manual_macros", { commands }).catch((err) =>
    console.error("Failed to save manual macros:", err),
  );
}

export async function hydrateAutomationStore() {
  try {
    const [steps, rules, macros, rawConfigs, rawPresets] = await Promise.all([
      invoke<SequenceStep[]>("db_get_sequence_steps"),
      invoke<TriggerRule[]>("db_get_triggers"),
      invoke<string[]>("db_get_manual_macros"),
      invoke<SavedConfigRecord[]>("db_list_saved_configs", { category: null }),
      invoke<Array<{ id: string; name: string; updatedAt: string; payloadJson: string }>>(
        "db_list_session_presets",
      ).catch(() => []),
    ]);

    setSequenceSteps(steps);
    setTriggers(
      rules.map((r) => ({
        ...r,
        actions: parseTriggerActions(r.actionCommand),
      })),
    );
    setManualMacros(macros);
    setSavedConfigs(
      rawConfigs.map((rec) => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(rec.payloadJson);
        } catch {
          parsed = {};
        }
        return {
          id: rec.id,
          category: rec.category as ConfigCategory,
          name: rec.name,
          updatedAt: rec.updatedAt,
          steps: Array.isArray(parsed.steps) ? (parsed.steps as SequenceStep[]) : undefined,
          triggers: Array.isArray(parsed.triggers) ? (parsed.triggers as TriggerRule[]) : undefined,
          commands: Array.isArray(parsed.commands) ? (parsed.commands as string[]) : undefined,
        };
      }),
    );
    setSavedSessionPresets(
      rawPresets.map((rec) => {
        let parsed: ActivatedSessionConfig[] = [];
        try {
          const data = JSON.parse(rec.payloadJson);
          if (Array.isArray(data.items)) parsed = data.items as ActivatedSessionConfig[];
        } catch {
          parsed = [];
        }
        return {
          id: rec.id,
          name: rec.name,
          updatedAt: rec.updatedAt,
          items: parsed,
        };
      }),
    );
  } catch (err) {
    console.error("Failed to hydrate automation store from SQLite:", err);
  }
}

export function useSequenceSteps() {
  return sequenceSteps;
}

export function addSequenceStep(command: string, delayMs: number) {
  const step: SequenceStep = {
    id: `seq-${Date.now()}`,
    command,
    delayMs: Math.max(0, delayMs),
    enabled: true,
  };
  persistSequence([...sequenceSteps(), step]);
}

export function toggleSequenceStep(id: string) {
  persistSequence(
    sequenceSteps().map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
  );
}

export function removeSequenceStep(id: string) {
  persistSequence(sequenceSteps().filter((s) => s.id !== id));
}

export function moveSequenceStep(index: number, direction: -1 | 1) {
  const list = [...sequenceSteps()];
  const target = index + direction;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  persistSequence(list);
}

export function useTriggers() {
  return triggers;
}

export function addTrigger(rule: Omit<TriggerRule, "id" | "enabled">) {
  const created: TriggerRule = {
    ...rule,
    id: `trg-${Date.now()}`,
    enabled: true,
  };
  persistTriggers([...triggers(), created]);
}

export function toggleTrigger(id: string) {
  persistTriggers(triggers().map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)));
}

export function removeTrigger(id: string) {
  persistTriggers(triggers().filter((t) => t.id !== id));
}

export function useManualMacros() {
  return manualMacros;
}

export function addManualMacro(cmd: string) {
  const trimmed = cmd.trim();
  if (!trimmed || manualMacros().includes(trimmed)) return;
  persistManualMacros([...manualMacros(), trimmed]);
}

export function removeManualMacro(cmd: string) {
  persistManualMacros(manualMacros().filter((m) => m !== cmd));
}

export function moveManualMacro(index: number, direction: -1 | 1) {
  const list = [...manualMacros()];
  const target = index + direction;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  persistManualMacros(list);
}

export function useSavedConfigs(category?: ConfigCategory) {
  return () => {
    const all = savedConfigs();
    return category ? all.filter((c) => c.category === category) : all;
  };
}

export function saveConfigForCategory(category: ConfigCategory, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  const now = new Date().toLocaleString();
  const existing = savedConfigs().find(
    (c) => c.category === category && c.name.toLowerCase() === trimmed.toLowerCase(),
  );

  const entry: SavedConfig = {
    id: existing?.id ?? `cfg-${Date.now()}`,
    category,
    name: trimmed,
    updatedAt: now,
    steps: category === "sequence" ? sequenceSteps() : undefined,
    triggers: category === "triggers" ? triggers() : undefined,
    commands: category === "manual" ? manualMacros() : undefined,
  };

  if (existing) {
    setSavedConfigs(savedConfigs().map((c) => (c.id === existing.id ? entry : c)));
  } else {
    setSavedConfigs([entry, ...savedConfigs()]);
  }

  const payloadJson = JSON.stringify({
    steps: entry.steps,
    triggers: entry.triggers,
    commands: entry.commands,
  });

  void invoke("db_save_config", {
    config: {
      id: entry.id,
      category: entry.category,
      name: entry.name,
      updatedAt: entry.updatedAt,
      payloadJson,
    },
  }).catch((err) => console.error("Failed to save config to SQLite:", err));

  appendLog("system", `Saved ${category} config "${trimmed}".`);
}

export function loadSavedConfig(id: string) {
  const found = savedConfigs().find((c) => c.id === id);
  if (!found) return;
  if (found.category === "sequence" && found.steps) {
    persistSequence(found.steps);
  } else if (found.category === "triggers" && found.triggers) {
    persistTriggers(found.triggers);
  } else if (found.category === "manual" && found.commands) {
    persistManualMacros(found.commands);
  }
  appendLog("system", `Loaded ${found.category} config "${found.name}".`);
}

export function deleteSavedConfig(id: string) {
  setSavedConfigs(savedConfigs().filter((c) => c.id !== id));
  void invoke("db_delete_config", { id }).catch((err) =>
    console.error("Failed to delete config from SQLite:", err),
  );
}

export function useSavedSessionPresets() {
  return savedSessionPresets;
}

export function saveActiveSessionPreset(name: string) {
  const trimmed = name.trim();
  const currentItems = getSessionConfigsFor(getCurrentBotId());
  if (!trimmed || currentItems.length === 0) return;
  const now = new Date().toLocaleString();
  const existing = savedSessionPresets().find(
    (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
  );
  const entry: SavedSessionPreset = {
    id: existing?.id ?? `sess-${Date.now()}`,
    name: trimmed,
    updatedAt: now,
    items: currentItems.map((item) => ({ ...item })),
  };
  if (existing) {
    setSavedSessionPresets(savedSessionPresets().map((p) => (p.id === existing.id ? entry : p)));
  } else {
    setSavedSessionPresets([entry, ...savedSessionPresets()]);
  }
  void invoke("db_save_session_preset", {
    preset: {
      id: entry.id,
      name: entry.name,
      updatedAt: entry.updatedAt,
      payloadJson: JSON.stringify({ items: entry.items }),
    },
  }).catch((err) => console.error("Failed to save session preset to SQLite:", err));
  appendLog("system", `Saved active session preset "${trimmed}".`);
}

export function loadActiveSessionPreset(id: string) {
  const found = savedSessionPresets().find((p) => p.id === id);
  if (!found) return;
  const targets = getTargetBotIds();
  const now = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  for (const botId of targets) {
    updateSessionConfigsFor(botId, () =>
      found.items.map((item) => ({
        ...item,
        activatedAt: now,
      })),
    );
  }
  appendLog("system", `Loaded active session preset "${found.name}" (${found.items.length} configs).`);
}

export function deleteSavedSessionPreset(id: string) {
  setSavedSessionPresets(savedSessionPresets().filter((p) => p.id !== id));
  void invoke("db_delete_session_preset", { id }).catch((err) =>
    console.error("Failed to delete session preset from SQLite:", err),
  );
}

export function exportActiveSessionToJson(presetId?: string): string {
  const preset = presetId ? savedSessionPresets().find((p) => p.id === presetId) : undefined;
  const items = preset ? preset.items : getSessionConfigsFor(getCurrentBotId());
  const referencedIds = new Set(items.map((i) => i.id));
  const configs = savedConfigs().filter((c) => referencedIds.has(c.id));
  return JSON.stringify(
    {
      kind: "azalea-active-session",
      name: preset?.name ?? "Active Session",
      exportedAt: new Date().toISOString(),
      items,
      configs,
    },
    null,
    2,
  );
}

export function importActiveSessionFromJson(raw: string): number {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (Array.isArray(parsed.configs)) {
    importConfigsFromJson(JSON.stringify(parsed.configs));
  }
  const rawItems = Array.isArray(parsed.items)
    ? (parsed.items as ActivatedSessionConfig[])
    : [];
  if (rawItems.length === 0) {
    throw new Error("No active session items found in JSON.");
  }
  const now = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const normalized: ActivatedSessionConfig[] = rawItems.map((item) => ({
    ...item,
    activatedAt: now,
  }));
  const targets = getTargetBotIds();
  for (const botId of targets) {
    updateSessionConfigsFor(botId, () => normalized.map((item) => ({ ...item })));
  }
  if (typeof parsed.name === "string" && parsed.name.trim()) {
    saveActiveSessionPreset(parsed.name.trim());
  }
  return normalized.length;
}

export function exportConfigsToJson(category?: ConfigCategory, singleId?: string): string {
  const list = singleId
    ? savedConfigs().filter((c) => c.id === singleId)
    : category
      ? savedConfigs().filter((c) => c.category === category)
      : savedConfigs();

  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      configs: list,
    },
    null,
    2,
  );
}

export function importConfigsFromJson(
  rawJson: string,
  fallbackCategory?: ConfigCategory,
): number {
  const parsed: unknown = JSON.parse(rawJson);
  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { configs?: unknown[] }).configs)
      ? (parsed as { configs: unknown[] }).configs
      : parsed && typeof parsed === "object"
        ? [parsed]
        : [];

  let importedCount = 0;
  const current = [...savedConfigs()];
  const now = new Date().toLocaleString();

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawCat = typeof obj.category === "string" ? obj.category : fallbackCategory;
    if (rawCat !== "sequence" && rawCat !== "triggers" && rawCat !== "manual") {
      continue;
    }

    const name =
      typeof obj.name === "string" && obj.name.trim()
        ? obj.name.trim()
        : `imported-${rawCat}-${Date.now()}`;

    const steps = Array.isArray(obj.steps) ? (obj.steps as SequenceStep[]) : undefined;
    const triggersList = Array.isArray(obj.triggers)
      ? (obj.triggers as TriggerRule[]).map((r) => ({
          ...r,
          actions: r.actions && r.actions.length > 0 ? r.actions : parseTriggerActions(r.actionCommand),
        }))
      : undefined;
    const commands = Array.isArray(obj.commands)
      ? (obj.commands as unknown[]).map((c) => String(c))
      : undefined;

    const existingIdx = current.findIndex(
      (c) => c.category === rawCat && c.name.toLowerCase() === name.toLowerCase(),
    );
    const id =
      existingIdx >= 0
        ? current[existingIdx].id
        : typeof obj.id === "string" && obj.id.trim()
          ? obj.id
          : `cfg-${Date.now()}-${importedCount}`;

    const entry: SavedConfig = {
      id,
      category: rawCat,
      name,
      updatedAt: now,
      steps: rawCat === "sequence" ? (steps ?? []) : undefined,
      triggers: rawCat === "triggers" ? (triggersList ?? []) : undefined,
      commands: rawCat === "manual" ? (commands ?? []) : undefined,
    };

    if (existingIdx >= 0) {
      current[existingIdx] = entry;
    } else {
      current.unshift(entry);
    }

    const payloadJson = JSON.stringify({
      steps: entry.steps,
      triggers: entry.triggers,
      commands: entry.commands,
    });
    void invoke("db_save_config", {
      config: {
        id: entry.id,
        category: entry.category,
        name: entry.name,
        updatedAt: entry.updatedAt,
        payloadJson,
      },
    }).catch((err) => console.error("Failed to save imported config to SQLite:", err));

    importedCount++;
  }

  if (importedCount > 0) {
    setSavedConfigs(current);
    appendLog("system", `Imported ${importedCount} config(s) from JSON.`);
  }
  return importedCount;
}

export function classifyStepKind(command: string): StepKind {
  const trimmed = command.trim().toLowerCase();
  if (
    trimmed.startsWith("#trade") ||
    trimmed.startsWith("/trade") ||
    trimmed.startsWith("/ah") ||
    trimmed.startsWith("#shop")
  ) {
    return "TRADE";
  }
  if (
    trimmed.startsWith("#goto") ||
    trimmed.startsWith("#stop") ||
    trimmed.startsWith("#interact") ||
    trimmed.startsWith("#mine") ||
    trimmed.startsWith("#drop") ||
    trimmed.startsWith("#use") ||
    trimmed.startsWith("#look") ||
    trimmed.startsWith("#wait") ||
    trimmed.startsWith("#jump") ||
    trimmed.startsWith("#sneak") ||
    trimmed.startsWith("#slot") ||
    trimmed.startsWith("#equip") ||
    trimmed.startsWith("#eat") ||
    trimmed.startsWith("#chest_") ||
    trimmed.startsWith("#disconnect") ||
    trimmed.startsWith("#reconnect") ||
    trimmed.startsWith("#activate_config")
  ) {
    return "ACTION";
  }
  return "CMD";
}

export function getRuleActions(rule: TriggerRule): TriggerActionStep[] {
  if (rule.actions && rule.actions.length > 0) {
    return rule.actions;
  }
  return parseTriggerActions(rule.actionCommand);
}
