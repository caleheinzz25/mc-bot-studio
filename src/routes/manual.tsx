import { createFileRoute } from "@tanstack/solid-router";
import { OnceView } from "../components/configuration/OnceView";

export const Route = createFileRoute("/manual")({
  component: OnceView,
});
