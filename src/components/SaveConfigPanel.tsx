import { For, Show, createSignal } from "solid-js";
import {
  classifyStepKind,
  deleteSavedConfig,
  exportConfigsToJson,
  importConfigsFromJson,
  loadSavedConfig,
  saveConfigForCategory,
  useSavedConfigs,
  type ConfigCategory,
  type SavedConfig,
} from "../lib/automation";
import { showToast } from "../lib/toast";

interface SaveConfigPanelProps {
  category: ConfigCategory;
  title: string;
  disabled?: boolean;
  onLoaded?: () => void;
}

function summarizeConfig(cfg: SavedConfig): string {
  if (cfg.category === "sequence") return `${cfg.steps?.length ?? 0} steps`;
  if (cfg.category === "triggers") return `${cfg.triggers?.length ?? 0} rules`;
  return `${cfg.commands?.length ?? 0} commands`;
}

function getConfigSequenceChips(cfg: SavedConfig): Array<{ kind: string; text: string }> {
  if (cfg.category === "sequence" && cfg.steps) {
    return cfg.steps.map((s) => ({
      kind: classifyStepKind(s.command),
      text: s.command,
    }));
  }
  if (cfg.category === "manual" && cfg.commands) {
    return cfg.commands.map((c) => ({
      kind: classifyStepKind(c),
      text: c,
    }));
  }
  if (cfg.category === "triggers" && cfg.triggers) {
    return cfg.triggers.map((t) => ({
      kind: classifyStepKind(t.actionCommand),
      text: `${t.name}: ${t.actionCommand}`,
    }));
  }
  return [];
}

export function SaveConfigPanel(props: SaveConfigPanelProps) {
  const configs = useSavedConfigs(props.category);
  const [name, setName] = createSignal("");
  let fileInputRef: HTMLInputElement | undefined;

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
      const count = importConfigsFromJson(text, props.category);
      if (count > 0) {
        showToast(`Imported ${count} config(s) from "${file.name}"`);
      } else {
        showToast("No valid configs found in JSON file", "error");
      }
    } catch (err) {
      showToast(`Invalid JSON file: ${String(err)}`, "error");
    } finally {
      input.value = "";
    }
  };

  const handleSave = (e: SubmitEvent) => {
    e.preventDefault();
    const trimmed = name().trim();
    if (!trimmed) return;
    saveConfigForCategory(props.category, trimmed);
    showToast(`Saved config "${trimmed}"`);
    setName("");
  };

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">{props.title}</h2>
          <span class="panel-badge">{configs().length} profiles</span>
        </div>

        <div class="console-controls">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={handleImportFile}
          />
          <button
            type="button"
            class="btn-ghost"
            onClick={() => fileInputRef?.click()}
          >
            Import JSON
          </button>
          <Show when={configs().length > 0}>
            <button
              type="button"
              class="btn-ghost"
              onClick={() => {
                const catName = props.category === "manual" ? "once" : props.category;
                downloadJson(`${catName}-configs.json`, exportConfigsToJson(props.category));
                showToast(`Exported ${configs().length} ${catName} config(s)`);
              }}
            >
              Export All JSON
            </button>
          </Show>
        </div>
      </div>

      <div class="panel-body">
        <form
          class="form-grid-seq"
          style={{ "grid-template-columns": "1fr auto" }}
          onSubmit={handleSave}
        >
          <div class="field">
            <label for={`cfg-${props.category}`}>Config Profile Name</label>
            <input
              id={`cfg-${props.category}`}
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
              placeholder={`${props.category === "manual" ? "once" : props.category}-profile`}
            />
          </div>

          <button type="submit" class="btn-primary" disabled={!name().trim()}>
            Save Config
          </button>
        </form>

        <div class="item-list">
          <Show
            when={configs().length > 0}
            fallback={
              <div class="console-empty">
                // No saved {props.category === "manual" ? "once" : props.category} configs yet. Save one above for plug &amp; play in Overview.
              </div>
            }
          >
            <For each={configs()}>
              {(cfg) => {
                const chips = () => getConfigSequenceChips(cfg);
                return (
                  <div class="item-row" style={{ "align-items": "flex-start" }}>
                    <div style={{ flex: "1", "min-width": "0" }}>
                      <div class="item-main">
                        <strong class="item-code">{cfg.name}</strong>
                        <span class="panel-badge">{summarizeConfig(cfg)}</span>
                        <span class="log-time">{cfg.updatedAt}</span>
                      </div>
                      <Show when={chips().length > 0}>
                        <div class="order-list">
                          <For each={chips()}>
                            {(chip, idx) => (
                              <div class="order-list-item">
                                <span class="order-list-num">#{idx() + 1}</span>
                                <span class={`order-chip ${chip.kind}`}>{chip.kind}</span>
                                <span class="order-list-cmd">{chip.text}</span>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="item-actions">
                      <button
                        type="button"
                        class="btn-ghost"
                        disabled={props.disabled}
                        onClick={() => {
                          loadSavedConfig(cfg.id);
                          showToast(`Loaded config "${cfg.name}"`);
                          props.onLoaded?.();
                        }}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        class="btn-ghost"
                        onClick={() => {
                          const safe = cfg.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
                          downloadJson(`${safe}.json`, exportConfigsToJson(props.category, cfg.id));
                          showToast(`Exported "${cfg.name}.json"`);
                        }}
                      >
                        Export JSON
                      </button>
                      <button
                        type="button"
                        class="btn-danger"
                        onClick={() => {
                          deleteSavedConfig(cfg.id);
                          showToast(`Deleted config "${cfg.name}"`, "info");
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              }}
            </For>
          </Show>
        </div>
      </div>
    </section>
  );
}
