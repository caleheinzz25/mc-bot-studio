import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { queryOptions, useMutation } from "@tanstack/solid-query";
import type {
  BotAccount,
  BotStatus,
  ConnectionDefaults,
  LogEntry,
  MsAuthPrompt,
  SavedServer,
} from "../../types/bot";
import {
  clearLastInventorySnapshot,
  evaluateChatTriggers,
  evaluateDeathTriggers,
  evaluateDisconnectTriggers,
  evaluateDurabilityTriggers,
  evaluateHealthTriggers,
  evaluateHitTriggers,
  evaluateHungerTriggers,
  evaluateIntervalTriggers,
  evaluateInventoryTriggers,
  evaluateNearbyPlayerTriggers,
  evaluateXpTriggers,
  recheckInventoryTriggers,
  runAllSessionSequences,
  runSavedConfig,
  sequenceRunningByBot,
  sessionConfigsByBot,
  stopSequence,
  useSavedConfigs,
} from "../automation";
import { registerAutomationCommandHandler } from "./sessions";
import { queryClient } from "../queryClient";
import { refreshMicrosoftAuthStates } from "./accounts";
import { appendLog, bumpNextLogId } from "./logs";
import {
  connectBot,
  disconnectBot,
  getConnectedBotIds,
  getCurrentBotId,
  sendChat,
} from "./sessions";
import {
  hideLoadingModal,
  setAccounts,
  setBotStatuses,
  setDefaultSettings,
  setLogsByAccount,
  setMsAuthPrompt,
  setServers,
  setSyncSelectedAccountIds,
  showLoadingModal,
} from "./store";

export async function getBotStatus(accountId: string = getCurrentBotId()): Promise<BotStatus> {
  const status = await invoke<BotStatus>("get_bot_status", { accountId });
  setBotStatuses((prev) => ({ ...prev, [accountId]: status }));
  return status;
}

export const botStatusQueryOptions = () =>
  queryOptions({
    queryKey: ["bot", "status", getCurrentBotId()] as const,
    queryFn: () => getBotStatus(getCurrentBotId()),
    refetchOnWindowFocus: false,
  });

export function useConnectBotMutation() {
  return useMutation(() => ({
    mutationFn: ({
      accountId,
      username,
      address,
      authType,
      autoReconnect,
    }: {
      accountId?: string;
      username: string;
      address: string;
      authType?: "offline" | "microsoft";
      autoReconnect?: boolean;
    }) => connectBot(username, address, authType, autoReconnect, accountId ?? getCurrentBotId()),
    onMutate: (vars) => {
      showLoadingModal(
        "Connecting Bot",
        vars.authType === "microsoft"
          ? `Authenticating ${vars.username} and connecting to ${vars.address}...`
          : `Connecting ${vars.username} to ${vars.address}...`,
      );
    },
    onSuccess: (_data, vars) => {
      const targetId = vars.accountId ?? getCurrentBotId();
      appendLog("system", `Connecting as ${vars.username} to ${vars.address}...`, targetId);
    },
    onError: (err, vars) => {
      const targetId = vars.accountId ?? getCurrentBotId();
      appendLog("error", `Failed to connect: ${String(err)}`, targetId);
    },
    onSettled: () => {
      hideLoadingModal();
      void queryClient.invalidateQueries({ queryKey: ["bot", "status"] });
    },
  }));
}

export function useDisconnectBotMutation() {
  return useMutation(() => ({
    mutationFn: (accountId?: string) => disconnectBot(accountId ?? getCurrentBotId()),
    onSuccess: (_data, accountId) => {
      appendLog("system", "Disconnected from server.", accountId ?? getCurrentBotId());
    },
    onError: (err, accountId) => {
      appendLog("error", `Failed to disconnect: ${String(err)}`, accountId ?? getCurrentBotId());
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["bot", "status"] });
    },
  }));
}

export function useSendChatMutation() {
  return useMutation(() => ({
    mutationFn: async (message: string) => {
      await sendChat(message, getCurrentBotId());
    },
    onError: (err) => {
      appendLog("error", `Failed to send chat: ${String(err)}`, getCurrentBotId());
    },
  }));
}

export async function hydrateBotStore() {
  try {
    const [settings, dbLogs, dbAccounts, dbServers, allStatuses] = await Promise.all([
      invoke<ConnectionDefaults>("db_get_settings"),
      invoke<
        Array<{
          id: number;
          accountId: string;
          kind: string;
          message: string;
          timestamp: string;
        }>
      >("db_get_logs", { limit: 400 }),
      invoke<BotAccount[]>("db_list_accounts"),
      invoke<SavedServer[]>("db_list_servers").catch(() => [] as SavedServer[]),
      invoke<Record<string, BotStatus>>("get_all_bot_statuses").catch(
        () => ({}) as Record<string, BotStatus>,
      ),
    ]);
    setDefaultSettings(settings);
    setAccounts(dbAccounts);
    setSyncSelectedAccountIds(dbAccounts.map((a) => a.id));
    setServers(dbServers);
    setBotStatuses(allStatuses);
    void refreshMicrosoftAuthStates(dbAccounts);
    if (dbLogs.length > 0) {
      bumpNextLogId(Math.max(...dbLogs.map((l) => l.id)));
      const grouped: Record<string, LogEntry[]> = {};
      for (const l of dbLogs) {
        const acc = l.accountId || "default";
        (grouped[acc] ??= []).push({
          id: l.id,
          timestamp: l.timestamp,
          kind: (l.kind === "chat" || l.kind === "error" ? l.kind : "system") as LogEntry["kind"],
          message: l.message,
        });
      }
      setLogsByAccount(grouped);
    }
  } catch (err) {
    console.error("Failed to hydrate bot store from SQLite:", err);
  }
}

