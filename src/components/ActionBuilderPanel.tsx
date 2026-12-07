import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";
import { showToast } from "../lib/toast";
import { ItemPicker } from "./ItemPicker";
import { ModernSelect } from "./ModernSelect";
import { TradingBuilderPanel } from "./TradingBuilderPanel";

interface ActionBuilderProps {
  submitLabel: string;
  onSubmitCommand: (command: string, delayMs: number) => void;
}

type ActionKind =
  | "goto"
  | "trade"
  | "interact"
  | "mine"
  | "drop"
  | "use"
  | "eat"
  | "equip"
  | "slot"
  | "look"
  | "jump"
  | "sneak"
  | "chest_deposit"
  | "chest_withdraw"
  | "disconnect"
  | "reconnect"
  | "stop_sequence"
  | "activate_config"
  | "wait"
  | "chat";

export function ActionBuilderPanel(props: ActionBuilderProps) {
  const [actionType, setActionType] = createSignal<ActionKind>("goto");
  const [coords, setCoords] = createSignal("0 64 0");
  const [item, setItem] = createSignal("minecraft:cooked_beef");
  const [qty, setQty] = createSignal("1");
  const [hand, setHand] = createSignal("main");
  const [tool, setTool] = createSignal("auto");
  const [yaw, setYaw] = createSignal("0");
  const [pitch, setPitch] = createSignal("0");
  const [hotbarSlot, setHotbarSlot] = createSignal("1");
  const [sneakOn, setSneakOn] = createSignal("on");
  const [configName, setConfigName] = createSignal("");
  const [chestTargetMode, setChestTargetMode] = createSignal<"nearest" | "current" | "coords">("nearest");
  const [chestCoords, setChestCoords] = createSignal("");
  const [chestAll, setChestAll] = createSignal(false);
  const [rawChat, setRawChat] = createSignal("/spawn");
  const [delayMs, setDelayMs] = createSignal("1000");
  const [sprint, setSprint] = createSignal(true);
  const [dropAll, setDropAll] = createSignal(false);

  const presets = [
    {
      label: "Go to Spawn",
      run: () => {
        setActionType("chat");
        setRawChat("/spawn");
        setDelayMs("1500");
      },
    },
    {
      label: "Eat Food",
      run: () => {
        setActionType("use");
        setItem("minecraft:cooked_beef");
        setHand("main");
        setDelayMs("1800");
      },
    },
    {
      label: "Drop Cobblestone",
      run: () => {
        setActionType("drop");
        setItem("minecraft:cobblestone");
        setDropAll(true);
        setDelayMs("500");
      },
    },
    {
      label: "Wait 2s",
      run: () => {
        setActionType("wait");
        setDelayMs("2000");
      },
    },
  ];

  const previewCommand = createMemo(() => {
    switch (actionType()) {
      case "goto":
        return `#goto ${coords().trim() || "0 64 0"}${sprint() ? " sprint=true" : ""}`;
      case "trade":
        return "#trade";
      case "interact":
        return `#interact ${coords().trim() || "nearest"} hand=${hand()}`;
      case "mine":
        return `#mine ${item().trim() || "minecraft:stone"} qty=${qty()} tool=${tool()}`;
      case "drop":
        return `#drop ${item().trim() || "minecraft:cobblestone"} ${dropAll() ? "all" : `qty=${qty()}`}`;
      case "use":
        return `#use ${item().trim() || "minecraft:cooked_beef"} hand=${hand()}`;
      case "eat":
        return item().trim() ? `#eat ${item().trim()}` : "#eat";
      case "equip":
        return `#equip ${item().trim() || "minecraft:diamond_sword"}`;
      case "slot":
        return `#slot ${hotbarSlot().trim() || "1"}`;
      case "look":
        return `#look yaw=${yaw()} pitch=${pitch()}`;
      case "jump":
        return "#jump";
      case "sneak":
        return `#sneak ${sneakOn()}`;
      case "chest_deposit": {
        const target =
          chestTargetMode() === "current"
            ? "current"
            : chestTargetMode() === "coords"
              ? chestCoords().trim() || "nearest"
              : "nearest";
        return `#chest_deposit ${target} ${chestAll() ? "all" : item().trim() || "minecraft:cobblestone"}`;
      }
      case "chest_withdraw": {
        const target =
          chestTargetMode() === "current"
            ? "current"
            : chestTargetMode() === "coords"
              ? chestCoords().trim() || "nearest"
              : "nearest";
        return `#chest_withdraw ${target} ${chestAll() ? "all" : item().trim() || "minecraft:emerald"}`;
      }
      case "disconnect":
        return "#disconnect";
      case "reconnect":
        return "#reconnect";
      case "stop_sequence":
        return "#stop_sequence";
      case "activate_config":
        return `#activate_config ${configName().trim() || "default"}`;
      case "wait":
        return `#wait ${delayMs()}ms`;
      case "chat":
        return rawChat().trim() || "/spawn";
    }
  });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    const cmd = previewCommand();
    props.onSubmitCommand(cmd, Number(delayMs()) || 0);
    showToast(`Added action: ${cmd}`);
  };

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Action Builder</h2>
          <span class="panel-badge">movement / world / inventory</span>
        </div>
      </div>

      <form class="panel-body" onSubmit={handleSubmit}>
        <p class="helper-text">
          Choose what the bot should do, customize the options, and preview the generated action before adding it.
        </p>

        <div class="preset-row">
          <span class="preset-label">Presets:</span>
          <For each={presets}>
            {(p) => (
              <button type="button" class="btn-ghost" onClick={p.run}>
                {p.label}
              </button>
            )}
          </For>
        </div>

        <div
          style={{
            display: "grid",
            "grid-template-columns": "minmax(0, 1fr) 160px",
            gap: "12px",
            "align-items": "end",
          }}
        >
          <ModernSelect
            id="act-kind"
            label="Action Type"
            value={actionType()}
            options={[
              { value: "goto", label: "Goto (Pathfinder)", badge: "Move" },
              { value: "look", label: "Look / Rotate", badge: "Move" },
              { value: "jump", label: "Jump", badge: "Move" },
              { value: "sneak", label: "Sneak (On / Off)", badge: "Move" },
              { value: "trade", label: "Trading (Villager / Player / AH / Shop)", badge: "Trade" },
              { value: "interact", label: "Interact Block / Entity", badge: "World" },
              { value: "mine", label: "Mine / Break Block", badge: "World" },
              { value: "chest_deposit", label: "Deposit to Chest", badge: "Chest" },
              { value: "chest_withdraw", label: "Withdraw from Chest", badge: "Chest" },
              { value: "eat", label: "Eat / Consume Food", badge: "Inv" },
              { value: "equip", label: "Equip Item (Hotbar)", badge: "Inv" },
              { value: "slot", label: "Select Hotbar Slot (1-9)", badge: "Inv" },
              { value: "drop", label: "Drop / Toss Item", badge: "Inv" },
              { value: "use", label: "Use Item", badge: "Inv" },
              { value: "disconnect", label: "Disconnect Bot", badge: "Net" },
              { value: "reconnect", label: "Reconnect Bot", badge: "Net" },
              { value: "stop_sequence", label: "Stop Running Sequence", badge: "Flow" },
              { value: "activate_config", label: "Switch / Activate Config", badge: "Flow" },
              { value: "wait", label: "Wait / Delay", badge: "Time" },
              { value: "chat", label: "Chat / Slash Command", badge: "Chat" },
            ]}
            onChange={(val) => setActionType(val as ActionKind)}
          />

          <div class="field">
            <label for="act-delay">Step Delay (ms)</label>
            <input
              id="act-delay"
              type="number"
              min="0"
              step="100"
              value={delayMs()}
              onInput={(e) => setDelayMs(e.currentTarget.value)}
            />
          </div>
        </div>

        <Show when={actionType() !== "trade"}>
          <div class="builder-grid">
            <Switch>
            <Match when={actionType() === "goto" || actionType() === "interact"}>
              <div class="field">
                <label for="act-coords">Coordinates (X Y Z)</label>
                <input
                  id="act-coords"
                  type="text"
                  value={coords()}
                  onInput={(e) => setCoords(e.currentTarget.value)}
                  placeholder="100 64 -250"
                />
              </div>
              <Switch>
                <Match when={actionType() === "interact"}>
                  <ModernSelect
                    id="act-hand"
                    label="Hand"
                    value={hand()}
                    options={[
                      { value: "main", label: "Main Hand" },
                      { value: "off", label: "Offhand" },
                    ]}
                    onChange={setHand}
                  />
                </Match>
              </Switch>
            </Match>

            <Match when={actionType() === "mine"}>
              <ItemPicker
                id="act-mine-item"
                label="Target Block / Ore"
                value={item()}
                onChange={setItem}
                placeholder="minecraft:diamond_ore"
              />
              <ModernSelect
                id="act-tool"
                label="Preferred Tool"
                value={tool()}
                options={[
                  { value: "auto", label: "Auto Select" },
                  { value: "pickaxe", label: "Pickaxe" },
                  { value: "axe", label: "Axe" },
                  { value: "shovel", label: "Shovel" },
                  { value: "hoe", label: "Hoe" },
                ]}
                onChange={setTool}
              />
              <div class="field">
                <label for="act-mine-qty">Count</label>
                <input
                  id="act-mine-qty"
                  type="number"
                  min="1"
                  value={qty()}
                  onInput={(e) => setQty(e.currentTarget.value)}
                />
              </div>
            </Match>

            <Match when={actionType() === "drop" || actionType() === "use"}>
              <ItemPicker
                id="act-item"
                label="Item (from SQLite)"
                value={item()}
                onChange={setItem}
              />
              <Switch>
                <Match when={actionType() === "drop"}>
                  <div class="field">
                    <label for="act-drop-qty">Quantity</label>
                    <input
                      id="act-drop-qty"
                      type="number"
                      min="1"
                      value={qty()}
                      disabled={dropAll()}
                      onInput={(e) => setQty(e.currentTarget.value)}
                    />
                  </div>
                </Match>
                <Match when={actionType() === "use"}>
                  <ModernSelect
                    id="act-use-hand"
                    label="Hand"
                    value={hand()}
                    options={[
                      { value: "main", label: "Main Hand" },
                      { value: "off", label: "Offhand" },
                    ]}
                    onChange={setHand}
                  />
                </Match>
              </Switch>
            </Match>

            <Match when={actionType() === "eat" || actionType() === "equip"}>
              <ItemPicker
                id="act-eat-equip-item"
                label={actionType() === "eat" ? "Food Item (optional)" : "Item to Equip"}
                value={item()}
                onChange={setItem}
              />
            </Match>

            <Match when={actionType() === "slot"}>
              <div class="field">
                <label for="act-slot">Hotbar Slot (1–9)</label>
                <input
                  id="act-slot"
                  type="number"
                  min="1"
                  max="9"
                  value={hotbarSlot()}
                  onInput={(e) => setHotbarSlot(e.currentTarget.value)}
                />
              </div>
            </Match>

            <Match when={actionType() === "sneak"}>
              <ModernSelect
                id="act-sneak"
                label="Sneak State"
                value={sneakOn()}
                options={[
                  { value: "on", label: "Sneak ON" },
                  { value: "off", label: "Sneak OFF" },
                ]}
                onChange={setSneakOn}
              />
            </Match>

            <Match when={actionType() === "chest_deposit" || actionType() === "chest_withdraw"}>
              <ModernSelect
                id="act-chest-mode"
                label="Target Container"
                value={chestTargetMode()}
                options={[
                  { value: "nearest", label: "Auto-detect nearest chest" },
                  { value: "current", label: "Currently open GUI (/sell, menu)" },
                  { value: "coords", label: "Walk to X Y Z then auto-detect" },
                ]}
                onChange={(val) => setChestTargetMode(val as "nearest" | "current" | "coords")}
              />
              <Show when={chestTargetMode() === "coords"}>
                <div class="field">
                  <label for="act-chest-coords">Area Waypoint (X Y Z)</label>
                  <input
                    id="act-chest-coords"
                    type="text"
                    value={chestCoords()}
                    onInput={(e) => setChestCoords(e.currentTarget.value)}
                    placeholder="e.g. -214033 -58 33016"
                  />
                </div>
              </Show>
              <Show when={!chestAll()}>
                <ItemPicker
                  id="act-chest-item"
                  label="Target Item"
                  value={item()}
                  onChange={setItem}
                />
              </Show>
            </Match>

            <Match when={actionType() === "activate_config"}>
              <div class="field">
                <label for="act-cfg-name">Saved Config Name</label>
                <input
                  id="act-cfg-name"
                  type="text"
                  value={configName()}
                  onInput={(e) => setConfigName(e.currentTarget.value)}
                  placeholder="Return & Sell"
                />
              </div>
            </Match>

            <Match when={actionType() === "look"}>
              <div class="field">
                <label for="act-yaw">Yaw (-180 to 180)</label>
                <input
                  id="act-yaw"
                  type="number"
                  value={yaw()}
                  onInput={(e) => setYaw(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="act-pitch">Pitch (-90 to 90)</label>
                <input
                  id="act-pitch"
                  type="number"
                  value={pitch()}
                  onInput={(e) => setPitch(e.currentTarget.value)}
                />
              </div>
            </Match>

            <Match when={actionType() === "chat"}>
              <div class="field">
                <label for="act-chat">Message / Command</label>
                <input
                  id="act-chat"
                  type="text"
                  value={rawChat()}
                  onInput={(e) => setRawChat(e.currentTarget.value)}
                  placeholder="/home base"
                />
              </div>
            </Match>
          </Switch>
          </div>
        </Show>

        <Show
          when={actionType() === "trade"}
          fallback={
            <>
              <div class="builder-options-row">
                <Switch>
                  <Match when={actionType() === "goto"}>
                    <label class="checkbox-label">
                      <input
                        type="checkbox"
                        checked={sprint()}
                        onChange={(e) => setSprint(e.currentTarget.checked)}
                      />
                      Sprint while pathfinding
                    </label>
                  </Match>
                  <Match when={actionType() === "drop"}>
                    <label class="checkbox-label">
                      <input
                        type="checkbox"
                        checked={dropAll()}
                        onChange={(e) => setDropAll(e.currentTarget.checked)}
                      />
                      Drop all matching stacks
                    </label>
                  </Match>
                  <Match when={actionType() === "chest_deposit" || actionType() === "chest_withdraw"}>
                    <label class="checkbox-label">
                      <input
                        type="checkbox"
                        checked={chestAll()}
                        onChange={(e) => setChestAll(e.currentTarget.checked)}
                      />
                      Transfer all items
                    </label>
                  </Match>
                </Switch>
              </div>

              <div class="preview-bar">
                <span class="preview-code">{previewCommand()}</span>
                <button type="submit" class="btn-primary">
                  {props.submitLabel}
                </button>
              </div>
            </>
          }
        >
          <TradingBuilderPanel
            embedded
            submitLabel={props.submitLabel}
            onSubmitCommand={(cmd) => {
              props.onSubmitCommand(cmd, Number(delayMs()) || 500);
            }}
          />
        </Show>
      </form>
    </section>
  );
}
