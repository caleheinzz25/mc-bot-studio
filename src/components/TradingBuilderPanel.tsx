import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { showToast } from "../lib/toast";
import type { VillagerTradeRecord } from "../types/bot";
import { ItemPicker } from "./ItemPicker";
import { ModernSelect } from "./ModernSelect";

interface TradingBuilderProps {
  submitLabel: string;
  onSubmitCommand: (command: string) => void;
  embedded?: boolean;
}

type TradeMode = "villager" | "player" | "ah" | "shop";

interface SelectedVillagerTrade {
  key: string;
  inputItem: string;
  inputCount: number;
  outputItem: string;
  outputCount: number;
  label: string;
}

const VILLAGER_PROFESSIONS = [
  { value: "nearest", label: "Nearest Villager", badge: "Any" },
  { value: "librarian", label: "Librarian", badge: "Books / Enchantments" },
  { value: "farmer", label: "Farmer", badge: "Crops / Food" },
  { value: "fletcher", label: "Fletcher", badge: "Sticks / Arrows" },
  { value: "armorer", label: "Armorer", badge: "Armor / Iron" },
  { value: "toolsmith", label: "Toolsmith", badge: "Tools" },
  { value: "weaponsmith", label: "Weaponsmith", badge: "Weapons" },
  { value: "cleric", label: "Cleric", badge: "Pearls / Redstone" },
  { value: "cartographer", label: "Cartographer", badge: "Maps / Panes" },
  { value: "butcher", label: "Butcher", badge: "Meat / Berries" },
  { value: "leatherworker", label: "Leatherworker", badge: "Leather / Saddles" },
  { value: "mason", label: "Mason", badge: "Quartz / Terracotta" },
  { value: "shepherd", label: "Shepherd", badge: "Wool / Dyes" },
  { value: "fisherman", label: "Fisherman", badge: "Fish" },
  { value: "wandering_trader", label: "Wandering Trader", badge: "Rare" },
];

