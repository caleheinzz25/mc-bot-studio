import { createFileRoute } from "@tanstack/solid-router";
import { For, Match, Show, Switch, createSignal } from "solid-js";
import {
  useManualMacros,
  useSequenceRunning,
  useSequenceSteps,
  useTriggers,
  type ConfigCategory,
} from "../lib/automation";
import { OnceView } from "../components/configuration/OnceView";
import { SequenceView } from "../components/configuration/SequenceView";
import { TriggersView } from "../components/configuration/TriggersView";

export const Route = createFileRoute("/configuration")({
  component: ConfigurationPage,
});

const CONFIG_TABS: Array<{ id: ConfigCategory; label: string }> = [
  { id: "sequence", label: "Sequence (Loop)" },
  { id: "triggers", label: "Triggers (Event)" },
  { id: "manual", label: "Once (1-Shot)" },
];

function ConfigurationPage() {
  const [activeTab, setActiveTab] = createSignal<ConfigCategory>("sequence");
  const sequenceSteps = useSequenceSteps();
  const sequenceRunning = useSequenceRunning();
  const triggers = useTriggers();
  const onceMacros = useManualMacros();

  return (
    <>
      <div class="page-tabs" role="tablist" aria-label="Configuration sections">
        <For each={CONFIG_TABS}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab() === tab.id}
              class={activeTab() === tab.id ? "page-tab active" : "page-tab"}
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              <Show when={tab.id === "sequence"}>
                <Show
                  when={sequenceRunning()}
                  fallback={<span class="panel-badge">{sequenceSteps().length}</span>}
                >
                  <span class="nav-badge running">RUN</span>
                </Show>
              </Show>
              <Show when={tab.id === "triggers"}>
                <span class="panel-badge">
                  {triggers().filter((t) => t.enabled).length}
                </span>
              </Show>
              <Show when={tab.id === "manual"}>
                <span class="panel-badge">{onceMacros().length}</span>
              </Show>
            </button>
          )}
        </For>
      </div>

      <Switch>
        <Match when={activeTab() === "sequence"}>
          <SequenceView />
        </Match>
        <Match when={activeTab() === "triggers"}>
          <TriggersView />
        </Match>
        <Match when={activeTab() === "manual"}>
          <OnceView />
        </Match>
      </Switch>
    </>
  );
}
