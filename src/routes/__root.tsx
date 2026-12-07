import { QueryClient, useQuery } from "@tanstack/solid-query";
import { Link, Outlet, createRootRouteWithContext, useRouterState } from "@tanstack/solid-router";
import { Show, createEffect, onCleanup, onMount } from "solid-js";
import "../App.css";
import { AppModals } from "../components/AppModals";
import { applyUiPrefs } from "../lib/uiPrefs";
import {
  hydrateAutomationStore,
  syncNearbyMonitorConfig,
  useManualMacros,
  useSequenceRunning,
  useSequenceSteps,
  useSessionConfigs,
  useTriggers,
} from "../lib/automation";
import {
  botStatusQueryOptions,
  hydrateBotStore,
  subscribeBotEvents,
  useAccounts,
  useServers,
} from "../lib/bot";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
});

function RootComponent() {
  const statusQuery = useQuery(botStatusQueryOptions);
  const accounts = useAccounts();
  const servers = useServers();
  const sequenceSteps = useSequenceSteps();
  const sequenceRunning = useSequenceRunning();
  const sessionConfigs = useSessionConfigs();
  const triggers = useTriggers();
  const onceMacros = useManualMacros();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  createEffect(() => {
    syncNearbyMonitorConfig();
  });

  onMount(() => {
    applyUiPrefs();
    let unlisten: (() => void) | undefined;
    let active = true;

    void hydrateBotStore();
    void hydrateAutomationStore();

    subscribeBotEvents().then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    onCleanup(() => {
      active = false;
      unlisten?.();
    });
  });

  const statusClass = () => {
    if (statusQuery.data?.connected) return "status-pill online";
    if (statusQuery.data?.connecting) return "status-pill connecting";
    return "status-pill";
  };

  const statusLabel = () => {
    if (statusQuery.data?.connected) return "online";
    if (statusQuery.data?.connecting) return "connecting";
    return "offline";
  };

  const routeTitle = () => {
    const p = pathname();
    if (p === "/active-session") return "session runner";
    if (p === "/inspector") return "bot inspector";
    if (p === "/configuration") return "builder studio";
    if (p === "/sequence") return "builder studio / sequence";
    if (p === "/triggers") return "builder studio / triggers";
    if (p === "/manual") return "builder studio / once";
    if (p === "/accounts") return "bot accounts";
    if (p === "/servers") return "servers";
    if (p === "/console") return "live console";
    if (p === "/settings") return "settings";
    return "dashboard";
  };

  return (
    <div class="console-shell">
      <aside class="sidebar">
        <div class="sidebar-top">
          <div class="brand">
            <div class="brand-mark">&gt;_</div>
            <div class="brand-meta">
              <span class="brand-title">Azalea Console</span>
              <span class="brand-sub">mc-bot runtime</span>
            </div>
          </div>

          <div>
            <div class="nav-section-label">Control &amp; Live</div>
            <nav class="nav-list">
              <Link to="/" class="nav-link" activeProps={{ class: "nav-link active" }} activeOptions={{ exact: true }}>
                <span>Dashboard</span>
              </Link>
              <Link to="/active-session" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Session Runner</span>
                <span class={sequenceRunning() ? "nav-badge running" : "nav-badge"}>
                  {sequenceRunning() ? "RUN" : sessionConfigs().length}
                </span>
              </Link>
              <Link to="/console" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Live Console</span>
              </Link>
              <Link to="/inspector" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Bot Inspector</span>
              </Link>
            </nav>
          </div>

          <div>
            <div class="nav-section-label">Automation</div>
            <nav class="nav-list">
              <Link to="/configuration" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Builder Studio</span>
                <Show
                  when={sequenceRunning()}
                  fallback={
                    <span class="nav-badge">
                      {sequenceSteps().length +
                        triggers().filter((t) => t.enabled).length +
                        onceMacros().length}
                    </span>
                  }
                >
                  <span class="nav-badge running">RUN</span>
                </Show>
              </Link>
            </nav>
          </div>

          <div>
            <div class="nav-section-label">Resources</div>
            <nav class="nav-list">
              <Link to="/accounts" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Bot Accounts</span>
                <span class="nav-badge">{accounts().length}</span>
              </Link>
              <Link to="/servers" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Servers</span>
                <span class="nav-badge">{servers().length}</span>
              </Link>
              <Link to="/settings" class="nav-link" activeProps={{ class: "nav-link active" }}>
                <span>Settings</span>
              </Link>
            </nav>
          </div>
        </div>

        <div class="sidebar-footer">
          <div class="status-card">
            <div class="status-row">
              <span class="nav-section-label" style={{ padding: "0", margin: "0" }}>
                Runtime
              </span>
              <span class={statusClass()}>
                <span class="status-dot" />
                {statusLabel()}
              </span>
            </div>
            <div class="status-detail">
              {statusQuery.data?.username
                ? `${statusQuery.data.username}@${statusQuery.data.address ?? "—"}`
                : "No active session"}
            </div>
          </div>
        </div>
      </aside>

      <div class="workspace">
        <header class="topbar">
          <div class="topbar-left">
            <span>azalea-bot</span>
            <span>/</span>
            <span class="topbar-crumb">{routeTitle()}</span>
          </div>

          <div class="topbar-right">
            <Show when={statusQuery.data?.address}>
              {(addr) => <span class="chip">{addr()}</span>}
            </Show>
            <span class={statusClass()}>
              <span class="status-dot" />
              {statusLabel()}
            </span>
          </div>
        </header>

        <main class="main-content">
          <Outlet />
        </main>
      </div>

      <AppModals />
    </div>
  );
}
