import { useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { ActiveSessionPanel } from "../components/ActiveSessionPanel";
import { ChatConsole } from "../components/ChatConsole";
import { PlugPlayConfigsPanel } from "../components/overview/PlugPlayConfigsPanel";
import { botStatusQueryOptions } from "../lib/bot";

export const Route = createFileRoute("/active-session")({
  component: ActiveSessionPage,
});

function ActiveSessionPage() {
  const statusQuery = useQuery(botStatusQueryOptions);

  const isConnected = () => Boolean(statusQuery.data?.connected);

  return (
    <>
      <PlugPlayConfigsPanel />
      <ActiveSessionPanel connected={isConnected()} />
      <ChatConsole />
    </>
  );
}