export async function subscribeBotEvents(): Promise<UnlistenFn> {
  registerAutomationCommandHandler(async (cmd, accountId) => {
    const lower = cmd.toLowerCase();
    if (lower === "#stop_sequence") {
      stopSequence(accountId);
      appendLog("system", "Stopped running sequence.", accountId);
      return true;
    }
    if (lower.startsWith("#activate_config ")) {
      const targetName = cmd.slice("#activate_config ".length).trim().toLowerCase();
      const cfg = useSavedConfigs()().find((c) => c.name.toLowerCase() === targetName);
      if (cfg) {
        await runSavedConfig(cfg.id);
      } else {
        appendLog("error", `Saved config "${targetName}" not found.`, accountId);
      }
      return true;
    }
    return false;
  });

  const unlistenStatus = await listen<BotStatus>("bot-status", (event) => {
    const accId = event.payload.accountId ?? "default";
    setBotStatuses((prev) => ({ ...prev, [accId]: event.payload }));
    queryClient.setQueryData(["bot", "status", accId], event.payload);
    if (event.payload.connected) {
      appendLog(
        "system",
        `Connected as ${event.payload.username ?? "bot"} to ${event.payload.address ?? "server"}.`,
        accId,
      );
      recheckInventoryTriggers(accId);
      const hasSeq = (sessionConfigsByBot()[accId] ?? []).some((c) => c.category === "sequence");
      if (hasSeq && !sequenceRunningByBot()[accId]) {
        void runAllSessionSequences(accId);
      }
    } else if (!event.payload.connecting) {
      clearLastInventorySnapshot(accId);
      if (sequenceRunningByBot()[accId]) {
        stopSequence("Bot disconnected.", accId);
      }
    }
  });

  const unlistenChat = await listen<{ accountId: string; message: string } | string>(
    "bot-chat",
    (event) => {
      const accId =
        typeof event.payload === "string"
          ? getCurrentBotId()
          : (event.payload.accountId ?? "default");
      const msg = typeof event.payload === "string" ? event.payload : event.payload.message;
      appendLog("chat", msg, accId);
      void evaluateChatTriggers(msg, accId);
    },
  );

  const unlistenInventory = await listen<{
    accountId?: string;
    items: Record<string, number>;
    emptySlots: number;
  }>("bot-inventory", (event) => {
    const accId = event.payload.accountId ?? getCurrentBotId();
    void evaluateInventoryTriggers(event.payload.items, event.payload.emptySlots, accId);
  });

  const unlistenDisconnect = await listen<{ accountId: string; reason: string } | string>(
    "bot-disconnect",
    (event) => {
      const accId =
        typeof event.payload === "string"
          ? getCurrentBotId()
          : (event.payload.accountId ?? "default");
      const reason = typeof event.payload === "string" ? event.payload : event.payload.reason;
      appendLog("system", `Disconnected: ${reason}`, accId);
      void evaluateDisconnectTriggers(accId);
    },
  );

  const unlistenMsCode = await listen<MsAuthPrompt>("ms-auth-code", (event) => {
    hideLoadingModal();
    setMsAuthPrompt(event.payload);
    appendLog(
      "system",
      `Microsoft login required for ${event.payload.account}: code ${event.payload.userCode}`,
    );
  });

  const unlistenMsDone = await listen("ms-auth-done", () => {
    setMsAuthPrompt(null);
  });

  const unlistenHit = await listen<{ accountId?: string; damage: number; health: number }>(
    "bot-hit",
    (event) => {
      const accId = event.payload.accountId ?? getCurrentBotId();
      void evaluateHitTriggers(event.payload.damage, event.payload.health, accId);
    },
  );

  const unlistenHealth = await listen<{ accountId?: string; health: number }>(
    "bot-health",
    (event) => {
      const accId = event.payload.accountId ?? getCurrentBotId();
      void evaluateHealthTriggers(event.payload.health, accId);
    },
  );

  const unlistenHunger = await listen<{ accountId?: string; food: number }>(
    "bot-hunger",
    (event) => {
      const accId = event.payload.accountId ?? getCurrentBotId();
      void evaluateHungerTriggers(event.payload.food, accId);
    },
  );

  const unlistenNearby = await listen<{ accountId?: string; distance: number }>(
    "bot-nearby-player",
    (event) => {
      const accId = event.payload.accountId ?? getCurrentBotId();
      void evaluateNearbyPlayerTriggers(event.payload.distance, accId);
    },
  );

  const unlistenDeath = await listen<{ accountId?: string }>("bot-death", (event) => {
    const accId = event.payload.accountId ?? getCurrentBotId();
    void evaluateDeathTriggers(accId);
  });

  const unlistenDurability = await listen<{ accountId?: string; minDurability: number }>(
    "bot-durability",
    (event) => {
      const accId = event.payload.accountId ?? getCurrentBotId();
      void evaluateDurabilityTriggers(event.payload.minDurability, accId);
    },
  );

  const unlistenXp = await listen<{ accountId?: string; level: number }>("bot-xp", (event) => {
    const accId = event.payload.accountId ?? getCurrentBotId();
    void evaluateXpTriggers(event.payload.level, accId);
  });

  const intervalId = window.setInterval(() => {
    for (const botId of getConnectedBotIds()) {
      void evaluateIntervalTriggers(botId);
    }
  }, 1000);

  return () => {
    window.clearInterval(intervalId);
    unlistenStatus();
    unlistenChat();
    unlistenInventory();
    unlistenDisconnect();
    unlistenMsCode();
    unlistenMsDone();
    unlistenHit();
    unlistenHealth();
    unlistenHunger();
    unlistenNearby();
    unlistenDeath();
    unlistenDurability();
    unlistenXp();
  };
}
