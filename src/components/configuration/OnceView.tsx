import { useQuery } from "@tanstack/solid-query";
import { For, Show, createSignal } from "solid-js";
import {
  addManualMacro,
  classifyStepKind,
  moveManualMacro,
  removeManualMacro,
  stopSequence,
  useManualMacros,
  useSequenceRunning,
} from "../../lib/automation";
import { botStatusQueryOptions, useSendChatMutation } from "../../lib/bot";
import { ActionBuilderPanel } from "../ActionBuilderPanel";
import { SaveConfigPanel } from "../SaveConfigPanel";

export function OnceView() {
  const statusQuery = useQuery(botStatusQueryOptions);
  const sequenceRunning = useSequenceRunning();
  const macros = useManualMacros();
  const sendChatMutation = useSendChatMutation();

  const [interruptOnSend, setInterruptOnSend] = createSignal(true);

  const sendDirect = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !statusQuery.data?.connected) return;
    if (interruptOnSend() && sequenceRunning()) {
      stopSequence("Sequence interrupted by Manual override.");
    }
    sendChatMutation.mutate(trimmed);
  };

  return (
    <>
      <Show when={sequenceRunning()}>
        <div class="override-banner">
          <span>Sequence is currently running. Sending a manual command can interrupt it.</span>
          <button
            type="button"
            class="btn-danger"
            onClick={() => stopSequence("Sequence interrupted from Manual control.")}
          >
            Interrupt Now
          </button>
        </div>
      </Show>

      <ActionBuilderPanel
        submitLabel="Add Quick Macro"
        onSubmitCommand={(cmd) => {
          addManualMacro(cmd);
        }}
      />

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Once Queue</h2>
            <span class="panel-badge">{macros().length} commands</span>
          </div>

          <label class="checkbox-label">
            <input
              type="checkbox"
              checked={interruptOnSend()}
              onChange={(e) => setInterruptOnSend(e.currentTarget.checked)}
            />
            Interrupt running sequence on send
          </label>
        </div>

        <div class="panel-body">
          <Show
            when={macros().length > 0}
            fallback={
              <div class="console-empty">
                // No commands in Once queue. Add commands using Action Builder above.
              </div>
            }
          >
            <div class="order-list" style={{ "margin-top": "0" }}>
              <For each={macros()}>
                {(cmd, idx) => {
                  const kind = classifyStepKind(cmd);
                  return (
                    <div class="order-list-item">
                      <span class="order-list-num">#{idx() + 1}</span>
                      <span class={`order-chip ${kind}`}>{kind}</span>
                      <span class="order-list-cmd">{cmd}</span>
                      <button
                        type="button"
                        class="btn-ghost"
                        style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                        disabled={idx() === 0}
                        onClick={() => moveManualMacro(idx(), -1)}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        class="btn-ghost"
                        style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                        disabled={idx() === macros().length - 1}
                        onClick={() => moveManualMacro(idx(), 1)}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        class="btn-ghost"
                        style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                        disabled={!statusQuery.data?.connected || sendChatMutation.isPending}
                        onClick={() => sendDirect(cmd)}
                      >
                        Run
                      </button>
                      <button
                        type="button"
                        class="btn-danger"
                        style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                        title="Remove command"
                        onClick={() => removeManualMacro(cmd)}
                      >
                        ×
                      </button>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </section>

          <SaveConfigPanel category="manual" title="Save Once Config" />
    </>
  );
}
