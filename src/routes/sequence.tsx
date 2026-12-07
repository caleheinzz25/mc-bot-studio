import { createFileRoute } from "@tanstack/solid-router";
import { SequenceView } from "../components/configuration/SequenceView";

export const Route = createFileRoute("/sequence")({
  component: SequenceView,
});
