import { invoke } from "@tauri-apps/api/core";
import type { LogEntry } from "../../types/bot";
import { getCurrentBotId } from "./sessions";
import {
  logsByAccount,
  setLogsByAccount,
} from "./store";

let nextLogId = 1;

export function bumpNextLogId(maxExistingId: number) {
  nextLogId = Math.max(nextLogId, maxExistingId + 1);
}

export function useBotLogs() {
  return () => logsByAccount()[getCurrentBotId()] ?? [];
}

interface PendingLogItem {
  accountId: string;
  entry: LogEntry;
}

const pendingUiLogs: PendingLogItem[] = [];
const pendingDbLogs: Array<{
  accountId: string;
  kind: LogEntry["kind"];
  message: string;
  timestamp: string;
}> = [];
let uiFlushTimer: number | null = null;
let dbFlushTimer: number | null = null;

function flushUiLogs() {
  uiFlushTimer = null;
  if (pendingUiLogs.length === 0) return;
  const batch = pendingUiLogs.splice(0, pendingUiLogs.length);
  setLogsByAccount((prev) => {
    const next = { ...prev };
    const touched = new Set<string>();
    for (const item of batch) {
      if (!touched.has(item.accountId)) {
        next[item.accountId] = [...(next[item.accountId] ?? [])];
        touched.add(item.accountId);
      }
      next[item.accountId].push(item.entry);
    }
    for (const accId of touched) {
      if (next[accId].length > 500) {
        next[accId] = next[accId].slice(-500);
      }
    }
    return next;
  });
}

function flushDbLogs() {
  if (dbFlushTimer !== null) {
    window.clearTimeout(dbFlushTimer);
    dbFlushTimer = null;
  }
  if (pendingDbLogs.length === 0) return;
  const entries = pendingDbLogs.splice(0, pendingDbLogs.length);
  void invoke("db_append_logs_batch", { entries }).catch(() => {});
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", flushDbLogs);
}

export function appendLog(
  kind: LogEntry["kind"],
  message: string,
  accountId: string = getCurrentBotId(),
) {
  const now = new Date();
  const timestamp = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  pendingUiLogs.push({
    accountId,
    entry: { id: nextLogId++, timestamp, kind, message },
  });
  if (uiFlushTimer === null) {
    uiFlushTimer = window.setTimeout(flushUiLogs, 100);
  }

  pendingDbLogs.push({ accountId, kind, message, timestamp });
  if (dbFlushTimer === null) {
    dbFlushTimer = window.setTimeout(flushDbLogs, 1500);
  }
}

export function clearLogs(accountId?: string) {
  const target = accountId ?? getCurrentBotId();
  for (let i = pendingUiLogs.length - 1; i >= 0; i--) {
    if (pendingUiLogs[i].accountId === target) pendingUiLogs.splice(i, 1);
  }
  for (let i = pendingDbLogs.length - 1; i >= 0; i--) {
    if (pendingDbLogs[i].accountId === target) pendingDbLogs.splice(i, 1);
  }
  setLogsByAccount((prev) => ({ ...prev, [target]: [] }));
  void invoke("db_clear_logs", { accountId: target }).catch(() => {});
}
