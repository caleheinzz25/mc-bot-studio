import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import {
  addSequenceStep,
  classifyStepKind,
  moveSequenceStep,
  removeSequenceStep,
  startSequence,
  stopSequence,
  toggleSequenceStep,
  useActiveStepId,
  useSequenceRunning,
  useSequenceSteps,
} from "../../lib/automation";
import { botStatusQueryOptions } from "../../lib/bot";
import { ActionBuilderPanel } from "../ActionBuilderPanel";
import { SaveConfigPanel } from "../SaveConfigPanel";

export function SequenceView() {
  const statusQuery = useQuery(botStatusQueryOptions);
  const steps = useSequenceSteps();
  const running = useSequenceRunning();
  const activeStepId = useActiveStepId();

  return (
    <>
      <ActionBuilderPanel
        submitLabel="+ Add"
        onSubmitCommand={(cmd, delay) => {
          addSequenceStep(cmd, delay);
        }}
      />

      <section class="panel">
          <div class="panel-header">
            <div class="panel-title-group">
              <h2 class="panel-title">Sequence Queue</h2>
              <span class="panel-badge">{steps().length} steps</span>
              <span class="panel-badge">
                ~{(
                  steps()
                    .filter((s) => s.enabled)
                    .reduce((sum, s) => sum + s.delayMs, 0) / 1000
                ).toFixed(1)}
                s total
              </span>
            </div>

            <div class="console-controls">
              <Show
                when={running()}
                fallback={
                  <button
                    type="button"
                    class="btn-primary"
                    disabled={!statusQuery.data?.connected || steps().length === 0}
                    onClick={() => startSequence()}
                  >
                    Run Sequence
                  </button>
                }
              >
                <button
                  type="button"
                  class="btn-danger"
                  onClick={() => stopSequence("Sequence stopped by user.")}
                >
                  Stop Sequence
                </button>
              </Show>
            </div>
          </div>

          <div class="panel-body">
            <div class="item-list">
              <Show
                when={steps().length > 0}
                fallback={<div class="console-empty">// No steps in sequence. Add steps using Action Builder above.</div>}
              >
                <For each={steps()}>
                  {(step, index) => {
                    const kind = classifyStepKind(step.command);
                    return (
                      <div
                        class={`item-row ${activeStepId() === step.id ? "active-step" : ""} ${!step.enabled ? "disabled" : ""}`}
                      >
                        <div class="item-main">
                          <span class="step-index">#{index() + 1}</span>
                          <span class={`order-chip ${kind}`}>{kind}</span>
                          <span class="item-code">{step.command}</span>
                          <span class="panel-badge">{step.delayMs}ms</span>
                          <Show when={activeStepId() === step.id}>
                            <span class="status-pill online">running</span>
                          </Show>
                        </div>

                        <div class="item-actions">
                          <button
                            type="button"
                            class="btn-ghost"
                            disabled={index() === 0 || running()}
                            onClick={() => moveSequenceStep(index(), -1)}
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            class="btn-ghost"
                            disabled={index() === steps().length - 1 || running()}
                            onClick={() => moveSequenceStep(index(), 1)}
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            class="btn-ghost"
                            disabled={running()}
                            onClick={() => toggleSequenceStep(step.id)}
                          >
                            {step.enabled ? "Disable" : "Enable"}
                          </button>
                          <button
                            type="button"
                            class="btn-danger"
                            disabled={running()}
                            onClick={() => removeSequenceStep(step.id)}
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

        <SaveConfigPanel
          category="sequence"
          title="Save Sequence Config"
          disabled={running()}
        />
    </>
  );
}
