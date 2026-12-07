import { For, Show, createSignal } from "solid-js";
import {
  classifyStepKind,
  runSavedConfig,
  stopSequence,
  useSavedConfigs,
  useSequenceRunning,
  useSessionConfigs,
  type ConfigCategory,
  type SavedConfig,
} from "../../lib/automation";
import { showToast } from "../../lib/toast";

const PLUG_PLAY_TABS: Array<{ id: ConfigCategory; label: string }> = [
  { id: "sequence", label: "Sequence" },
  { id: "triggers", label: "Triggers" },
  { id: "manual", label: "Once" },
];

function configCountLabel(cfg: SavedConfig): string {
  if (cfg.category === "sequence") return `${cfg.steps?.length ?? 0} steps`;
  if (cfg.category === "triggers") return `${cfg.triggers?.length ?? 0} rules`;
  return `${cfg.commands?.length ?? 0} commands`;
}

export function PlugPlayConfigsPanel() {
  const allConfigs = useSavedConfigs();
  const sessionConfigs = useSessionConfigs();
  const sequenceRunning = useSequenceRunning();
  const [plugPlayTab, setPlugPlayTab] = createSignal<ConfigCategory>("sequence");

  const configsForTab = () => allConfigs().filter((cfg) => cfg.category === plugPlayTab());

  return (
    <>
      <div class="page-tabs" role="tablist" aria-label="Overview config tabs">
        <For each={PLUG_PLAY_TABS}>
          {(tab) => {
            const count = () => allConfigs().filter((c) => c.category === tab.id).length;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={plugPlayTab() === tab.id}
                class={plugPlayTab() === tab.id ? "page-tab active" : "page-tab"}
                onClick={() => setPlugPlayTab(tab.id)}
              >
                <span>{tab.label}</span>
                <span class="panel-badge">{count()}</span>
              </button>
            );
          }}
        </For>
      </div>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">
              {PLUG_PLAY_TABS.find((t) => t.id === plugPlayTab())?.label}
            </h2>
            <span class="panel-badge">
              {plugPlayTab() === "manual" ? "1-shot interrupt" : "stackable"}
            </span>
          </div>
        </div>

        <div class="panel-body">
          <Show when={sequenceRunning() && plugPlayTab() === "sequence"}>
            <div class="override-banner">
              <span>A sequence is currently running.</span>
              <button
                type="button"
                class="btn-danger"
                onClick={() => stopSequence("Sequence stopped from Overview.")}
              >
                Stop
              </button>
            </div>
          </Show>

          <div class="item-list">
            <Show
              when={configsForTab().length > 0}
              fallback={
                <div class="console-empty">
                  // No saved {plugPlayTab()} configs yet. Save one in the {plugPlayTab()} menu first.
                </div>
              }
            >
              <For each={configsForTab()}>
                {(cfg) => {
                  const isArmedManual = () =>
                    cfg.category === "manual" &&
                    sessionConfigs().some((s) => s.id === cfg.id && s.category === "manual" && s.armed);
                  const chips = () =>
                    cfg.category === "sequence"
                      ? (cfg.steps ?? []).map((s) => ({
                          kind: classifyStepKind(s.command),
                          text: s.command,
                        }))
                      : cfg.category === "manual"
                        ? (cfg.commands ?? []).map((c) => ({
                            kind: classifyStepKind(c),
                            text: c,
                          }))
                        : (cfg.triggers ?? []).map((t) => ({
                            kind: classifyStepKind(t.actionCommand),
                            text: t.actionCommand,
                          }));
                  return (
                    <div class="item-row" style={{ "align-items": "flex-start" }}>
                      <div style={{ flex: "1", "min-width": "0" }}>
                        <div class="item-main">
                          <strong class="item-code">{cfg.name}</strong>
                          <span class="panel-badge">{configCountLabel(cfg)}</span>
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
                          class="btn-primary"
                          disabled={isArmedManual()}
                          onClick={() => {
                            void runSavedConfig(cfg.id);
                            showToast(
                              cfg.category === "manual"
                                ? `Armed Once "${cfg.name}"`
                                : `Activated "${cfg.name}"`,
                            );
                          }}
                        >
                          {cfg.category === "manual"
                            ? isArmedManual()
                              ? "Armed"
                              : "Arm (Once)"
                            : "Activate"}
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
    </>
  );
}
