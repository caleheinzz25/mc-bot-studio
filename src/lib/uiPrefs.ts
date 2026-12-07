import { createSignal } from "solid-js";

export type AccentPreset = "emerald" | "sky" | "violet" | "amber" | "rose" | "cyan";
export type SurfacePreset = "obsidian" | "slate" | "oled";
export type DensityPreset = "compact" | "comfortable" | "spacious";
export type RadiusPreset = "sharp" | "rounded" | "pill";

export interface UiPreferences {
  accent: AccentPreset;
  surface: SurfacePreset;
  density: DensityPreset;
  radius: RadiusPreset;
  compactSidebar: boolean;
  showTimestamps: boolean;
  autoScrollConsole: boolean;
  consoleFontSize: number;
  showToasts: boolean;
}

export const DEFAULT_UI_PREFS: UiPreferences = {
  accent: "emerald",
  surface: "obsidian",
  density: "comfortable",
  radius: "rounded",
  compactSidebar: false,
  showTimestamps: true,
  autoScrollConsole: true,
  consoleFontSize: 12.5,
  showToasts: true,
};

const STORAGE_KEY = "azalea_ui_prefs_v1";

function loadInitialPrefs(): UiPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return { ...DEFAULT_UI_PREFS, ...parsed };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

const [uiPrefs, setUiPrefsSignal] = createSignal<UiPreferences>(loadInitialPrefs());

const ACCENT_MAP: Record<AccentPreset, { accent: string; bright: string; glow: string }> = {
  emerald: { accent: "#10b981", bright: "#34d399", glow: "rgba(16, 185, 129, 0.14)" },
  sky: { accent: "#0ea5e9", bright: "#38bdf8", glow: "rgba(14, 165, 233, 0.16)" },
  violet: { accent: "#8b5cf6", bright: "#a78bfa", glow: "rgba(139, 92, 246, 0.16)" },
  amber: { accent: "#f59e0b", bright: "#fbbf24", glow: "rgba(245, 158, 11, 0.16)" },
  rose: { accent: "#f43f5e", bright: "#fb7185", glow: "rgba(244, 63, 94, 0.16)" },
  cyan: { accent: "#06b6d4", bright: "#22d3ee", glow: "rgba(6, 182, 212, 0.16)" },
};

const SURFACE_MAP: Record<
  SurfacePreset,
  { bg: string; panel: string; elevated: string; hover: string; input: string; border: string }
> = {
  obsidian: {
    bg: "#07090d",
    panel: "#0d1117",
    elevated: "#121821",
    hover: "#171f2b",
    input: "#090c11",
    border: "#1e2633",
  },
  slate: {
    bg: "#0b1120",
    panel: "#111827",
    elevated: "#1a2234",
    hover: "#222d42",
    input: "#0d1424",
    border: "#263248",
  },
  oled: {
    bg: "#000000",
    panel: "#08090c",
    elevated: "#101218",
    hover: "#171a22",
    input: "#040507",
    border: "#1c202a",
  },
};

export function applyUiPrefs(prefs: UiPreferences = uiPrefs()) {
  const root = document.documentElement;
  const acc = ACCENT_MAP[prefs.accent] ?? ACCENT_MAP.emerald;
  const surf = SURFACE_MAP[prefs.surface] ?? SURFACE_MAP.obsidian;

  root.style.setProperty("--accent", acc.accent);
  root.style.setProperty("--accent-bright", acc.bright);
  root.style.setProperty("--accent-glow", acc.glow);

  root.style.setProperty("--bg", surf.bg);
  root.style.setProperty("--bg-panel", surf.panel);
  root.style.setProperty("--bg-elevated", surf.elevated);
  root.style.setProperty("--bg-hover", surf.hover);
  root.style.setProperty("--bg-input", surf.input);
  root.style.setProperty("--border", surf.border);

  const controlH =
    prefs.density === "compact" ? "32px" : prefs.density === "spacious" ? "44px" : "38px";
  const toolbarH =
    prefs.density === "compact" ? "28px" : prefs.density === "spacious" ? "36px" : "32px";
  root.style.setProperty("--control-h", controlH);
  root.style.setProperty("--toolbar-h", toolbarH);

  const radius =
    prefs.radius === "sharp" ? "3px" : prefs.radius === "pill" ? "14px" : "8px";
  root.style.setProperty("--ui-radius", radius);

  root.dataset.density = prefs.density;
  root.dataset.sidebar = prefs.compactSidebar ? "compact" : "normal";
}

export function useUiPrefs() {
  return uiPrefs;
}

export function updateUiPrefs(patch: Partial<UiPreferences>) {
  const next = { ...uiPrefs(), ...patch };
  setUiPrefsSignal(next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  applyUiPrefs(next);
}

export function resetUiPrefs() {
  setUiPrefsSignal(DEFAULT_UI_PREFS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_UI_PREFS));
  } catch {
    // ignore
  }
  applyUiPrefs(DEFAULT_UI_PREFS);
}
