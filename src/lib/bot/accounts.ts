import { invoke } from "@tauri-apps/api/core";
import type { BotAccount, SavedServer } from "../../types/bot";
import { appendLog } from "./logs";
import {
  accounts,
  hideLoadingModal,
  setAccounts,
  setMsProfiles,
  setServers,
  setSyncSelectedAccountIds,
  showLoadingModal,
} from "./store";

export async function refreshMicrosoftAuthStates(list = accounts()) {
  const msKeys = list.filter((a) => a.authType === "microsoft").map((a) => a.username);
  if (msKeys.length === 0) {
    setMsProfiles({});
    return;
  }
  try {
    const status = await invoke<Record<string, string>>("get_microsoft_auth_status", {
      cacheKeys: msKeys,
    });
    setMsProfiles(status);
  } catch (err) {
    console.error("Failed to check Microsoft auth cache:", err);
  }
}

export async function loginMicrosoftAccount(cacheKey: string): Promise<string> {
  showLoadingModal("Microsoft Login", "Contacting Microsoft authentication servers...");
  try {
    const mcName = await invoke<string>("microsoft_login", { cacheKey });
    setMsProfiles((prev) => ({ ...prev, [cacheKey]: mcName }));
    return mcName;
  } finally {
    hideLoadingModal();
  }
}

export async function addAccount(
  username: string,
  authType: "offline" | "microsoft",
  label: string,
) {
  const created = await invoke<BotAccount>("db_add_account", {
    username,
    authType,
    label,
  });
  setAccounts((prev) => [created, ...prev]);
  setSyncSelectedAccountIds((prev) => [...prev, created.id]);
  appendLog("system", `Registered ${authType} account "${created.username}".`);
  return created;
}

export async function setActiveAccount(id: string) {
  await invoke("db_set_active_account", { id });
  setAccounts((prev) => prev.map((a) => ({ ...a, isActive: a.id === id })));
}

export async function deleteAccount(id: string) {
  await invoke("db_delete_account", { id });
  setAccounts((prev) => prev.filter((a) => a.id !== id));
}

export async function updateAccountServer(id: string, serverAddress: string) {
  const trimmed = serverAddress.trim();
  await invoke("db_update_account_server", { id, serverAddress: trimmed });
  setAccounts((prev) =>
    prev.map((a) => (a.id === id ? { ...a, serverAddress: trimmed } : a)),
  );
}

export async function addServer(name: string, address: string, notes = ""): Promise<SavedServer> {
  const created = await invoke<SavedServer>("db_add_server", {
    name,
    address,
    notes,
  });
  setServers((prev) => [created, ...prev]);
  return created;
}

export async function deleteServer(id: string) {
  await invoke("db_delete_server", { id });
  setServers((prev) => prev.filter((s) => s.id !== id));
}
