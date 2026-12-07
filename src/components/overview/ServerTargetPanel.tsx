import { useNavigate } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import {
  getConnectedBotIds,
  saveDefaultSettings,
  useAccounts,
  useAllBotStatuses,
  useDefaultSettings,
  useServers,
} from "../../lib/bot";
import { showToast } from "../../lib/toast";
import { ModernSelect } from "../ModernSelect";

interface ServerTargetPanelProps {
  address: string;
  username: string;
  autoReconnect: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  isBusy: boolean;
  connectPending: boolean;
  disconnectPending: boolean;
  errorMessage: unknown;
  onAddressChange: (addr: string) => void;
  onUsernameChange: (user: string) => void;
  onAutoReconnectChange: (enabled: boolean) => void;
  onConnectAll: () => void;
  onDisconnectAll: () => void;
  onDisconnectSession: (sessionId: string) => void;
  onSubmitFallback: (e: SubmitEvent) => void;
}

export function ServerTargetPanel(props: ServerTargetPanelProps) {
  const navigate = useNavigate();
  const defaults = useDefaultSettings();
  const accounts = useAccounts();
  const servers = useServers();
  const allStatuses = useAllBotStatuses();

  const activeServers = () => {
    const grouped = new Map<
      string,
      { address: string; onlineCount: number; connectingCount: number; sessionIds: string[] }
    >();
    for (const [sid, st] of Object.entries(allStatuses())) {
      if (!st || (!st.connected && !st.connecting) || !st.address) continue;
      const addr = st.address;
      const entry = grouped.get(addr) ?? {
        address: addr,
        onlineCount: 0,
        connectingCount: 0,
        sessionIds: [],
      };
      if (st.connected) entry.onlineCount++;
      else entry.connectingCount++;
      entry.sessionIds.push(sid);
      grouped.set(addr, entry);
    }
    return Array.from(grouped.values());
  };

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Server Target</h2>
          <span class="panel-badge">{getConnectedBotIds().length} online</span>
        </div>

        <label class="checkbox-label">
          <input
            type="checkbox"
            checked={props.autoReconnect}
            onChange={(e) => {
              const enabled = e.currentTarget.checked;
              props.onAutoReconnectChange(enabled);
              void saveDefaultSettings({
                address: defaults().address,
                username: defaults().username,
                autoReconnect: enabled,
              });
              showToast(`Auto-Reconnect ${enabled ? "ON" : "OFF"}`, "info");
            }}
          />
          Auto-Reconnect ({props.autoReconnect ? "ON" : "OFF"})
        </label>
      </div>

      <div class="panel-body">
        <form
          class="form-grid"
          style={
            accounts().length > 0
              ? { "grid-template-columns": "minmax(0, 1fr) auto auto" }
              : undefined
          }
          onSubmit={props.onSubmitFallback}
        >
          <Show
            when={accounts().length > 0 && servers().length > 0}
            fallback={
              <div class="field">
                <label for="server-address">Server Address</label>
                <input
                  id="server-address"
                  type="text"
                  value={props.address}
                  onInput={(e) => props.onAddressChange(e.currentTarget.value)}
                  placeholder="localhost:25565"
                />
              </div>
            }
          >
            <ModernSelect
              id="saved-server-select"
              label="Saved Server"
              value={
                servers().some((s) => s.address === props.address.trim())
                  ? props.address.trim()
                  : ""
              }
              placeholder="Search saved server..."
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
                props.onAddressChange(val);
              }}
            />
          </Show>

          <Show
            when={accounts().length === 0}
            fallback={
              <>
                <button
                  type="button"
                  class="btn-primary"
                  disabled={!props.address.trim() || props.connectPending}
                  onClick={props.onConnectAll}
                >
                  Connect All
                </button>
                <button
                  type="button"
                  class="btn-danger"
                  disabled={getConnectedBotIds().length === 0 || props.disconnectPending}
                  onClick={props.onDisconnectAll}
                >
                  Disconnect All
                </button>
              </>
            }
          >
            <div class="field">
              <label for="bot-username">Username</label>
              <input
                id="bot-username"
                type="text"
                value={props.username}
                onInput={(e) => props.onUsernameChange(e.currentTarget.value)}
                placeholder="AzaleaBot"
                disabled={props.isConnected || props.isBusy}
              />
            </div>

            <Show
              when={props.isConnected || props.isConnecting}
              fallback={
                <button
                  type="submit"
                  class="btn-primary"
                  disabled={props.isBusy || !props.address.trim() || !props.username.trim()}
                >
                  {props.connectPending ? "Connecting..." : "Connect"}
                </button>
              }
            >
              <button type="submit" class="btn-danger" disabled={props.disconnectPending}>
                {props.isConnecting
                  ? "Cancel"
                  : props.disconnectPending
                    ? "Disconnecting..."
                    : "Disconnect"}
              </button>
            </Show>
          </Show>
        </form>

        <Show when={activeServers().length > 0}>
          <div class="order-list" style={{ "margin-top": "10px" }}>
            <For each={activeServers()}>
              {(srv) => (
                <div class="order-list-item">
                  <span
                    class={`status-pill ${srv.onlineCount > 0 ? "online" : "connecting"}`}
                  >
                    {srv.onlineCount > 0 ? "online" : "connecting"}
                  </span>
                  <button
                    type="button"
                    class="btn-ghost"
                    style={{ padding: "2px 8px", "font-size": "12px" }}
                    title="Click to use this server address in Server Target"
                    onClick={() => props.onAddressChange(srv.address)}
                  >
                    {srv.address}
                  </button>
                  <span class="panel-badge">
                    {srv.onlineCount + srv.connectingCount} bot
                    {srv.onlineCount + srv.connectingCount > 1 ? "s" : ""}
                  </span>
                  <span class="order-list-cmd" />
                  <button
                    type="button"
                    class="btn-danger"
                    style={{ padding: "2px 8px", "font-size": "11px" }}
                    onClick={() => {
                      for (const sid of srv.sessionIds) {
                        props.onDisconnectSession(sid);
                      }
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={props.errorMessage}>
          {(err) => <div class="error-banner">{String(err())}</div>}
        </Show>
      </div>
    </section>
  );
}
