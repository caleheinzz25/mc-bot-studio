export interface BotStatus {
  accountId?: string;
  connected: boolean;
  connecting: boolean;
  username: string | null;
  address: string | null;
}

export interface LogEntry {
  id: number;
  timestamp: string;
  kind: "chat" | "system" | "error";
  message: string;
}

export interface ConnectionDefaults {
  address: string;
  username: string;
  autoReconnect: boolean;
}

export interface BotAccount {
  id: string;
  username: string;
  authType: "offline" | "microsoft";
  label: string;
  serverAddress?: string;
  isActive: boolean;
  createdAt: string;
}

export interface SavedServer {
  id: string;
  name: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface MsAuthPrompt {
  account: string;
  userCode: string;
  verificationUri: string;
}

export interface LoadingModalState {
  title: string;
  message: string;
}

export interface MinecraftItemRecord {
  id: number;
  registryId: string;
  displayName: string;
  maxStackSize: number;
}

export interface VillagerTradeRecord {
  id: number;
  profession: string;
  level: number;
  slot: number;
  inputItem: string;
  inputCount: number;
  outputItem: string;
  outputCount: number;
  label: string;
}
