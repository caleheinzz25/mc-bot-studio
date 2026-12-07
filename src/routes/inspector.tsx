import { createFileRoute } from "@tanstack/solid-router";
import { invoke } from "@tauri-apps/api/core";
import { For, Match, Show, Switch, createEffect, createSignal, onCleanup } from "solid-js";
import { ModernSelect } from "../components/ModernSelect";
import { getCurrentBotId, sendChat, useAllBotStatuses } from "../lib/bot";
import { showToast } from "../lib/toast";

export const Route = createFileRoute("/inspector")({
  component: InspectorPage,
});

interface BotInventorySnapshot {
  items: Record<string, number>;
  emptySlots: number;
}

interface InventorySlotInfo {
  itemId?: string | null;
  count: number;
  damage?: number | null;
  maxDamage?: number | null;
}

interface BotInventoryGrid {
  armor: InventorySlotInfo[];
  offhand: InventorySlotInfo;
  main: InventorySlotInfo[];
  hotbar: InventorySlotInfo[];
  selectedHotbarSlot: number;
}

interface BotVitalsSnapshot {
  health?: number | null;
  food?: number | null;
  xpLevel?: number | null;
  minDurability?: number | null;
  x?: number | null;
  y?: number | null;
  z?: number | null;
}

interface VillagerTradeRecord {
  id: number;
  profession: string;
  level: number;
  slot: number;
  inputItem: string;
  inputCount: number;
  outputItem: string;
  outputCount: number;
  label: string;
}

const PROFESSIONS = [
  "toolsmith",
  "armorer",
  "weaponsmith",
  "librarian",
  "farmer",
  "fletcher",
  "cleric",
  "cartographer",
  "mason",
  "butcher",
  "leatherworker",
  "shepherd",
  "fisherman",
  "wandering_trader",
];