export function TradingBuilderPanel(props: TradingBuilderProps) {
  const [tradeMode, setTradeMode] = createSignal<TradeMode>("villager");
  const [villagerProfession, setVillagerProfession] = createSignal("nearest");
  const [selectedTrades, setSelectedTrades] = createSignal<SelectedVillagerTrade[]>([]);
  const [target, setTarget] = createSignal("");
  const [inputItem, setInputItem] = createSignal("minecraft:emerald");
  const [outputItem, setOutputItem] = createSignal("minecraft:enchanted_book");
  const [qty, setQty] = createSignal("1");
  const [maxPayValue, setMaxPayValue] = createSignal("");
  const [maxPrice, setMaxPrice] = createSignal("1000");
  const [ahAction, setAhAction] = createSignal("search");
  const [coords, setCoords] = createSignal("0 64 0");
  const [autoRestock, setAutoRestock] = createSignal(true);
  const [waitRestock, setWaitRestock] = createSignal(false);
  const [skipMissing, setSkipMissing] = createSignal(true);
  const [autoAccept, setAutoAccept] = createSignal(false);

  const queryClient = useQueryClient();
  const [showCustomTrade, setShowCustomTrade] = createSignal(false);
  const [customInItem, setCustomInItem] = createSignal("minecraft:emerald");
  const [customInQty, setCustomInQty] = createSignal("1");
  const [customOutItem, setCustomOutItem] = createSignal("minecraft:diamond");
  const [customOutQty, setCustomOutQty] = createSignal("1");

  onMount(() => {
    let unlisten: (() => void) | undefined;
    void listen("villager-trades-updated", () => {
      void queryClient.invalidateQueries({ queryKey: ["villager-trades"] });
    }).then((fn) => {
      unlisten = fn;
    });
    onCleanup(() => unlisten?.());
  });

  const villagerTradesQuery = useQuery(() => ({
    queryKey: ["villager-trades", villagerProfession()] as const,
    queryFn: () =>
      invoke<VillagerTradeRecord[]>("db_get_villager_trades", {
        profession: villagerProfession(),
      }),
    staleTime: 1000 * 60 * 5,
  }));

  const addVillagerTrade = (tr: VillagerTradeRecord) => {
    const key = `${tr.inputItem}->${tr.outputItem}`;
    setSelectedTrades((prev) => {
      if (prev.some((t) => t.key === key)) return prev;
      return [
        ...prev,
        {
          key,
          inputItem: tr.inputItem,
          inputCount: tr.inputCount,
          outputItem: tr.outputItem,
          outputCount: tr.outputCount,
          label: tr.label,
        },
      ];
    });
  };

  const removeVillagerTrade = (key: string) => {
    setSelectedTrades((prev) => prev.filter((t) => t.key !== key));
  };

  const applyPreset = (preset: "librarian" | "farmer" | "ah-diamond") => {
    if (preset === "librarian") {
      setTradeMode("villager");
      setVillagerProfession("librarian");
      setSelectedTrades([
        {
          key: "minecraft:emerald->minecraft:enchanted_book",
          inputItem: "minecraft:emerald",
          inputCount: 12,
          outputItem: "minecraft:enchanted_book",
          outputCount: 1,
          label: "12 Emerald -> Enchanted Book",
        },
      ]);
      setQty("1");
    } else if (preset === "farmer") {
      setTradeMode("villager");
      setVillagerProfession("farmer");
      setSelectedTrades([
        {
          key: "minecraft:wheat->minecraft:emerald",
          inputItem: "minecraft:wheat",
          inputCount: 20,
          outputItem: "minecraft:emerald",
          outputCount: 1,
          label: "20 Wheat -> 1 Emerald",
        },
      ]);
      setQty("16");
    } else {
      setTradeMode("ah");
      setAhAction("buy");
      setOutputItem("minecraft:diamond");
      setQty("1");
      setMaxPrice("500");
    }
  };

  const previewCommand = createMemo(() => {
    const m = tradeMode();
    if (m === "villager") {
      const maxPay = Number(maxPayValue().trim());
      const pairs = selectedTrades().map((t) => `${t.inputItem}->${t.outputItem}`);
      const flags = [
        pairs.length > 0 ? `trades=${pairs.join(",")}` : "slot=0",
        `qty=${qty()}`,
        villagerProfession() !== "nearest" ? `villager=${villagerProfession()}` : "",
        skipMissing() ? "missing=skip" : "missing=require",
        maxPay > 0 ? `max_pay=${maxPay} on_exceed=next_villager` : "",
        autoRestock() ? "restock=true" : "",
        waitRestock() ? "wait=true" : "",
      ].filter(Boolean);
      return `#trade villager ${flags.join(" ")}`;
    }
    if (m === "player") {
      const flags = [
        target().trim() || "Player",
        inputItem().trim() ? `offer=${inputItem().trim()}` : "",
        `qty=${qty()}`,
        outputItem().trim() ? `want=${outputItem().trim()}` : "",
        autoAccept() ? "auto_accept=true" : "",
      ].filter(Boolean);
      return `/trade ${flags.join(" ")}`;
    }
    if (m === "ah") {
      const item = outputItem().trim() || target().trim() || "minecraft:diamond";
      return `/ah ${ahAction()} ${item} qty=${qty()} max_price=${maxPrice()}`;
    }
    const item = outputItem().trim() || "minecraft:emerald";
    return `#shop ${ahAction() === "sell" ? "sell" : "buy"} ${item} qty=${qty()} at=${coords().trim() || "0 64 0"}`;
  });

  const submitTrade = () => {
    const cmd = previewCommand();
    props.onSubmitCommand(cmd);
    showToast(`Added trading command: ${cmd}`);
  };

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    submitTrade();
  };

  const tradeModeTabs = (
    <div class="filter-tabs" role="tablist" aria-label="Trade mode">
      <button
        type="button"
        class={tradeMode() === "villager" ? "filter-tab active" : "filter-tab"}
        onClick={() => setTradeMode("villager")}
      >
        Villager
      </button>
      <button
        type="button"
        class={tradeMode() === "player" ? "filter-tab active" : "filter-tab"}
        onClick={() => setTradeMode("player")}
      >
        Player
      </button>
      <button
        type="button"
        class={tradeMode() === "ah" ? "filter-tab active" : "filter-tab"}
        onClick={() => setTradeMode("ah")}
      >
        Auction House
      </button>
      <button
        type="button"
        class={tradeMode() === "shop" ? "filter-tab active" : "filter-tab"}
        onClick={() => setTradeMode("shop")}
      >
        Chest Shop
      </button>
    </div>
  );

  const addCustomVillagerTrade = async () => {
    const inItem = customInItem().trim() || "minecraft:emerald";
    const outItem = customOutItem().trim() || "minecraft:diamond";
    const inCnt = Math.max(1, Number(customInQty()) || 1);
    const outCnt = Math.max(1, Number(customOutQty()) || 1);
    try {
      const saved = await invoke<VillagerTradeRecord>("db_add_villager_trade", {
        profession: villagerProfession(),
        inputItem: inItem,
        inputCount: inCnt,
        outputItem: outItem,
        outputCount: outCnt,
      });
      await queryClient.invalidateQueries({ queryKey: ["villager-trades"] });
      addVillagerTrade(saved);
      setShowCustomTrade(false);
      showToast(`Saved custom trade: ${saved.label}`);
    } catch (err) {
      showToast(`Failed to save trade: ${String(err)}`, "error");
    }
  };

  const innerBody = (
    <>
      <Show when={props.embedded}>{tradeModeTabs}</Show>
      <Show when={!props.embedded}>
        <p class="helper-text">
          Pick a trade mode and select villager trades or search items from the local catalog.
        </p>
      </Show>

        <div class="preset-row">
          <span class="preset-label">Presets:</span>
          <button type="button" class="btn-ghost" onClick={() => applyPreset("librarian")}>
            Librarian Book
          </button>
          <button type="button" class="btn-ghost" onClick={() => applyPreset("farmer")}>
            Farmer Wheat → Emerald
          </button>
          <button type="button" class="btn-ghost" onClick={() => applyPreset("ah-diamond")}>
            AH Buy Diamond
          </button>
        </div>

        <div class="builder-grid">
          <Switch>
            <Match when={tradeMode() === "villager"}>
              <ModernSelect
                id="trd-villager"
                label="Profession / Entity"
                value={villagerProfession()}
                options={VILLAGER_PROFESSIONS}
                searchable
                onChange={setVillagerProfession}
              />

              <div class="field">
                <label for="trd-max-pay">Max Pay Value</label>
                <input
                  id="trd-max-pay"
                  type="number"
                  min="1"
                  max="64"
                  value={maxPayValue()}
                  onInput={(e) => setMaxPayValue(e.currentTarget.value)}
                  placeholder="No limit (skip if >)"
                  title="If villager asks more than this amount, skip and find next villager"
                />
              </div>
            </Match>

            <Match when={tradeMode() === "player"}>
              <div class="field">
                <label for="trd-player">Player Username</label>
                <input
                  id="trd-player"
                  type="text"
                  value={target()}
                  onInput={(e) => setTarget(e.currentTarget.value)}
                  placeholder="Steve"
                />
              </div>
              <ItemPicker
                id="trd-offer"
                label="Offer Item"
                value={inputItem()}
                onChange={setInputItem}
              />
              <ItemPicker
                id="trd-want"
                label="Request Item"
                value={outputItem()}
                onChange={setOutputItem}
              />
            </Match>

            <Match when={tradeMode() === "ah"}>
              <ModernSelect
                id="trd-ah-act"
                label="AH Action"
                value={ahAction()}
                options={[
                  { value: "search", label: "Search" },
                  { value: "buy", label: "Buy Lowest" },
                  { value: "sell", label: "List / Sell" },
                  { value: "bid", label: "Place Bid" },
                ]}
                onChange={setAhAction}
              />
              <ItemPicker
                id="trd-ah-item"
                label="Item"
                value={outputItem()}
                onChange={setOutputItem}
              />
              <div class="field">
                <label for="trd-ah-price">Price / Max Price</label>
                <input
                  id="trd-ah-price"
                  type="number"
                  min="0"
                  value={maxPrice()}
                  onInput={(e) => setMaxPrice(e.currentTarget.value)}
                />
              </div>
            </Match>

            <Match when={tradeMode() === "shop"}>
              <ModernSelect
                id="trd-shop-act"
                label="Shop Action"
                value={ahAction()}
                options={[
                  { value: "buy", label: "Buy from Sign" },
                  { value: "sell", label: "Sell to Sign" },
                ]}
                onChange={setAhAction}
              />
              <ItemPicker
                id="trd-shop-item"
                label="Item"
                value={outputItem()}
                onChange={setOutputItem}
              />
              <div class="field">
                <label for="trd-shop-coords">Sign Coords (X Y Z)</label>
                <input
                  id="trd-shop-coords"
                  type="text"
                  value={coords()}
                  onInput={(e) => setCoords(e.currentTarget.value)}
                  placeholder="100 64 -200"
                />
              </div>
            </Match>
          </Switch>

          <div class="field">
            <label for="trd-qty">Quantity / Trades</label>
            <input
              id="trd-qty"
              type="number"
              min="1"
              value={qty()}
              onInput={(e) => setQty(e.currentTarget.value)}
            />
          </div>
        </div>

        <Show when={tradeMode() === "villager"}>
          <div style={{ display: "grid", "grid-template-columns": "minmax(0, 1fr) auto", gap: "10px", "align-items": "end" }}>
            <ModernSelect
              id="trd-job-select"
              label="Add Job Trade"
              value=""
              placeholder="Search & add trade..."
              searchable
              options={(villagerTradesQuery.data ?? []).map((tr) => ({
                value: String(tr.id),
                label: tr.label,
                badge: `Lv.${tr.level} · Slot ${tr.slot}`,
                description:
                  villagerProfession() === "nearest" ? tr.profession : undefined,
                keywords: `${tr.inputItem} ${tr.outputItem} ${tr.profession}`,
              }))}
              onChange={(val) => {
                const found = (villagerTradesQuery.data ?? []).find(
                  (tr) => String(tr.id) === val,
                );
                if (found) addVillagerTrade(found);
              }}
            />

            <button
              type="button"
              class="btn-ghost"
              style={{ height: "38px" }}
              onClick={() => setShowCustomTrade((v) => !v)}
            >
              {showCustomTrade() ? "Close Custom" : "+ Custom Trade"}
            </button>
          </div>

          <Show when={showCustomTrade()}>
            <div
              class="builder-grid"
              style={{
                padding: "10px",
                border: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
                "border-radius": "8px",
                background: "rgba(255,255,255,0.02)",
              }}
            >
              <ItemPicker
                id="trd-custom-in"
                label="Pay Item"
                value={customInItem()}
                onChange={setCustomInItem}
              />
              <div class="field">
                <label for="trd-custom-in-qty">Pay Qty</label>
                <input
                  id="trd-custom-in-qty"
                  type="number"
                  min="1"
                  value={customInQty()}
                  onInput={(e) => setCustomInQty(e.currentTarget.value)}
                />
              </div>
              <ItemPicker
                id="trd-custom-out"
                label="Receive Item"
                value={customOutItem()}
                onChange={setCustomOutItem}
              />
              <div class="field">
                <label for="trd-custom-out-qty">Receive Qty</label>
                <input
                  id="trd-custom-out-qty"
                  type="number"
                  min="1"
                  value={customOutQty()}
                  onInput={(e) => setCustomOutQty(e.currentTarget.value)}
                />
              </div>
              <button
                type="button"
                class="btn-primary"
                style={{ height: "38px" }}
                onClick={() => void addCustomVillagerTrade()}
              >
                Save &amp; Add Trade
              </button>
            </div>
          </Show>

          <Show when={selectedTrades().length > 0}>
            <div class="order-list" style={{ "margin-top": "0" }}>
              <For each={selectedTrades()}>
                {(tr, idx) => (
                  <div class="order-list-item">
                    <span class="order-list-num">#{idx() + 1}</span>
                    <span class="order-chip TRADE">
                      PAY {tr.inputCount}x {tr.inputItem}
                    </span>
                    <span class="order-list-num" style={{ "min-width": "auto" }}>→</span>
                    <span class="order-chip ACTION">
                      BUY {tr.outputCount}x {tr.outputItem}
                    </span>
                    <span class="order-list-cmd" />
                    <button
                      type="button"
                      class="btn-danger"
                      style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                      onClick={() => removeVillagerTrade(tr.key)}
                      aria-label={`Remove ${tr.label}`}
                    >
                      ×
                    </button>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </Show>

        <div class="builder-options-row">
          <Switch>
            <Match when={tradeMode() === "villager"}>
              <label class="checkbox-label">
                <input
                  type="checkbox"
                  checked={skipMissing()}
                  onChange={(e) => setSkipMissing(e.currentTarget.checked)}
                />
                Skip missing trades &amp; buy available
              </label>
              <label class="checkbox-label">
                <input
                  type="checkbox"
                  checked={autoRestock()}
                  onChange={(e) => setAutoRestock(e.currentTarget.checked)}
                />
                Auto-restock from chest
              </label>
              <label class="checkbox-label">
                <input
                  type="checkbox"
                  checked={waitRestock()}
                  onChange={(e) => setWaitRestock(e.currentTarget.checked)}
                />
                Wait if villager locked
              </label>
            </Match>
            <Match when={tradeMode() === "player"}>
              <label class="checkbox-label">
                <input
                  type="checkbox"
                  checked={autoAccept()}
                  onChange={(e) => setAutoAccept(e.currentTarget.checked)}
                />
                Auto-accept matching request
              </label>
            </Match>
          </Switch>
        </div>

        <div class="preview-bar">
          <span class="preview-code">{previewCommand()}</span>
          <button
            type={props.embedded ? "button" : "submit"}
            class="btn-primary"
            onClick={props.embedded ? submitTrade : undefined}
          >
            {props.submitLabel}
          </button>
        </div>
    </>
  );

  if (props.embedded) {
    return <div style={{ display: "flex", "flex-direction": "column", gap: "12px" }}>{innerBody}</div>;
  }

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Trading</h2>
          <span class="panel-badge">sqlite item catalog</span>
        </div>
        {tradeModeTabs}
      </div>
      <form class="panel-body" onSubmit={handleSubmit}>
        {innerBody}
      </form>
    </section>
  );
}
