import { createFileRoute } from "@tanstack/solid-router";
import { TriggersView } from "../components/configuration/TriggersView";

export const Route = createFileRoute("/triggers")({
  component: TriggersView,
});
