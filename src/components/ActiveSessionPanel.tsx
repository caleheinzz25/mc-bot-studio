import { For, Show, createMemo, createSignal } from "solid-js";
import {
  applySessionConfigsToAllBots,
  clearSessionConfigs,
  deactivateSessionConfig,
  deleteSavedSessionPreset,
  exportActiveSessionToJson,
  importActiveSessionFromJson,
  loadActiveSessionPreset,
  runAllSessionSequences,
  runSessionSequence,
  saveActiveSessionPreset,
  stopSequence,
  triggerArmedManualConfig,
  useSavedSessionPresets,
  useSequenceRunning,
  useSessionConfigs,
} from "../lib/automation";
import { getConnectedBotIds, getCurrentBotId, setFocusedBotSession, useActiveAccount, useAllBotStatuses } from "../lib/bot";
import { showToast } from "../lib/toast";

interface SessionConfigsPanelProps {
  connected: boolean;
}

export function ActiveSessionPanel(props: SessionConfigsPanelProps) {
  const sessionConfigs = useSessionConfigs();
  const savedPresets = useSavedSessionPresets();
  const sequenceRunning = useSequenceRunning();
  const activeAccount = useActiveAccount();
  const allStatuses = useAllBotStatuses();
  const [presetName, setPresetName] = createSignal("");
  let importInputRef: HTMLInputElement | undefined;

  const downloadJson = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = importActiveSessionFromJson(text);
      showToast(`Imported active session (${count} config(s))`);
    } catch (err) {
      showToast(`Import failed: ${String(err)}`, "error");
    } finally {
      input.value = "";
    }
  };
  const sequenceCount = createMemo(
    () => sessionConfigs().filter((c) => c.category === "sequence").length,
  );
  const focusedLabel = createMemo(() => {
    const curId = getCurrentBotId();
    const st = allStatuses()[curId];
    if (st?.address) {
      return `Bot: ${st.username ?? activeAccount()?.username ?? "bot"} @ ${st.address}`;
    }
    return `Bot: ${activeAccount()?.username ?? "default"}`;
  });

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Active Session Configs</h2>
          <span class="panel-badge">{sessionConfigs().length} activated</span>
          <span class="panel-badge">{focusedLabel()}</span>
        </div>

        <div class="console-controls">
          <Show when={getConnectedBotIds().length > 1 && sessionConfigs().length > 0}>
            <button
              type="button"
              class="btn-secondary"
              onClick={() => {
                const count = applySessionConfigsToAllBots();
                showToast(`Applied active session to ${count} other online bot(s)`);
              }}
            >
              Apply to All Online ({getConnectedBotIds().length})
            </button>
          </Show>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              void handleImportFile(e);
            }}
          />
          <button
            type="button"
            class="btn-ghost"
            onClick={() => importInputRef?.click()}
          >
            Import JSON
          </button>
          <Show when={sessionConfigs().length > 0}>
            <button
              type="button"
              class="btn-ghost"
              onClick={() => {
                downloadJson("active-session.json", exportActiveSessionToJson());
                showToast("Exported active session JSON");
              }}
            >
              Export JSON
            </button>
            <Show when={sequenceCount() > 0}>
              <Show
                when={sequenceRunning()}
                fallback={
                  <button
                    type="button"
                    class="btn-primary"
                    disabled={!props.connected}
                    onClick={() => {
                      void runAllSessionSequences();
                      showToast(`Running ${sequenceCount()} sequence(s) in order`);
                    }}
                  >
                    Run All Sequences ({sequenceCount()})
                  </button>
                }
              >
                <button
                  type="button"
                  class="btn-danger"
                  onClick={() => {
                    stopSequence("Sequence queue stopped by user.");
                    showToast("Stopped sequence queue", "info");
                  }}
                >
                  Stop
                </button>
              </Show>
            </Show>
            <button
              type="button"
              class="btn-ghost"
              onClick={() => {
                clearSessionConfigs();
                showToast("Cleared active session configs", "info");
              }}
            >
              Clear Session
            </button>
          </Show>
        </div>
      </div>

      <div class="panel-body">
        <Show when={getConnectedBotIds().length > 1}>
          <div style={{ display: "flex", "flex-wrap": "wrap", gap: "8px", "align-items": "center" }}>
            <span class="stat-label" style={{ "margin-right": "4px" }}>Target Bot:</span>
            <For each={getConnectedBotIds()}>
              {(sid) => {
                const st = () => allStatuses()[sid];
                const label = () => `${st()?.username ?? sid} @ ${st()?.address ?? "server"}`;
                return (
                  <button
                    type="button"
                    class={getCurrentBotId() === sid ? "btn-primary" : "btn-secondary"}
                    onClick={() => {
                      setFocusedBotSession(sid);
                      showToast(`Switched Active Session to ${label()}`, "info");
                    }}
                  >
                    {label()}
                  </button>
                );
              }}
            </For>
          </div>
        </Show>

        <div class="item-list">
          <Show
            when={sessionConfigs().length > 0}
            fallback={
              <div class="console-empty">
                // No configs activated in this session yet. Click Activate or Arm above.
              </div>
            }
          >
            <For each={sessionConfigs()}>
              {(item) => (
                <div class="item-row active-step">
                  <div class="item-main">
                    <span
                      class={`order-chip ${
                        item.category === "sequence"
                          ? "ACTION"
                          : item.category === "triggers"
                            ? "TRADE"
                            : "CMD"
                      }`}
                    >
                      {item.category === "manual" ? "ONCE" : item.category.toUpperCase()}
                    </span>
                    <strong class="item-code">{item.name}</strong>
                    <span class="panel-badge">{item.summary}</span>
                    <span class={`status-pill ${item.armed ? "connecting" : "online"}`}>
                      {item.armed ? "armed (once)" : "active"}
                    </span>
                    <span class="log-time">{item.activatedAt}</span>
                  </div>

                  <div class="item-actions">
                    <Show when={item.category === "sequence"}>
                      <button
                        type="button"
                        class="btn-primary"
                        disabled={!props.connected || sequenceRunning()}
                        onClick={() => {
                          void runSessionSequence(item.id);
                          showToast(`Running sequence "${item.name}"`);
                        }}
                      >
                        Run
                      </button>
                    </Show>
                    <Show when={item.category === "manual" && item.armed}>
                      <button
                        type="button"
                        class="btn-primary"
                        disabled={!props.connected}
                        onClick={() => {
                          void triggerArmedManualConfig(item.id);
                          showToast(`Triggered "${item.name}" & cleared`);
                        }}
                      >
                        Trigger Now
                      </button>
                    </Show>
                    <button
                      type="button"
                      class="btn-danger"
                      onClick={() => {
                        deactivateSessionConfig(item.id);
                        showToast(`Deactivated "${item.name}"`, "info");
                      }}
                    >
                      {item.armed ? "Cancel" : "Deactivate"}
                    </button>
                  </div>
                </div>
              )}
            </For>
          </Show>
        </div>

        <form
          class="form-grid"
          style={{ "margin-top": "14px", "grid-template-columns": "minmax(0, 1fr) auto" }}
          onSubmit={(e) => {
            e.preventDefault();
            const name = presetName().trim();
            if (!name || sessionConfigs().length === 0) return;
            saveActiveSessionPreset(name);
            setPresetName("");
            showToast(`Saved session preset "${name}"`);
          }}
        >
          <div class="field">
            <label for="session-preset-name">Save Active Session As</label>
            <input
              id="session-preset-name"
              type="text"
              value={presetName()}
              onInput={(e) => setPresetName(e.currentTarget.value)}
              placeholder="AFK & Auto-Sell Bundle"
            />
          </div>
          <button
            type="submit"
            class="btn-primary"
            disabled={!presetName().trim() || sessionConfigs().length === 0}
          >
            Save Session
          </button>
        </form>

        <Show when={savedPresets().length > 0}>
          <div class="item-list" style={{ "margin-top": "12px" }}>
            <For each={savedPresets()}>
              {(preset) => (
                <div class="item-row">
                  <div class="item-main">
                    <span class="order-chip ACTION">SESSION</span>
                    <strong class="item-code">{preset.name}</strong>
                    <span class="panel-badge">{preset.items.length} config(s)</span>
                    <span class="log-time">{preset.updatedAt}</span>
                  </div>
                  <div class="item-actions">
                    <button
                      type="button"
                      class="btn-primary"
                      onClick={() => {
                        loadActiveSessionPreset(preset.id);
                        showToast(`Loaded session "${preset.name}"`);
                      }}
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      class="btn-ghost"
                      onClick={() => {
                        downloadJson(
                          `${preset.name.toLowerCase().replace(/[^a-z0-9-_]+/g, "-")}.session.json`,
                          exportActiveSessionToJson(preset.id),
                        );
                        showToast(`Exported "${preset.name}"`);
                      }}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      class="btn-danger"
                      onClick={() => {
                        deleteSavedSessionPreset(preset.id);
                        showToast(`Deleted session "${preset.name}"`, "info");
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
    </section>
  );
}
