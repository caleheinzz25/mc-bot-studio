import { invoke } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";
import type {
  BotAccount,
  BotStatus,
  ConnectionDefaults,
  LoadingModalState,
  LogEntry,
  MsAuthPrompt,
  SavedServer,
} from "../../types/bot";

export type AutomationSyncMode = "independent" | "sync";

export const DEFAULT_SETTINGS: ConnectionDefaults = {
  address: "localhost:25565",
  username: "AzaleaBot",
  autoReconnect: false,
};

export const [defaultSettings, setDefaultSettings] =
  createSignal<ConnectionDefaults>(DEFAULT_SETTINGS);
export const [accounts, setAccounts] = createSignal<BotAccount[]>([]);
export const [servers, setServers] = createSignal<SavedServer[]>([]);
export const [msProfiles, setMsProfiles] = createSignal<Record<string, string>>({});
export const [msAuthPrompt, setMsAuthPrompt] = createSignal<MsAuthPrompt | null>(null);
export const [loadingModal, setLoadingModal] = createSignal<LoadingModalState | null>(null);
export const [logsByAccount, setLogsByAccount] = createSignal<Record<string, LogEntry[]>>({});
export const [botStatuses, setBotStatuses] = createSignal<Record<string, BotStatus>>({});
export const [focusedSessionId, setFocusedSessionId] = createSignal<string | null>(null);
export const [syncMode, setSyncMode] = createSignal<AutomationSyncMode>("independent");
export const [syncConsoleServer, setSyncConsoleServer] = createSignal<string>("all");
export const [syncSelectedAccountIds, setSyncSelectedAccountIds] = createSignal<string[]>([]);

export function useSyncMode() {
  return syncMode;
}

export function useSyncConsoleServer() {
  return syncConsoleServer;
}

export function useSyncSelectedAccountIds() {
  return syncSelectedAccountIds;
}

export function isAccountSyncEnabled(accountId: string): boolean {
  const baseId = accountId.split("::")[0];
  return syncSelectedAccountIds().includes(baseId);
}

export function toggleSyncAccount(accountId: string) {
  setSyncSelectedAccountIds((prev) =>
    prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId],
  );
}

export function setAllSyncAccounts(enabled: boolean) {
  setSyncSelectedAccountIds(enabled ? accounts().map((a) => a.id) : []);
}

export function areAllSyncAccountsEnabled(): boolean {
  const list = accounts();
  if (list.length === 0) return false;
  const selected = syncSelectedAccountIds();
  return list.every((a) => selected.includes(a.id));
}

export function useMsProfiles() {
  return msProfiles;
}

export function useMsAuthPrompt() {
  return msAuthPrompt;
}

export function dismissMsAuthPrompt() {
  setMsAuthPrompt(null);
}

export function useLoadingModal() {
  return loadingModal;
}

export function showLoadingModal(title: string, message: string) {
  setLoadingModal({ title, message });
}

export function hideLoadingModal() {
  setLoadingModal(null);
}

export function useAccounts() {
  return accounts;
}

export function useActiveAccount() {
  return () => accounts().find((a) => a.isActive) ?? accounts()[0];
}

export function useServers() {
  return servers;
}

export function useAllBotStatuses() {
  return botStatuses;
}

export function useDefaultSettings() {
  return defaultSettings;
}

export function loadDefaultSettings(): ConnectionDefaults {
  return defaultSettings();
}

export async function saveDefaultSettings(settings: ConnectionDefaults) {
  setDefaultSettings(settings);
  try {
    await invoke("db_save_settings", {
      address: settings.address,
      username: settings.username,
      autoReconnect: settings.autoReconnect,
    });
  } catch (err) {
    console.error("Failed to save settings to SQLite:", err);
  }
}
