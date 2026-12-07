import { appendLog, getConnectedBotIds, getCurrentBotId, sendChat, useAllBotStatuses } from "../bot";
import type { ActivatedSessionConfig, SequenceStep } from "../../types/automation";
import {
  abortControllers,
  getSessionConfigsFor,
  getTargetBotIds,
  isBotBusy,
  loadSavedConfig,
  pendingOnceByBot,
  savedConfigs,
  sequenceRunningByBot,
  sequenceSteps,
  setBotActiveStep,
  setBotRunning,
  updateSessionConfigsFor,
} from "./store";
import {
  executeManualConfigNow,
  flushPendingOnce,
  releaseBotFromSyncBarriers,
} from "./syncBarrier";
import { recheckInventoryTriggers } from "./triggers";

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function executeStepsWithSignal(
  botId: string,
  stepsToRun: SequenceStep[],
  signal: AbortSignal,
  label?: string,
) {
  const enabledSteps = stepsToRun.filter((s) => s.enabled && s.command.trim());
  for (const step of enabledSteps) {
    if (signal.aborted) break;
    setBotActiveStep(botId, step.id);
    await sendChat(step.command, botId);
    appendLog(
      "system",
      label ? `[Sequence: ${label}] Executed: ${step.command}` : `[Sequence] Executed: ${step.command}`,
      botId,
    );
    await flushPendingOnce(botId, signal);
    if (signal.aborted) break;
    if (step.delayMs > 0) {
      await sleep(step.delayMs, signal);
      await flushPendingOnce(botId, signal);
    }
  }
}

export function stopSequence(reason = "Sequence stopped.", botId?: string) {
  const targets = botId ? [botId] : getTargetBotIds();
  for (const id of targets) {
    if (!sequenceRunningByBot()[id]) continue;
    abortControllers.get(id)?.abort();
    abortControllers.delete(id);
    setBotRunning(id, false);
    setBotActiveStep(id, null);
    releaseBotFromSyncBarriers(id);
    appendLog("system", reason, id);
  }
}

async function startSequenceForBot(botId: string) {
  if (sequenceRunningByBot()[botId]) return;
  const enabledSteps = sequenceSteps().filter((s) => s.enabled && s.command.trim());
  if (enabledSteps.length === 0) {
    appendLog("error", "No enabled steps in Sequence.", botId);
    return;
  }

  const controller = new AbortController();
  abortControllers.set(botId, controller);
  const { signal } = controller;
  setBotRunning(botId, true);
  appendLog("system", `Sequence started (${enabledSteps.length} steps).`, botId);

  try {
    while (!signal.aborted) {
      await executeStepsWithSignal(botId, enabledSteps, signal);
      if (signal.aborted) break;
      const totalDelay = enabledSteps.reduce((acc, s) => acc + Math.max(0, s.delayMs), 0);
      if (totalDelay === 0) {
        await sleep(250, signal);
      }
    }
  } catch (err) {
    if (!signal.aborted) {
      appendLog("error", `Sequence error: ${String(err)}`, botId);
    }
  } finally {
    setBotRunning(botId, false);
    setBotActiveStep(botId, null);
    abortControllers.delete(botId);
    releaseBotFromSyncBarriers(botId);
    await flushPendingOnce(botId);
  }
}

export async function startSequence() {
  const targets = getTargetBotIds();
  await Promise.all(targets.map((id) => startSequenceForBot(id)));
}

export function deactivateSessionConfig(id: string) {
  for (const botId of getTargetBotIds()) {
    const target = getSessionConfigsFor(botId).find((c) => c.id === id);
    if (target?.category === "sequence" && sequenceRunningByBot()[botId]) {
      stopSequence(`Stopped "${target.name}" from active session.`, botId);
    }
    updateSessionConfigsFor(botId, (prev) => prev.filter((c) => c.id !== id));
  }
}

export function clearSessionConfigs() {
  for (const botId of getTargetBotIds()) {
    if (sequenceRunningByBot()[botId]) {
      stopSequence("Cleared active session configs.", botId);
    }
    updateSessionConfigsFor(botId, () => []);
  }
}

