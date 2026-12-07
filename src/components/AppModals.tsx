import { openUrl } from "@tauri-apps/plugin-opener";
import { For, Show } from "solid-js";
import { dismissMsAuthPrompt, useLoadingModal, useMsAuthPrompt } from "../lib/bot";
import { dismissToast, showToast, useToasts } from "../lib/toast";

export function AppModals() {
  const msAuthPrompt = useMsAuthPrompt();
  const loadingModal = useLoadingModal();
  const toasts = useToasts();

  return (
    <>
      <Show when={!msAuthPrompt() ? loadingModal() : null}>
        {(loading) => (
          <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="loading-modal-title">
            <div class="modal-card" style={{ "max-width": "360px" }}>
              <div class="panel-header">
                <div class="panel-title-group">
                  <h2 id="loading-modal-title" class="panel-title">{loading().title}</h2>
                  <span class="panel-badge">please wait</span>
                </div>
              </div>

              <div class="loading-modal-body">
                <div class="spinner" aria-hidden="true" />
                <p class="helper-text">{loading().message}</p>
              </div>
            </div>
          </div>
        )}
      </Show>

      <Show when={msAuthPrompt()}>
        {(prompt) => (
          <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ms-auth-title">
            <div class="modal-card">
              <div class="panel-header">
                <div class="panel-title-group">
                  <h2 id="ms-auth-title" class="panel-title">Microsoft Login</h2>
                  <span class="panel-badge">{prompt().account}</span>
                </div>
                <button type="button" class="btn-ghost" onClick={dismissMsAuthPrompt}>
                  Close
                </button>
              </div>

              <div class="panel-body">
                <p class="helper-text">
                  Open <strong>{prompt().verificationUri}</strong> in your browser and enter this code to sign in:
                </p>

                <div class="device-code-box">{prompt().userCode}</div>

                <div class="preview-bar">
                  <button
                    type="button"
                    class="btn-ghost"
                    onClick={() => {
                      void navigator.clipboard.writeText(prompt().userCode);
                      showToast("Code copied to clipboard");
                    }}
                  >
                    Copy Code
                  </button>
                  <button
                    type="button"
                    class="btn-primary"
                    onClick={() => {
                      void navigator.clipboard.writeText(prompt().userCode);
                      void openUrl(prompt().verificationUri);
                      showToast("Code copied & browser opened");
                    }}
                  >
                    Copy &amp; Open Browser
                  </button>
                </div>

                <div class="log-time">Waiting for Microsoft authentication to complete...</div>
              </div>
            </div>
          </div>
        )}
      </Show>

      <div class="toast-stack" aria-live="polite">
        <For each={toasts()}>
          {(toast) => (
            <div class={`toast ${toast.kind}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                class="input-clear"
                style={{ position: "static" }}
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
              >
                ×
              </button>
            </div>
          )}
        </For>
      </div>
    </>
  );
}
