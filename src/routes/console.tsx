import { createFileRoute } from "@tanstack/solid-router";
import { ChatConsole } from "../components/ChatConsole";

export const Route = createFileRoute("/console")({
  component: ConsolePage,
});

function ConsolePage() {
  return <ChatConsole tall />;
}