export async function runSavedConfig(id: string) {
  const found = savedConfigs().find((c) => c.id === id);
  if (!found) return;
  loadSavedConfig(id);

  const summary =
    found.category === "sequence"
      ? `${found.steps?.length ?? 0} steps`
      : found.category === "triggers"
        ? `${(found.triggers ?? []).filter((t) => t.enabled).length} active rules`
        : `${found.commands?.length ?? 0} commands`;

  const timestamp = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  for (const botId of getTargetBotIds()) {
    if (found.category === "manual") {
      const armedEntry: ActivatedSessionConfig = {
        id: found.id,
        category: "manual",
        name: found.name,
        summary,
        activatedAt: timestamp,
        active: true,
        armed: true,
      };
      updateSessionConfigsFor(botId, (prev) => [
        ...prev.filter((c) => c.id !== found.id),
        armedEntry,
      ]);
      appendLog("system", `Armed Once config "${found.name}". Press Trigger Now to execute.`, botId);
    } else {
      const entry: ActivatedSessionConfig = {
        id: found.id,
        category: found.category,
        name: found.name,
        summary,
        activatedAt: timestamp,
        active: true,
      };
      updateSessionConfigsFor(botId, (prev) => [
        ...prev.filter((c) => c.id !== found.id),
        entry,
      ]);

      if (found.category === "sequence") {
        appendLog("system", `Activated sequence config "${found.name}" (${summary}).`, botId);
        if (useAllBotStatuses()()[botId]?.connected && !sequenceRunningByBot()[botId]) {
          void runAllSessionSequencesForBot(botId);
        }
      } else if (found.category === "triggers") {
        const activeCount = (found.triggers ?? []).filter((t) => t.enabled).length;
        appendLog(
          "system",
          `Activated triggers config "${found.name}" (${activeCount} active rules).`,
          botId,
        );
        recheckInventoryTriggers(botId);
      }
    }
  }
}

export async function runSessionSequence(id: string) {
  const found = savedConfigs().find((c) => c.id === id && c.category === "sequence");
  if (!found) return;
  loadSavedConfig(id);
  await startSequence();
}

async function runAllSessionSequencesForBot(botId: string) {
  if (sequenceRunningByBot()[botId]) return;
  const activeSeqs = getSessionConfigsFor(botId).filter((c) => c.category === "sequence");
  if (activeSeqs.length === 0) {
    appendLog("error", "No active sequence configs in session.", botId);
    return;
  }

  const controller = new AbortController();
  abortControllers.set(botId, controller);
  const { signal } = controller;
  setBotRunning(botId, true);
  appendLog("system", `Running ${activeSeqs.length} sequence config(s) sequentially...`, botId);

  try {
    while (!signal.aborted) {
      const activeList = getSessionConfigsFor(botId).filter((c) => c.category === "sequence");
      if (activeList.length === 0) break;
      let ranAny = false;
      let totalPassDelay = 0;

      for (let i = 0; i < activeList.length; i++) {
        if (signal.aborted) break;
        const item = activeList[i];
        const saved = savedConfigs().find((c) => c.id === item.id && c.category === "sequence");
        const steps = saved?.steps ?? [];
        const enabledSteps = steps.filter((s) => s.enabled && s.command.trim());
        if (enabledSteps.length === 0) continue;
        ranAny = true;
        totalPassDelay += enabledSteps.reduce((acc, s) => acc + Math.max(0, s.delayMs), 0);
        await executeStepsWithSignal(botId, steps, signal, item.name);
      }

      if (!ranAny || signal.aborted) break;
      if (totalPassDelay === 0) {
        await sleep(250, signal);
      }
    }
  } catch (err) {
    if (!signal.aborted) {
      appendLog("error", `Sequence queue error: ${String(err)}`, botId);
    }
  } finally {
    setBotRunning(botId, false);
    setBotActiveStep(botId, null);
    abortControllers.delete(botId);
    releaseBotFromSyncBarriers(botId);
    await flushPendingOnce(botId);
  }
}

export async function runAllSessionSequences(targetBotId?: string) {
  if (targetBotId) {
    await runAllSessionSequencesForBot(targetBotId);
    return;
  }
  const targets = getTargetBotIds();
  await Promise.all(targets.map((botId) => runAllSessionSequencesForBot(botId)));
}

export async function triggerArmedManualConfig(id: string) {
  const found = savedConfigs().find((c) => c.id === id && c.category === "manual");
  if (!found) return;

  const botId = getCurrentBotId();
  if (isBotBusy(botId)) {
    const q = pendingOnceByBot.get(botId) ?? [];
    if (!q.includes(id)) q.push(id);
    pendingOnceByBot.set(botId, q);
    appendLog(
      "system",
      `[Once] Queued "${found.name}" — will run right after current step finishes, then resume.`,
      botId,
    );
    return;
  }

  await executeManualConfigNow(id, botId);
}

export function applySessionConfigsToAllBots(sourceBotId: string = getCurrentBotId()): number {
  const sourceConfigs = getSessionConfigsFor(sourceBotId);
  const targets = getConnectedBotIds().filter((id) => id !== sourceBotId);
  for (const botId of targets) {
    if (sequenceRunningByBot()[botId]) {
      stopSequence("Replacing active session configs.", botId);
    }
    updateSessionConfigsFor(botId, () => sourceConfigs.map((c) => ({ ...c })));
    const hasSeq = sourceConfigs.some((c) => c.category === "sequence");
    if (hasSeq) {
      void runAllSessionSequencesForBot(botId);
    }
    recheckInventoryTriggers(botId);
    appendLog(
      "system",
      `Applied ${sourceConfigs.length} session config(s) from ${sourceBotId}.`,
      botId,
    );
  }
  return targets.length;
}
