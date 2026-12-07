import { createFileRoute } from "@tanstack/solid-router";
import { For, Match, Show, Switch, createSignal } from "solid-js";
import { ModernSelect } from "../components/ModernSelect";
import {
  addAccount,
  deleteAccount,
  loginMicrosoftAccount,
  setActiveAccount,
  useAccounts,
  useMsProfiles,
} from "../lib/bot";
import { showToast } from "../lib/toast";

export const Route = createFileRoute("/accounts")({
  component: AccountsPage,
});

type AccountTab = "add" | "active";

const TABS: Array<{ id: AccountTab; label: string }> = [
  { id: "add", label: "Add Account" },
  { id: "active", label: "Bot Account" },
];

function AccountsPage() {
  const accounts = useAccounts();
  const msProfiles = useMsProfiles();

  const [activeTab, setActiveTab] = createSignal<AccountTab>("active");
  const [authType, setAuthType] = createSignal<"offline" | "microsoft">("offline");
  const [username, setUsername] = createSignal("");
  const [label, setLabel] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const handleRegister = async (e: SubmitEvent) => {
    e.preventDefault();
    const user = username().trim();
    if (!user) return;
    setBusy(true);
    try {
      await addAccount(user, authType(), label().trim());
      showToast(`Account "${user}" registered`);
      setUsername("");
      setLabel("");
      setActiveTab("active");
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div class="page-tabs" role="tablist" aria-label="Account sections">
        <For each={TABS}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab() === tab.id}
              class={activeTab() === tab.id ? "page-tab active" : "page-tab"}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <Show when={tab.id === "active"}>
                <span class="panel-badge">{accounts().length}</span>
              </Show>
            </button>
          )}
        </For>
      </div>

      <Switch>
        <Match when={activeTab() === "add"}>
          <section class="panel">
            <div class="panel-header">
              <div class="panel-title-group">
                <h2 class="panel-title">Add Account</h2>
                <span class="panel-badge">sqlite</span>
              </div>
            </div>

            <form class="panel-body" onSubmit={handleRegister}>
              <p class="helper-text">
                Register offline usernames or Microsoft accounts to use with your Azalea bot.
              </p>

              <div class="builder-grid">
                <ModernSelect
                  id="acc-type"
                  label="Auth Mode"
                  value={authType()}
                  options={[
                    { value: "offline", label: "Offline", badge: "Cracked / Local" },
                    { value: "microsoft", label: "Microsoft", badge: "Online Auth" },
                  ]}
                  onChange={(val) => setAuthType(val as "offline" | "microsoft")}
                />

                <div class="field">
                  <label for="acc-user">
                    {authType() === "microsoft" ? "Microsoft Email / Cache Key" : "Minecraft Username"}
                  </label>
                  <input
                    id="acc-user"
                    type="text"
                    value={username()}
                    onInput={(e) => setUsername(e.currentTarget.value)}
                    placeholder={authType() === "microsoft" ? "player@outlook.com" : "AzaleaTrader"}
                  />
                </div>

                <div class="field">
                  <label for="acc-label">Label / Note (optional)</label>
                  <input
                    id="acc-label"
                    type="text"
                    value={label()}
                    onInput={(e) => setLabel(e.currentTarget.value)}
                    placeholder="Main AFK / Villager Alt"
                  />
                </div>
              </div>

              <div class="preview-bar">
                <span class="log-time">
                  {authType() === "microsoft"
                    ? "Uses Azalea Microsoft device/token cache"
                    : "Uses offline username without Mojang auth"}
                </span>
                <button
                  type="submit"
                  class="btn-primary"
                  disabled={busy() || !username().trim()}
                >
                  + Add Account
                </button>
              </div>
            </form>
          </section>
        </Match>

        <Match when={activeTab() === "active"}>
          <section class="panel">
            <div class="panel-header">
              <div class="panel-title-group">
                <h2 class="panel-title">Bot Account</h2>
                <span class="panel-badge">{accounts().length} accounts</span>
              </div>
            </div>

            <div class="panel-body">
              <p class="helper-text">
                Select which registered account the bot will use when connecting to a server.
              </p>

              <div class="item-list">
                <Show
                  when={accounts().length > 0}
                  fallback={<div class="console-empty">// No accounts registered yet.</div>}
                >
                  <For each={accounts()}>
                    {(acc) => {
                      const signedInIgn = () => msProfiles()[acc.username];
                      return (
                        <div class={`item-row ${acc.isActive ? "active-step" : ""}`}>
                          <div class="item-main">
                            <span class={`order-chip ${acc.authType === "microsoft" ? "CMD" : "ACTION"}`}>
                              {acc.authType.toUpperCase()}
                            </span>
                            <strong class="item-code">{acc.username}</strong>
                            <Show when={acc.label}>
                              <span class="panel-badge">{acc.label}</span>
                            </Show>
                            <Show when={acc.authType === "microsoft"}>
                              <Show
                                when={signedInIgn()}
                                fallback={<span class="status-pill connecting">not signed in</span>}
                              >
                                {(ign) => (
                                  <span class="status-pill online">signed in · {ign()}</span>
                                )}
                              </Show>
                            </Show>
                            <Show when={acc.isActive}>
                              <span class="status-pill online">in use</span>
                            </Show>
                          </div>

                          <div class="item-actions">
                            <Show when={acc.authType === "microsoft"}>
                              <button
                                type="button"
                                class="btn-ghost"
                                onClick={async () => {
                                  try {
                                    const mcName = await loginMicrosoftAccount(acc.username);
                                    showToast(`Microsoft login ready (${mcName})`);
                                  } catch (err) {
                                    showToast(String(err), "error");
                                  }
                                }}
                              >
                                {signedInIgn() ? "Re-login" : "Login"}
                              </button>
                            </Show>
                          <Show when={!acc.isActive}>
                            <button
                              type="button"
                              class="btn-primary"
                              onClick={async () => {
                                await setActiveAccount(acc.id);
                                showToast(`Bot will use "${acc.username}"`);
                              }}
                            >
                              Use Account
                            </button>
                          </Show>
                          <button
                            type="button"
                            class="btn-danger"
                            onClick={async () => {
                              await deleteAccount(acc.id);
                              showToast(`Removed "${acc.username}"`, "info");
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
        </Match>
      </Switch>
    </>
  );
}