function InspectorPage() {
  const allStatuses = useAllBotStatuses();

  const connectedSessions = () =>
    Object.entries(allStatuses())
      .filter(([, st]) => st?.connected)
      .map(([id, st]) => ({
        id,
        label: `${st.username ?? id} @ ${st.address ?? "server"}`,
      }));

  const [selectedBotId, setSelectedBotId] = createSignal(getCurrentBotId());
  const [activeTab, setActiveTab] = createSignal<"live" | "trades">("live");
  const [autoRefresh, setAutoRefresh] = createSignal(true);
  const [inventory, setInventory] = createSignal<BotInventorySnapshot | null>(null);
  const [invGrid, setInvGrid] = createSignal<BotInventoryGrid | null>(null);
  const [invView, setInvView] = createSignal<"grid" | "list">("grid");
  const [selectedSlot, setSelectedSlot] = createSignal<{
    label: string;
    slotIndex: number;
    slot: InventorySlotInfo;
    hotbarIndex?: number;
  } | null>(null);
  const [movingFrom, setMovingFrom] = createSignal<{
    label: string;
    slotIndex: number;
  } | null>(null);
  const [vitals, setVitals] = createSignal<BotVitalsSnapshot | null>(null);
  const [loadingBot, setLoadingBot] = createSignal(false);
  const [invFilter, setInvFilter] = createSignal("");

  const [profession, setProfession] = createSignal("toolsmith");
  const [trades, setTrades] = createSignal<VillagerTradeRecord[]>([]);
  const [tradeFilter, setTradeFilter] = createSignal("");
  const [showAddTrade, setShowAddTrade] = createSignal(false);
  const [newInputItem, setNewInputItem] = createSignal("minecraft:emerald");
  const [newInputCount, setNewInputCount] = createSignal("1");
  const [newOutputItem, setNewOutputItem] = createSignal("minecraft:diamond_pickaxe");
  const [newOutputCount, setNewOutputCount] = createSignal("1");

  // Keep selectedBotId synced to an online bot when available
  createEffect(() => {
    const online = connectedSessions();
    if (online.length > 0 && !online.some((b) => b.id === selectedBotId())) {
      setSelectedBotId(online[0].id);
    }
  });

  const isSelectedConnected = () => Boolean(allStatuses()[selectedBotId()]?.connected);

  const refreshBotState = async () => {
    const botId = selectedBotId();
    if (!allStatuses()[botId]?.connected) {
      setInventory(null);
      setInvGrid(null);
      setVitals(null);
      return;
    }
    setLoadingBot(true);
    try {
      const [inv, grid, vit] = await Promise.all([
        invoke<BotInventorySnapshot | null>("get_bot_inventory", { accountId: botId }),
        invoke<BotInventoryGrid | null>("get_bot_inventory_grid", { accountId: botId }),
        invoke<BotVitalsSnapshot | null>("get_bot_vitals", { accountId: botId }),
      ]);
      setInventory(inv);
      setInvGrid(grid);
      setVitals(vit);
    } finally {
      setLoadingBot(false);
    }
  };

  const loadTrades = async (prof: string) => {
    try {
      const rows = await invoke<VillagerTradeRecord[]>("db_get_villager_trades", {
        profession: prof,
      });
      setTrades(rows);
    } catch {
      setTrades([]);
    }
  };

  createEffect(() => {
    void selectedBotId();
    void allStatuses();
    void refreshBotState();
  });

  createEffect(() => {
    if (!autoRefresh()) return;
    const timer = window.setInterval(() => {
      if (isSelectedConnected()) {
        void refreshBotState();
      }
    }, 2000);
    onCleanup(() => window.clearInterval(timer));
  });

  createEffect(() => {
    void loadTrades(profession());
  });

  const filteredItems = () => {
    const inv = inventory();
    if (!inv) return [];
    const q = invFilter().trim().toLowerCase();
    return Object.entries(inv.items)
      .filter(([id]) => !q || id.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };

  const filteredTrades = () => {
    const q = tradeFilter().trim().toLowerCase();
    if (!q) return trades();
    return trades().filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.inputItem.toLowerCase().includes(q) ||
        t.outputItem.toLowerCase().includes(q),
    );
  };

  const formatCoords = () => {
    const v = vitals();
    if (typeof v?.x !== "number" || typeof v?.y !== "number" || typeof v?.z !== "number") {
      return "—";
    }
    return `${Math.round(v.x)} ${Math.round(v.y)} ${Math.round(v.z)}`;
  };

  const runQuickInvAction = async (cmd: string, label: string) => {
    try {
      await sendChat(cmd, selectedBotId());
      showToast(label);
      setTimeout(() => void refreshBotState(), 250);
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleAddTrade = async (e: SubmitEvent) => {
    e.preventDefault();
    try {
      await invoke("db_add_villager_trade", {
        profession: profession(),
        inputItem: newInputItem().trim() || "minecraft:emerald",
        inputCount: Math.max(1, Number(newInputCount()) || 1),
        outputItem: newOutputItem().trim() || "minecraft:diamond_pickaxe",
        outputCount: Math.max(1, Number(newOutputCount()) || 1),
      });
      showToast("Added villager trade to catalog");
      setShowAddTrade(false);
      await loadTrades(profession());
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleDeleteTrade = async (id: number) => {
    try {
      await invoke("db_delete_villager_trade", { id });
      showToast("Removed trade from catalog", "info");
      await loadTrades(profession());
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const shortItemName = (id: string) =>
    id
      .replace(/^minecraft:/, "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const durabilityRatio = (slot: InventorySlotInfo) => {
    if (!slot.maxDamage || slot.maxDamage <= 0) return null;
    const dmg = slot.damage ?? 0;
    return Math.max(0, Math.min(1, (slot.maxDamage - dmg) / slot.maxDamage));
  };

  const handleSlotClick = async (
    slot: InventorySlotInfo,
    slotIndex: number,
    label: string,
    hotbarIndex?: number,
  ) => {
    const moving = movingFrom();
    if (moving) {
      if (moving.slotIndex === slotIndex) {
        setMovingFrom(null);
        return;
      }
      try {
        await invoke("move_bot_inventory_slot", {
          accountId: selectedBotId(),
          fromSlot: moving.slotIndex,
          toSlot: slotIndex,
        });
        showToast(`Moved ${moving.label} -> ${label}`);
        setMovingFrom(null);
        setSelectedSlot({ label, slotIndex, slot, hotbarIndex });
        setTimeout(() => void refreshBotState(), 250);
      } catch (err) {
        showToast(String(err), "error");
        setMovingFrom(null);
      }
      return;
    }
    setSelectedSlot({ label, slotIndex, slot, hotbarIndex });
  };

  const renderSlotButton = (
    slot: InventorySlotInfo,
    slotIndex: number,
    label: string,
    opts?: { hotbarIndex?: number; selectedHotbar?: boolean; hint?: string },
  ) => {
    const itemId = slot.itemId ?? null;
    const ratio = durabilityRatio(slot);
    const durColor =
      ratio === null ? "" : ratio > 0.5 ? "var(--accent-bright)" : ratio > 0.2 ? "var(--warning)" : "var(--danger)";
    const tooltip = itemId
      ? `${label}: ${itemId} x${slot.count}${
          slot.maxDamage ? ` (${slot.maxDamage - (slot.damage ?? 0)}/${slot.maxDamage})` : ""
        }`
      : `${label}: Empty`;
    const isInspected = selectedSlot()?.slotIndex === slotIndex;
    const isMovingSource = movingFrom()?.slotIndex === slotIndex;
    return (
      <button
        type="button"
        title={tooltip}
        class={[
          "mc-slot",
          !itemId ? "empty" : "",
          opts?.selectedHotbar ? "selected-hotbar" : "",
          isInspected || isMovingSource ? "active-inspect" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={() => void handleSlotClick(slot, slotIndex, label, opts?.hotbarIndex)}
      >
        <Show
          when={itemId}
          fallback={<span class="mc-slot-hint">{opts?.hint ?? ""}</span>}
        >
          {(id) => <span class="mc-slot-name">{shortItemName(id())}</span>}
        </Show>
        <Show when={itemId && slot.count > 1}>
          <span class="mc-slot-count">{slot.count}</span>
        </Show>
        <Show when={ratio !== null}>
          <div class="mc-slot-dur-track">
            <div
              class="mc-slot-dur-fill"
              style={{ width: `${Math.round((ratio ?? 0) * 100)}%`, background: durColor }}
            />
          </div>
        </Show>
      </button>
    );
  };

  const copyText = async (text: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(toastMsg, "info");
    } catch {
      showToast("Clipboard unavailable", "error");
    }
  };

  return (
    <>
      <div class="page-tabs" role="tablist" aria-label="Inspector sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab() === "live"}
          class={activeTab() === "live" ? "page-tab active" : "page-tab"}
          onClick={() => setActiveTab("live")}
        >
          <span>Live Vitals &amp; Inventory</span>
          <span class="panel-badge">{connectedSessions().length} online</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab() === "trades"}
          class={activeTab() === "trades" ? "page-tab active" : "page-tab"}
          onClick={() => setActiveTab("trades")}
        >
          <span>Villager Trade Catalog</span>
          <span class="panel-badge">{trades().length}</span>
        </button>
      </div>

      <Switch>
        <Match when={activeTab() === "live"}>
          <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Live Bot Vitals &amp; Inventory</h2>
            <span class="panel-badge">
              {connectedSessions().length} online
            </span>
          </div>

          <div class="console-controls">
            <label class="checkbox-label" style={{ "margin-right": "6px" }}>
              <input
                type="checkbox"
                checked={autoRefresh()}
                onChange={(e) => setAutoRefresh(e.currentTarget.checked)}
              />
              Auto-refresh (2s)
            </label>
            <button
              type="button"
              class="btn-secondary"
              disabled={!isSelectedConnected() || loadingBot()}
              onClick={() => void refreshBotState()}
            >
              {loadingBot() ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div class="panel-body">
          <Show
            when={connectedSessions().length > 0}
            fallback={
              <p class="helper-text">
                No bots connected. Connect one or more bots on Dashboard to inspect them one by one.
              </p>
            }
          >
            <div style={{ display: "flex", "flex-wrap": "wrap", gap: "8px", "align-items": "center" }}>
              <span class="stat-label" style={{ "margin-right": "4px" }}>Select Bot:</span>
              <For each={connectedSessions()}>
                {(bot) => (
                  <button
                    type="button"
                    class={selectedBotId() === bot.id ? "btn-primary" : "btn-secondary"}
                    onClick={() => setSelectedBotId(bot.id)}
                  >
                    {bot.label}
                  </button>
                )}
              </For>
            </div>

            <div class="telemetry-grid">
              <div class="stat-tile">
                <span class="stat-label">Health</span>
                <span class="stat-value">
                  {typeof vitals()?.health === "number" ? `${vitals()!.health!.toFixed(1)} / 20` : "—"}
                </span>
              </div>
              <div class="stat-tile">
                <span class="stat-label">Hunger</span>
                <span class="stat-value">
                  {typeof vitals()?.food === "number" ? `${vitals()!.food} / 20` : "—"}
                </span>
              </div>
              <div class="stat-tile">
                <span class="stat-label">XP Level</span>
                <span class="stat-value">
                  {typeof vitals()?.xpLevel === "number" ? vitals()!.xpLevel : "—"}
                </span>
              </div>
              <div class="stat-tile">
                <span class="stat-label">Empty Slots</span>
                <span class="stat-value">{inventory()?.emptySlots ?? "—"}</span>
              </div>
              <div class="stat-tile">
                <span class="stat-label">Min Durability</span>
                <span class="stat-value">
                  {typeof vitals()?.minDurability === "number" ? vitals()!.minDurability : "—"}
                </span>
              </div>
              <div class="stat-tile">
                <span class="stat-label">Position (X Y Z)</span>
                <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                  <span class="stat-value" style={{ "font-size": "15px" }}>
                    {formatCoords()}
                  </span>
                  <Show when={formatCoords() !== "—"}>
                    <button
                      type="button"
                      class="btn-ghost"
                      style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                      onClick={() => void copyText(formatCoords(), "Copied coordinates")}
                    >
                      Copy
                    </button>
                  </Show>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", "flex-wrap": "wrap", gap: "12px", "align-items": "end" }}>
              <div class="field" style={{ flex: "1", "min-width": "220px" }}>
                <label for="inspector-inv-filter">Filter Inventory Items</label>
                <input
                  id="inspector-inv-filter"
                  type="search"
                  value={invFilter()}
                  onInput={(e) => setInvFilter(e.currentTarget.value)}
                  placeholder="Search item id (e.g. emerald, diamond_pickaxe)..."
                />
              </div>
              <div class="filter-tabs" role="tablist" aria-label="Inventory view mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={invView() === "grid"}
                  class={invView() === "grid" ? "filter-tab active" : "filter-tab"}
                  onClick={() => setInvView("grid")}
                >
                  Grid (Minecraft)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={invView() === "list"}
                  class={invView() === "list" ? "filter-tab active" : "filter-tab"}
                  onClick={() => setInvView("list")}
                >
                  List
                </button>
              </div>
            </div>

            <Show when={invView() === "grid" && invGrid()}>
              {(grid) => {
                const armorLabels = ["Helmet", "Chestplate", "Leggings", "Boots"];
                return (
                  <div class="mc-inv-shell">
                    <div class="mc-inv-top-row">
                      <div class="mc-inv-group">
                        <span class="mc-inv-group-label">Armor</span>
                        <div class="mc-inv-grid-4">
                          <For each={grid().armor}>
                            {(slot, idx) =>
                              renderSlotButton(slot, 5 + idx(), armorLabels[idx()] ?? `Armor ${idx() + 1}`, {
                                hint: armorLabels[idx()]?.slice(0, 4),
                              })
                            }
                          </For>
                        </div>
                      </div>
                      <div class="mc-inv-group">
                        <span class="mc-inv-group-label">Offhand</span>
                        <div style={{ width: "76px" }}>
                          {renderSlotButton(grid().offhand, 45, "Offhand", { hint: "Off" })}
                        </div>
                      </div>
                    </div>

                    <div class="mc-inv-group">
                      <span class="mc-inv-group-label">Main Inventory (3x9)</span>
                      <div class="mc-inv-grid-9">
                        <For each={grid().main}>
                          {(slot, idx) => renderSlotButton(slot, 9 + idx(), `Slot ${idx() + 9}`)}
                        </For>
                      </div>
                    </div>

                    <div class="mc-inv-group">
                      <span class="mc-inv-group-label">
                        Hotbar (Active: #{grid().selectedHotbarSlot + 1})
                      </span>
                      <div class="mc-inv-grid-9">
                        <For each={grid().hotbar}>
                          {(slot, idx) =>
                            renderSlotButton(slot, 36 + idx(), `Hotbar #${idx() + 1}`, {
                              hotbarIndex: idx(),
                              selectedHotbar: grid().selectedHotbarSlot === idx(),
                              hint: `#${idx() + 1}`,
                            })
                          }
                        </For>
                      </div>
                    </div>

                    <Show when={movingFrom()}>
                      {(mv) => (
                        <div class="inspector-row" style={{ "border-color": "var(--accent)" }}>
                          <div class="inspector-row-main">
                            <span class="panel-badge">Moving</span>
                            <span class="inspector-row-title">
                              Click destination slot to move/swap from {mv().label}
                            </span>
                          </div>
                          <button
                            type="button"
                            class="btn-ghost"
                            onClick={() => setMovingFrom(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </Show>

                    <Show when={selectedSlot()}>
                      {(sel) => (
                        <div class="inspector-row">
                          <div class="inspector-row-main">
                            <span class="panel-badge">{sel().label}</span>
                            <span class="inspector-row-title">
                              {sel().slot.itemId ?? "Empty slot"}
                            </span>
                            <Show when={sel().slot.itemId}>
                              <span class="panel-badge">x{sel().slot.count}</span>
                            </Show>
                            <Show when={sel().slot.maxDamage}>
                              <span class="inspector-row-sub">
                                Durability: {sel().slot.maxDamage! - (sel().slot.damage ?? 0)} /{" "}
                                {sel().slot.maxDamage}
                              </span>
                            </Show>
                          </div>
                          <div class="inspector-row-actions">
                            <Show when={typeof sel().hotbarIndex === "number"}>
                              <button
                                type="button"
                                class="btn-secondary"
                                onClick={() =>
                                  void runQuickInvAction(
                                    `#slot ${sel().hotbarIndex! + 1}`,
                                    `Selected hotbar #${sel().hotbarIndex! + 1}`,
                                  )
                                }
                              >
                                Select #{sel().hotbarIndex! + 1}
                              </button>
                            </Show>
                            <Show when={sel().slot.itemId}>
                              {(itemId) => (
                                <>
                                  <button
                                    type="button"
                                    class="btn-secondary"
                                    onClick={() =>
                                      setMovingFrom({
                                        label: sel().label,
                                        slotIndex: sel().slotIndex,
                                      })
                                    }
                                  >
                                    Move / Swap
                                  </button>
                                  <button
                                    type="button"
                                    class="btn-secondary"
                                    onClick={() =>
                                      void runQuickInvAction(
                                        `#equip ${itemId()}`,
                                        `Equipped ${itemId()}`,
                                      )
                                    }
                                  >
                                    Equip
                                  </button>
                                  <button
                                    type="button"
                                    class="btn-secondary"
                                    onClick={() =>
                                      void runQuickInvAction(
                                        `#use ${itemId()} hand=main`,
                                        `Used ${itemId()}`,
                                      )
                                    }
                                  >
                                    Use
                                  </button>
                                  <button
                                    type="button"
                                    class="btn-secondary"
                                    onClick={() =>
                                      void runQuickInvAction(`#eat ${itemId()}`, `Ate ${itemId()}`)
                                    }
                                  >
                                    Eat
                                  </button>
                                  <button
                                    type="button"
                                    class="btn-ghost"
                                    onClick={() =>
                                      void runQuickInvAction(
                                        `#drop ${itemId()} qty=1`,
                                        `Dropped 1 ${itemId()}`,
                                      )
                                    }
                                  >
                                    Drop 1
                                  </button>
                                  <button
                                    type="button"
                                    class="btn-danger"
                                    onClick={() =>
                                      void runQuickInvAction(
                                        `#drop ${itemId()} all`,
                                        `Dropped all ${itemId()}`,
                                      )
                                    }
                                  >
                                    Drop All
                                  </button>
                                </>
                              )}
                            </Show>
                          </div>
                        </div>
                      )}
                    </Show>
                  </div>
                );
              }}
            </Show>

            <Show when={invView() === "list"}>
              <Show
                when={filteredItems().length > 0}
                fallback={<p class="helper-text">Inventory is empty or no items match filter.</p>}
              >
                <div class="inspector-list">
                  <For each={filteredItems()}>
                    {([itemId, count]) => (
                      <div class="inspector-row">
                        <div class="inspector-row-main">
                          <span class="panel-badge">x{count}</span>
                          <span class="inspector-row-title">{itemId}</span>
                        </div>
                        <div class="inspector-row-actions">
                          <button
                            type="button"
                            class="btn-secondary"
                            onClick={() =>
                              void runQuickInvAction(`#equip ${itemId}`, `Equipped ${itemId}`)
                            }
                          >
                            Equip
                          </button>
                          <button
                            type="button"
                            class="btn-ghost"
                            onClick={() =>
                              void runQuickInvAction(`#drop ${itemId} qty=1`, `Dropped 1 ${itemId}`)
                            }
                          >
                            Drop 1
                          </button>
                          <button
                            type="button"
                            class="btn-danger"
                            onClick={() =>
                              void runQuickInvAction(`#drop ${itemId} all`, `Dropped all ${itemId}`)
                            }
                          >
                            Drop All
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </Show>
        </div>
      </section>
        </Match>

        <Match when={activeTab() === "trades"}>
          <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Villager Trade Catalog</h2>
            <span class="panel-badge">{filteredTrades().length} offers</span>
          </div>
          <button
            type="button"
            class="btn-secondary"
            onClick={() => setShowAddTrade((v) => !v)}
          >
            {showAddTrade() ? "Cancel" : "+ Add Custom Offer"}
          </button>
        </div>

        <div class="panel-body">
          <Show when={showAddTrade()}>
            <form
              class="builder-grid"
              style={{
                padding: "12px",
                background: "var(--bg-elevated)",
                border: "1px solid var(--border)",
                "border-radius": "var(--ui-radius)",
              }}
              onSubmit={handleAddTrade}
            >
              <div class="field">
                <label for="new-trade-in">Input Item</label>
                <input
                  id="new-trade-in"
                  type="text"
                  value={newInputItem()}
                  onInput={(e) => setNewInputItem(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="new-trade-in-cnt">Input Qty</label>
                <input
                  id="new-trade-in-cnt"
                  type="number"
                  min="1"
                  value={newInputCount()}
                  onInput={(e) => setNewInputCount(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="new-trade-out">Output Item</label>
                <input
                  id="new-trade-out"
                  type="text"
                  value={newOutputItem()}
                  onInput={(e) => setNewOutputItem(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="new-trade-out-cnt">Output Qty</label>
                <input
                  id="new-trade-out-cnt"
                  type="number"
                  min="1"
                  value={newOutputCount()}
                  onInput={(e) => setNewOutputCount(e.currentTarget.value)}
                />
              </div>
              <div style={{ display: "flex", "align-items": "end" }}>
                <button type="submit" class="btn-primary">
                  Save Offer
                </button>
              </div>
            </form>
          </Show>

          <div class="builder-grid">
            <ModernSelect
              id="inspector-prof"
              label="Profession"
              value={profession()}
              options={PROFESSIONS.map((p) => ({ value: p, label: p }))}
              onChange={setProfession}
            />
            <div class="field">
              <label for="inspector-trade-filter">Filter Item / Label</label>
              <input
                id="inspector-trade-filter"
                type="search"
                value={tradeFilter()}
                onInput={(e) => setTradeFilter(e.currentTarget.value)}
                placeholder="e.g. diamond_pickaxe or emerald"
              />
            </div>
          </div>

          <Show
            when={filteredTrades().length > 0}
            fallback={<p class="helper-text">No recorded trades for this profession yet.</p>}
          >
            <div class="inspector-list">
              <For each={filteredTrades()}>
                {(t) => {
                  const cmd = `#trade villager trades=${t.inputItem}->${t.outputItem} qty=10 villager=${t.profession} missing=skip max_pay=${t.inputCount} on_exceed=next_villager restock=true`;
                  return (
                    <div class="inspector-row">
                      <div class="inspector-row-main">
                        <span class="panel-badge">Slot {t.slot}</span>
                        <span class="inspector-row-title">{t.label}</span>
                        <span class="inspector-row-sub">
                          {t.inputItem} ({t.inputCount}) -&gt; {t.outputItem} ({t.outputCount})
                        </span>
                      </div>
                      <div class="inspector-row-actions">
                        <button
                          type="button"
                          class="btn-secondary"
                          onClick={() => void copyText(cmd, "Copied #trade command")}
                        >
                          Copy #trade
                        </button>
                        <button
                          type="button"
                          class="btn-danger"
                          onClick={() => void handleDeleteTrade(t.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </section>
        </Match>
      </Switch>
    </>
  );
}
