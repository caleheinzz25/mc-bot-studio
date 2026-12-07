import { createSignal } from "solid-js";
import { useUiPrefs } from "./uiPrefs";

export interface ToastItem {
  id: number;
  kind: "success" | "info" | "error";
  message: string;
}

let nextToastId = 1;
const [toasts, setToasts] = createSignal<ToastItem[]>([]);

export function useToasts() {
  return toasts;
}

export function showToast(message: string, kind: ToastItem["kind"] = "success") {
  if (!useUiPrefs()().showToasts && kind !== "error") return;
  const id = nextToastId++;
  setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
  setTimeout(() => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, 2600);
}

export function dismissToast(id: number) {
  setToasts((prev) => prev.filter((t) => t.id !== id));
}
