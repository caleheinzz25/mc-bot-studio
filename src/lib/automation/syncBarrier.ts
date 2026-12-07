import { appendLog, sendChat } from "../bot";
import {
  pendingOnceByBot,
  savedConfigs,
  updateSessionConfigsFor,
} from "./store";

export interface SyncBarrier {
  manualId: string;
  busyParticipants: Set<string>;
  arrivedSafePoint: Set<string>;
  allParticipants: Set<string>;
  finishedOnce: Set<string>;
  readyToExecute: Promise<void>;
  resolveExecute: () => void;
  readyToResume: Promise<void>;
  resolveResume: () => void;
}

export const activeSyncBarriers = new Map<string, SyncBarrier>();

export function createSyncBarrier(
  manualId: string,
  busyParticipants: string[],
  allParticipants: string[],
): SyncBarrier {
  let resolveExecute!: () => void;
  let resolveResume!: () => void;
  const readyToExecute = new Promise<void>((res) => {
    resolveExecute = res;
  });
  const readyToResume = new Promise<void>((res) => {
    resolveResume = res;
  });

  const barrier: SyncBarrier = {
    manualId,
    busyParticipants: new Set(busyParticipants),
    arrivedSafePoint: new Set(),
    allParticipants: new Set(allParticipants),
    finishedOnce: new Set(),
    readyToExecute,
    resolveExecute,
    readyToResume,
    resolveResume,
  };

  if (barrier.busyParticipants.size === 0) {
    resolveExecute();
  }
  if (barrier.allParticipants.size === 0) {
    resolveResume();
  }

  return barrier;
}

export function releaseBotFromSyncBarriers(botId: string) {
  for (const barrier of activeSyncBarriers.values()) {
    barrier.busyParticipants.delete(botId);
    barrier.arrivedSafePoint.delete(botId);
    barrier.allParticipants.delete(botId);
    barrier.finishedOnce.delete(botId);
    if (barrier.arrivedSafePoint.size >= barrier.busyParticipants.size) {
      barrier.resolveExecute();
    }
    if (barrier.finishedOnce.size >= barrier.allParticipants.size) {
      barrier.resolveResume();
    }
  }
}

export async function executeManualConfigNow(id: string, botId: string) {
  const found = savedConfigs().find((c) => c.id === id && c.category === "manual");
  if (!found) {
    updateSessionConfigsFor(botId, (prev) => prev.filter((c) => c.id !== id));
    return;
  }

  updateSessionConfigsFor(botId, (prev) => prev.filter((c) => c.id !== id));

  for (const cmd of found.commands ?? []) {
    if (!cmd.trim()) continue;
    try {
      await sendChat(cmd, botId);
      appendLog("system", `[Manual 1-Shot] Executed: ${cmd}`, botId);
    } catch (err) {
      appendLog("error", `[Manual 1-Shot] Failed (${cmd}): ${String(err)}`, botId);
    }
  }
  appendLog("system", `Manual config "${found.name}" triggered and cleared.`, botId);
}

export async function runBarrierOnceForBot(
  barrier: SyncBarrier,
  botId: string,
  isBusyParticipant: boolean,
) {
  if (isBusyParticipant) {
    barrier.arrivedSafePoint.add(botId);
    if (barrier.arrivedSafePoint.size >= barrier.busyParticipants.size) {
      barrier.resolveExecute();
    }
  }

  await barrier.readyToExecute;
  await executeManualConfigNow(barrier.manualId, botId);

  barrier.finishedOnce.add(botId);
  if (barrier.finishedOnce.size >= barrier.allParticipants.size) {
    barrier.resolveResume();
  }
  await barrier.readyToResume;
}

export async function flushPendingOnce(botId: string, signal?: AbortSignal) {
  const queue = pendingOnceByBot.get(botId);
  if (!queue || queue.length === 0) return;

  while (queue.length > 0) {
    if (signal?.aborted) break;
    const nextId = queue.shift()!;
    const syncBarrier = activeSyncBarriers.get(`${botId}::${nextId}`);
    if (syncBarrier) {
      activeSyncBarriers.delete(`${botId}::${nextId}`);
      appendLog("system", `[Once Sync] Safe point reached. Waiting for other bots...`, botId);
      await runBarrierOnceForBot(syncBarrier, botId, true);
      continue;
    }

    const found = savedConfigs().find((c) => c.id === nextId && c.category === "manual");
    if (found) {
      appendLog("system", `[Once] Running "${found.name}" before next step...`, botId);
    }
    await executeManualConfigNow(nextId, botId);
  }
}
