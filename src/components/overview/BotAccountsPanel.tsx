import { useNavigate } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import {
  getConnectedBotIds,
  getCurrentBotId,
  getSessionsForAccount,
  setActiveAccount,
  setFocusedBotSession,
  updateAccountServer,
  useAccounts,
  useDefaultSettings,
  useMsProfiles,
  useServers,
  type BotAccount,
} from "../../lib/bot";
import { showToast } from "../../lib/toast";
import { ModernSelect } from "../ModernSelect";

interface BotAccountsPanelProps {
  address: string;
  onConnectAccount: (acc: BotAccount, targetAddr: string) => void;
  onDisconnectSession: (sessionId: string) => void;
  onAccountFocused: () => void;
}

export function BotAccountsPanel(props: BotAccountsPanelProps) {
  const navigate = useNavigate();
  const accounts = useAccounts();
  const servers = useServers();
  const defaults = useDefaultSettings();
  const msProfiles = useMsProfiles();

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Bot Accounts</h2>
          <span class="panel-badge">{accounts().length} registered</span>
          <span class="panel-badge">{getConnectedBotIds().length} online</span>
        </div>
      </div>

      <div class="panel-body">
        <div class="item-list">
          <Show
            when={accounts().length > 0}
            fallback={
              <div class="console-empty">
                // No bot accounts registered yet. Add one in Accounts.
              </div>
            }
          >
            <For each={accounts()}>
              {(acc) => {
                const signedInIgn = () => msProfiles()[acc.username];
                const sessions = () => getSessionsForAccount(acc.id);
                const anyOnline = () => sessions().some((s) => s.connected);
                const anyConnecting = () => sessions().some((s) => s.connecting);
                const targetForRow = () =>
                  (acc.serverAddress?.trim() || props.address.trim()) || defaults().address;

                const isRowHighlighted = () => acc.isActive;

                return (
                  <div
                    class={`item-row ${isRowHighlighted() ? "active-step" : ""}`}
                    style={{ "flex-direction": "column", "align-items": "stretch", gap: "8px" }}
                  >
                    <div
                      style={{
                        display: "grid",
                        "grid-template-columns": "minmax(0, 1fr) auto",
                        "align-items": "center",
                        gap: "12px",
                      }}
                    >
                      <div
                        class="item-main"
                        style={{
                          "min-width": "0",
                          "align-items": "center",
                          "flex-wrap": "nowrap",
                          overflow: "hidden",
                        }}
                      >
                        <span
                          class={`order-chip ${acc.authType === "microsoft" ? "CMD" : "ACTION"}`}
                          style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                        >
                          {acc.authType.toUpperCase()}
                        </span>
                        <strong
                          class="item-code"
                          style={{
                            "min-width": "0",
                            overflow: "hidden",
                            "text-overflow": "ellipsis",
                            "white-space": "nowrap",
                          }}
                          title={acc.username}
                        >
                          {acc.username}
                        </strong>
                        <Show when={acc.label}>
                          <span
                            class="panel-badge"
                            style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                          >
                            {acc.label}
                          </span>
                        </Show>
                        <Show when={acc.authType === "microsoft"}>
                          <Show
                            when={signedInIgn()}
                            fallback={
                              <span
                                class="status-pill connecting"
                                style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                              >
                                not signed in
                              </span>
                            }
                          >
                            {(ign) => (
                              <span
                                class="status-pill online"
                                style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                              >
                                signed in · {ign()}
                              </span>
                            )}
                          </Show>
                        </Show>
                        <span
                          class={`status-pill ${
                            anyOnline() ? "online" : anyConnecting() ? "connecting" : "offline"
                          }`}
                          style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                        >
                          {sessions().length > 0
                            ? `${sessions().length} server${sessions().length > 1 ? "s" : ""}`
                            : "offline"}
                        </span>
                        <Show when={acc.isActive}>
                          <span
                            class="status-pill online"
                            style={{ "flex-shrink": "0", "white-space": "nowrap" }}
                          >
                            focused
                          </span>
                        </Show>
                      </div>

                      <div
                        class="item-actions"
                        style={{ display: "flex", "align-items": "center", gap: "8px", "flex-wrap": "nowrap" }}
                      >
                          <Show when={servers().length > 0}>
                            <div style={{ width: "190px" }}>
                              <ModernSelect
                                id={`bot-srv-${acc.id}`}
                                label=""
                                value={acc.serverAddress ?? ""}
                                placeholder="Saved server (or Target)..."
                                searchable
                                options={[
                                  ...servers().map((srv) => ({
                                    value: srv.address,
                                    label: srv.name,
                                    badge: srv.address,
                                    description: srv.notes || undefined,
                                    keywords: `${srv.name} ${srv.address} ${srv.notes}`,
                                  })),
                                  {
                                    value: "__add_server__",
                                    label: "+ Add Server...",
                                    badge: "Servers",
                                    description: "Open Servers menu to add or manage servers",
                                    keywords: "add server new manage",
                                  },
                                ]}
                                onChange={(val) => {
                                  if (val === "__add_server__") {
                                    void navigate({ to: "/servers" });
                                    return;
                                  }
                                  void updateAccountServer(acc.id, val);
                                }}
                              />
                            </div>
                          </Show>
                          <button
                            type="button"
                            class="btn-primary"
                            onClick={() => props.onConnectAccount(acc, targetForRow())}
                          >
                            {sessions().length > 0 ? "+ Connect" : "Connect"}
                          </button>
                          <Show when={!acc.isActive}>
                            <button
                              type="button"
                              class="btn-ghost"
                              onClick={async () => {
                                await setActiveAccount(acc.id);
                                setFocusedBotSession(null);
                                props.onAccountFocused();
                                showToast(`Focused "${acc.username}"`);
                              }}
                            >
                              Focus
                            </button>
                          </Show>
                      </div>
                    </div>

                    <Show when={sessions().length > 0}>
                      <div class="order-list" style={{ "margin-top": "0" }}>
                        <For each={sessions()}>
                          {(st) => {
                            const sid = st.accountId ?? acc.id;
                            const isFocused = () => getCurrentBotId() === sid;
                            return (
                              <div class="order-list-item">
                                <span
                                  class={`status-pill ${st.connected ? "online" : "connecting"}`}
                                >
                                  {st.connected ? "online" : "connecting"}
                                </span>
                                <span class="order-list-cmd">{st.address ?? "server"}</span>
                                  <Show when={isFocused()}>
                                    <span class="status-pill online">focused</span>
                                  </Show>
                                  <Show when={!isFocused()}>
                                    <button
                                      type="button"
                                      class="btn-ghost"
                                      style={{ padding: "2px 8px", "font-size": "11px" }}
                                      onClick={async () => {
                                        if (!acc.isActive) {
                                          await setActiveAccount(acc.id);
                                        }
                                        setFocusedBotSession(sid);
                                        showToast(`Focused ${acc.username} @ ${st.address ?? ""}`);
                                      }}
                                    >
                                      Focus
                                    </button>
                                  </Show>
                                <button
                                  type="button"
                                  class="btn-danger"
                                  style={{ padding: "2px 8px", "font-size": "11px" }}
                                  onClick={() => props.onDisconnectSession(sid)}
                                >
                                  Disconnect
                                </button>
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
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
