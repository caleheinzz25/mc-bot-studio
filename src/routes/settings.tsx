import { invoke } from "@tauri-apps/api/core";
import { useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show, createEffect, createSignal } from "solid-js";
import { ModernSelect } from "../components/ModernSelect";
import { useSavedConfigs } from "../lib/automation";
import { clearLogs, saveDefaultSettings, useAccounts, useBotLogs, useDefaultSettings } from "../lib/bot";
import { showToast } from "../lib/toast";
import {
  resetUiPrefs,
  updateUiPrefs,
  useUiPrefs,
  type AccentPreset,
  type DensityPreset,
  type RadiusPreset,
  type SurfacePreset,
} from "../lib/uiPrefs";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

const ACCENT_OPTIONS: Array<{ id: AccentPreset; label: string; color: string }> = [
  { id: "emerald", label: "Emerald", color: "#10b981" },
  { id: "sky", label: "Sky Blue", color: "#0ea5e9" },
  { id: "violet", label: "Violet", color: "#8b5cf6" },
  { id: "amber", label: "Amber", color: "#f59e0b" },
  { id: "rose", label: "Rose", color: "#f43f5e" },
  { id: "cyan", label: "Cyan", color: "#06b6d4" },
];

function SettingsPage() {
  const defaults = useDefaultSettings();
  const accounts = useAccounts();
  const savedConfigs = useSavedConfigs();
  const logs = useBotLogs();
  const uiPrefs = useUiPrefs();

  const itemCountQuery = useQuery(() => ({
    queryKey: ["sqlite", "item-count"] as const,
    queryFn: () => invoke<number>("db_count_minecraft_items"),
    staleTime: 1000 * 60 * 10,
  }));

  const [address, setAddress] = createSignal(defaults().address);
  const [username, setUsername] = createSignal(defaults().username);
  const [autoReconnect, setAutoReconnect] = createSignal(defaults().autoReconnect);
  const [saved, setSaved] = createSignal(false);

  createEffect(() => {
    const d = defaults();
    setAddress(d.address);
    setUsername(d.username);
    setAutoReconnect(d.autoReconnect);
  });

  const handleSave = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveDefaultSettings({
      address: address().trim() || "localhost:25565",
      username: username().trim() || "AzaleaBot",
      autoReconnect: autoReconnect(),
    });
    setSaved(true);
    showToast("Default connection profile saved");
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <>
      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">UI Appearance &amp; Theme</h2>
            <span class="panel-badge">live preview</span>
          </div>
          <button
            type="button"
            class="btn-ghost"
            onClick={() => {
              resetUiPrefs();
              showToast("UI preferences reset to defaults", "info");
            }}
          >
            Reset UI Defaults
          </button>
        </div>

        <div class="panel-body">
          <div class="field" style={{ "margin-bottom": "14px" }}>
            <label>Accent Color</label>
            <div style={{ display: "flex", "flex-wrap": "wrap", gap: "8px", "margin-top": "4px" }}>
              <For each={ACCENT_OPTIONS}>
                {(item) => (
                  <button
                    type="button"
                    class={uiPrefs().accent === item.id ? "btn-primary" : "btn-secondary"}
                    onClick={() => updateUiPrefs({ accent: item.id })}
                    style={{ display: "inline-flex", "align-items": "center", gap: "8px" }}
                  >
                    <span
                      style={{
                        width: "10px",
                        height: "10px",
                        "border-radius": "999px",
                        background: item.color,
                        display: "inline-block",
                      }}
                    />
                    <span>{item.label}</span>
                  </button>
                )}
              </For>
            </div>
          </div>

          <div class="builder-grid">
            <ModernSelect
              id="ui-surface"
              label="Surface Theme"
              value={uiPrefs().surface}
              options={[
                { value: "obsidian", label: "Obsidian Dark (Default)" },
                { value: "slate", label: "Midnight Slate" },
                { value: "oled", label: "OLED Pure Black" },
              ]}
              onChange={(val) => updateUiPrefs({ surface: val as SurfacePreset })}
            />

            <ModernSelect
              id="ui-density"
              label="UI Density"
              value={uiPrefs().density}
              options={[
                { value: "compact", label: "Compact (More info)" },
                { value: "comfortable", label: "Comfortable (Default)" },
                { value: "spacious", label: "Spacious" },
              ]}
              onChange={(val) => updateUiPrefs({ density: val as DensityPreset })}
            />

            <ModernSelect
              id="ui-radius"
              label="Corner Style"
              value={uiPrefs().radius}
              options={[
                { value: "sharp", label: "Sharp (3px)" },
                { value: "rounded", label: "Rounded (8px)" },
                { value: "pill", label: "Soft / Pill (14px)" },
              ]}
              onChange={(val) => updateUiPrefs({ radius: val as RadiusPreset })}
            />
          </div>

          <div class="builder-options-row" style={{ "margin-top": "12px" }}>
            <label class="checkbox-label">
              <input
                type="checkbox"
                checked={uiPrefs().compactSidebar}
                onChange={(e) => updateUiPrefs({ compactSidebar: e.currentTarget.checked })}
              />
              Compact Sidebar Width
            </label>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Console &amp; UX Preferences</h2>
            <span class="panel-badge">local</span>
          </div>
        </div>

        <div class="panel-body">
          <div class="builder-grid" style={{ "margin-bottom": "12px" }}>
            <ModernSelect
              id="ux-console-font"
              label="Console Font Size"
              value={String(uiPrefs().consoleFontSize)}
              options={[
                { value: "11", label: "Small (11px)" },
                { value: "12.5", label: "Medium (12.5px)" },
                { value: "14", label: "Large (14px)" },
              ]}
              onChange={(val) => updateUiPrefs({ consoleFontSize: Number(val) || 12.5 })}
            />
          </div>

          <div class="builder-options-row" style={{ display: "flex", "flex-wrap": "wrap", gap: "18px" }}>
            <label class="checkbox-label">
              <input
                type="checkbox"
                checked={uiPrefs().showTimestamps}
                onChange={(e) => updateUiPrefs({ showTimestamps: e.currentTarget.checked })}
              />
              Show Console Timestamps
            </label>

            <label class="checkbox-label">
              <input
                type="checkbox"
                checked={uiPrefs().autoScrollConsole}
                onChange={(e) => updateUiPrefs({ autoScrollConsole: e.currentTarget.checked })}
              />
              Auto-scroll Console Output
            </label>

            <label class="checkbox-label">
              <input
                type="checkbox"
                checked={uiPrefs().showToasts}
                onChange={(e) => updateUiPrefs({ showToasts: e.currentTarget.checked })}
              />
              Show Info / Success Toast Popups
            </label>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Default Connection Profile</h2>
            <span class="panel-badge">sqlite</span>
          </div>
        </div>

        <div class="panel-body">
          <p class="helper-text">
            Set the default server address and fallback username used when no registered account is selected.
          </p>

          <form class="form-grid" onSubmit={handleSave}>
            <div class="field">
              <label for="default-address">Default Server Address</label>
              <input
                id="default-address"
                type="text"
                value={address()}
                onInput={(e) => setAddress(e.currentTarget.value)}
                placeholder="localhost:25565"
              />
            </div>

            <div class="field">
              <label for="default-username">Default Username</label>
              <input
                id="default-username"
                type="text"
                value={username()}
                onInput={(e) => setUsername(e.currentTarget.value)}
                placeholder="AzaleaBot"
              />
            </div>

            <button type="submit" class="btn-primary">
              Save Profile
            </button>
          </form>

          <div class="builder-options-row">
            <label class="checkbox-label">
              <input
                type="checkbox"
                checked={autoReconnect()}
                onChange={(e) => setAutoReconnect(e.currentTarget.checked)}
              />
              Enable Auto-Reconnect on disconnect
            </label>
          </div>

          <Show when={saved()}>
            <div class="status-detail" style={{ color: "var(--accent-bright)" }}>
              Default connection profile saved.
            </div>
          </Show>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Local SQLite Storage</h2>
            <span class="panel-badge">bot.db</span>
          </div>
          <button
            type="button"
            class="btn-ghost"
            onClick={() => {
              clearLogs();
              showToast("Cleared console log history", "info");
            }}
          >
            Clear Log History
          </button>
        </div>

        <div class="panel-body">
          <div class="telemetry-grid">
            <div class="stat-tile">
              <span class="stat-label">Minecraft Items</span>
              <span class="stat-value">{itemCountQuery.data ?? "—"}</span>
            </div>
            <div class="stat-tile">
              <span class="stat-label">Saved Configs</span>
              <span class="stat-value">{savedConfigs().length}</span>
            </div>
            <div class="stat-tile">
              <span class="stat-label">Accounts</span>
              <span class="stat-value">{accounts().length}</span>
            </div>
            <div class="stat-tile">
              <span class="stat-label">Log Entries</span>
              <span class="stat-value">{logs().length}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
