export interface SequenceStep {
  id: string;
  command: string;
  delayMs: number;
  enabled: boolean;
}

export type TriggerConditionType =
  | "inventory_has"
  | "inventory_missing"
  | "inventory_gt"
  | "inventory_lt"
  | "health_lt"
  | "hunger_lt"
  | "on_hit"
  | "on_death"
  | "player_nearby"
  | "durability_lt"
  | "xp_gte"
  | "every_seconds"
  | "chat_contains"
  | "inventory_full"
  | "disconnected";

export interface TriggerActionStep {
  command: string;
  delayMs: number;
}

export interface TriggerRule {
  id: string;
  name: string;
  conditionType: TriggerConditionType;
  conditionValue: string;
  actionCommand: string;
  actions?: TriggerActionStep[];
  enabled: boolean;
}

export type ConfigCategory = "sequence" | "triggers" | "manual";

export interface SavedConfig {
  id: string;
  category: ConfigCategory;
  name: string;
  updatedAt: string;
  steps?: SequenceStep[];
  triggers?: TriggerRule[];
  commands?: string[];
}

export interface ActivatedSessionConfig {
  id: string;
  category: ConfigCategory;
  name: string;
  summary: string;
  activatedAt: string;
  active: boolean;
  armed?: boolean;
}

export interface SavedSessionPreset {
  id: string;
  name: string;
  updatedAt: string;
  items: ActivatedSessionConfig[];
}

export type StepKind = "TRADE" | "ACTION" | "CMD";
