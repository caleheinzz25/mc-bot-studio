import { createFileRoute } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createSignal } from "solid-js";
import { BotAccountsPanel } from "../components/overview/BotAccountsPanel";
import { OverviewTelemetry } from "../components/overview/OverviewTelemetry";
import { ServerTargetPanel } from "../components/overview/ServerTargetPanel";
import {
  botStatusQueryOptions,
  makeBotSessionKey,
  setFocusedBotSession,
  useAccounts,
  useActiveAccount,
  useAllBotStatuses,
  useConnectBotMutation,
  useDefaultSettings,
  useDisconnectBotMutation,
  type BotAccount,
} from "../lib/bot";
import { showToast } from "../lib/toast";

export const Route = createFileRoute("/")({
  component: OverviewPage,
});

function OverviewPage() {
  const defaults = useDefaultSettings();
  const accounts = useAccounts();
  const activeAccount = useActiveAccount();
  const allStatuses = useAllBotStatuses();
  const statusQuery = useQuery(botStatusQueryOptions);
  const connectMutation = useConnectBotMutation();
  const disconnectMutation = useDisconnectBotMutation();

  const [address, setAddress] = createSignal(defaults().address);
  const [username, setUsername] = createSignal(defaults().username);
  const [autoReconnect, setAutoReconnect] = createSignal(defaults().autoReconnect);
  const [dirty, setDirty] = createSignal(false);

  createEffect(() => {
    const d = defaults();
    const acc = activeAccount();
    setAutoReconnect(d.autoReconnect);
    if (!dirty()) {
      setAddress(d.address);
      setUsername(acc?.username ?? d.username);
    }
  });

  const isBusy = () =>
    Boolean(statusQuery.data?.connecting) ||
    connectMutation.isPending ||
    disconnectMutation.isPending;

  const isConnected = () => Boolean(statusQuery.data?.connected);
  const isConnecting = () => Boolean(statusQuery.data?.connecting);

  const selectedAuthType = () => {
    const acc = activeAccount();
    return acc && acc.username === username().trim() ? acc.authType : "offline";
  };

  const connectAccountToServer = (
    acc: Pick<BotAccount, "id" | "username" | "authType">,
    targetAddr: string,
  ) => {
    const cleanAddr = targetAddr.trim();
    if (!cleanAddr) return;
    const sessionKey = makeBotSessionKey(acc.id, cleanAddr);
    const existing = allStatuses()[sessionKey];
    if (existing?.connected || existing?.connecting) {
      showToast(`${acc.username} is already connected/connecting to ${cleanAddr}`, "info");
      return;
    }
    setFocusedBotSession(sessionKey);
    connectMutation.mutate({
      accountId: sessionKey,
      username: acc.username,
      address: cleanAddr,
      authType: acc.authType,
      autoReconnect: autoReconnect(),
    });
  };

  const connectAllAccounts = () => {
    const targetAddr = address().trim() || defaults().address;
    if (!targetAddr) return;
    const targets = accounts();
    if (targets.length === 0) {
      showToast("No bot accounts registered", "info");
      return;
    }
    for (const acc of targets) {
      connectAccountToServer(acc, targetAddr);
    }
  };

  const disconnectAllAccounts = () => {
    for (const [sessionId, st] of Object.entries(allStatuses())) {
      if (st?.connected || st?.connecting) {
        disconnectMutation.mutate(sessionId);
      }
    }
  };

  const handleSubmitFallback = (e: SubmitEvent) => {
    e.preventDefault();
    if (accounts().length > 0) {
      connectAllAccounts();
      return;
    }
    if (isConnected() || isConnecting()) {
      disconnectMutation.mutate(undefined);
      return;
    }
    const addr = address().trim();
    const user = username().trim();
    if (!addr || !user) return;
    connectMutation.mutate({
      username: user,
      address: addr,
      authType: selectedAuthType(),
      autoReconnect: autoReconnect(),
    });
  };

  return (
    <>
      <OverviewTelemetry />

      <ServerTargetPanel
        address={address()}
        username={username()}
        autoReconnect={autoReconnect()}
        isConnected={isConnected()}
        isConnecting={isConnecting()}
        isBusy={isBusy()}
        connectPending={connectMutation.isPending}
        disconnectPending={disconnectMutation.isPending}
        errorMessage={connectMutation.error ?? disconnectMutation.error}
        onAddressChange={(addr) => {
          setDirty(true);
          setAddress(addr);
        }}
        onUsernameChange={(user) => {
          setDirty(true);
          setUsername(user);
        }}
        onAutoReconnectChange={setAutoReconnect}
        onConnectAll={connectAllAccounts}
        onDisconnectAll={disconnectAllAccounts}
        onDisconnectSession={(sid) => disconnectMutation.mutate(sid)}
        onSubmitFallback={handleSubmitFallback}
      />

      <BotAccountsPanel
        address={address()}
        onConnectAccount={connectAccountToServer}
        onDisconnectSession={(sid) => disconnectMutation.mutate(sid)}
        onAccountFocused={() => setDirty(false)}
      />
    </>
  );
}
