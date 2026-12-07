import { invoke } from "@tauri-apps/api/core";
import type { BotStatus } from "../../types/bot";
import {
  accounts,
  botStatuses,
  defaultSettings,
  focusedSessionId,
  setFocusedSessionId,
} from "./store";

export function makeBotSessionKey(accountId: string, address: string): string {
  return `${accountId}::${address.trim().toLowerCase()}`;
}

export function getSessionsForAccount(accountId: string): BotStatus[] {
  return Object.entries(botStatuses())
    .filter(
      ([key, st]) =>
        (key === accountId || key.startsWith(`${accountId}::`)) &&
        (st.connected || st.connecting),
    )
    .map(([, st]) => st);
}

export function setFocusedBotSession(sessionId: string | null) {
  setFocusedSessionId(sessionId);
}

export function getCurrentBotId(): string {
  const focused = focusedSessionId();
  const activeAccId = accounts().find((a) => a.isActive)?.id ?? accounts()[0]?.id ?? "default";
  if (focused) {
    const st = botStatuses()[focused];
    if (
      st &&
      (st.connected ||
        st.connecting ||
        focused === activeAccId ||
        focused.startsWith(`${activeAccId}::`))
    ) {
      return focused;
    }
  }
  const activeSession = getSessionsForAccount(activeAccId)[0];
  if (activeSession?.accountId) {
    return activeSession.accountId;
  }
  return activeAccId;
}

export function getConnectedBotIds(): string[] {
  return Object.entries(botStatuses())
    .filter(([, s]) => s.connected)
    .map(([id]) => id);
}

export async function connectBot(
  username: string,
  address: string,
  authType: "offline" | "microsoft" = "offline",
  autoReconnect = false,
  accountId: string = getCurrentBotId(),
): Promise<void> {
  return invoke<void>("connect_bot", {
    accountId,
    username,
    address,
    authType,
    autoReconnect,
  });
}

export async function disconnectBot(accountId: string = getCurrentBotId()): Promise<void> {
  return invoke<void>("disconnect_bot", { accountId });
}

type AutomationCommandHandler = (cmd: string, accountId: string) => Promise<boolean>;
let automationCommandHandler: AutomationCommandHandler | null = null;

export function registerAutomationCommandHandler(handler: AutomationCommandHandler) {
  automationCommandHandler = handler;
}

export async function sendChat(
  message: string,
  accountId: string = getCurrentBotId(),
): Promise<void> {
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();

  if (lower.startsWith("#wait")) {
    const arg = trimmed.slice(5).trim().toLowerCase();
    const ms = arg.endsWith("ms")
      ? Number(arg.slice(0, -2))
      : arg.endsWith("s")
        ? Number(arg.slice(0, -1)) * 1000
        : Number(arg);
    if (Number.isFinite(ms) && ms > 0) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
    return;
  }

  if (lower === "#disconnect") {
    await disconnectBot(accountId);
    return;
  }

  if (lower === "#reconnect") {
    const status = botStatuses()[accountId];
    const [baseAccId, serverAddr] = accountId.split("::");
    const acc = accounts().find((a) => a.id === baseAccId);
    const username = status?.username ?? acc?.username;
    const address =
      status?.address ?? serverAddr ?? acc?.serverAddress ?? defaultSettings().address;
    await disconnectBot(accountId).catch(() => {});
    if (username && address) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await connectBot(
        username,
        address,
        acc?.authType ?? "offline",
        defaultSettings().autoReconnect,
        accountId,
      );
    }
    return;
  }

  if (automationCommandHandler && (await automationCommandHandler(trimmed, accountId))) {
    return;
  }

  return invoke<void>("send_chat", { accountId, message });
}
