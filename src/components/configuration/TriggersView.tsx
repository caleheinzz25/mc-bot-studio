import { For, Show, createSignal } from "solid-js";
import {
  addTrigger,
  getRuleActions,
  removeTrigger,
  toggleTrigger,
  useTriggers,
  type TriggerActionStep,
  type TriggerConditionType,
} from "../../lib/automation";
import { showToast } from "../../lib/toast";
import { ActionBuilderPanel } from "../ActionBuilderPanel";
import { ItemPicker } from "../ItemPicker";
import { ModernSelect } from "../ModernSelect";
import { SaveConfigPanel } from "../SaveConfigPanel";

const CONDITION_LABELS: Record<TriggerConditionType, string> = {
  inventory_has: "Inventory has",
  inventory_missing: "Inventory missing",
  inventory_gt: "Item count >",
  inventory_lt: "Item count <",
  health_lt: "HP <",
  hunger_lt: "Hunger <",
  on_hit: "On hit",
  on_death: "On death",
  player_nearby: "Player <=",
  durability_lt: "Durability <",
  xp_gte: "XP >=",
  every_seconds: "Every (s)",
  chat_contains: "Chat contains",
  inventory_full: "Inventory full",
  disconnected: "On disconnect",
};

export function TriggersView() {
  const triggers = useTriggers();

  const [name, setName] = createSignal("");
  const [conditionType, setConditionType] = createSignal<TriggerConditionType>("inventory_has");
  const [conditionValue, setConditionValue] = createSignal("minecraft:diamond");
  const [minCount, setMinCount] = createSignal("64");
  const [nearbyInterval, setNearbyInterval] = createSignal("5");
  const [pendingActions, setPendingActions] = createSignal<TriggerActionStep[]>([]);

  const needsValue = () =>
    conditionType() === "inventory_has" ||
    conditionType() === "inventory_missing" ||
    conditionType() === "inventory_gt" ||
    conditionType() === "inventory_lt" ||
    conditionType() === "health_lt" ||
    conditionType() === "hunger_lt" ||
    conditionType() === "player_nearby" ||
    conditionType() === "durability_lt" ||
    conditionType() === "xp_gte" ||
    conditionType() === "every_seconds" ||
    conditionType() === "chat_contains";

  const appendPendingAction = (cmd: string, delayMs = 500) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    setPendingActions((prev) => [...prev, { command: trimmed, delayMs: Math.max(0, delayMs) }]);
  };

  const removePendingAction = (index: number) => {
    setPendingActions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const movePendingAction = (index: number, direction: -1 | 1) => {
    setPendingActions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleAddRule = (e: SubmitEvent) => {
    e.preventDefault();
    const actions = pendingActions();
    if (actions.length === 0) return;

    const finalConditionValue =
      conditionType() === "inventory_gt"
        ? `${conditionValue().trim() || "minecraft:diamond"}>${Math.max(0, Number(minCount()) || 0)}`
        : conditionType() === "inventory_lt"
          ? `${conditionValue().trim() || "minecraft:cooked_beef"}<${Math.max(0, Number(minCount()) || 0)}`
          : conditionType() === "player_nearby"
            ? `${Math.max(1, Number(conditionValue()) || 32)}@${Math.max(1, Number(nearbyInterval()) || 5)}`
            : needsValue()
              ? conditionValue().trim()
              : "";

    addTrigger({
      name: name().trim() || "Untitled Rule",
      conditionType: conditionType(),
      conditionValue: finalConditionValue,
      actionCommand: actions[0].command,
      actions,
    });
    showToast(`Added trigger rule with ${actions.length} action(s)`);
    setName("");
    setPendingActions([]);
  };

  return (
    <>
      <ActionBuilderPanel
        submitLabel="+ Add to Trigger Actions"
        onSubmitCommand={(cmd, delay) => appendPendingAction(cmd, delay)}
      />

      <section class="panel">
            <div class="panel-header">
              <div class="panel-title-group">
                <h2 class="panel-title">Conditional Triggers</h2>
                <span class="panel-badge">
                  {triggers().filter((t) => t.enabled).length} active
                </span>
              </div>
            </div>

            <div class="panel-body">
              <form style={{ display: "flex", "flex-direction": "column", gap: "12px" }} onSubmit={handleAddRule}>
                <div class="builder-grid">
                  <div class="field">
                    <label for="trg-name">Rule Name</label>
                    <input
                      id="trg-name"
                      type="text"
                      value={name()}
                      onInput={(e) => setName(e.currentTarget.value)}
                      placeholder="Auto Sell Diamond"
                    />
                  </div>

                  <ModernSelect
                    id="trg-cond"
                    label="Condition (IF)"
                    value={conditionType()}
                    options={[
                      { value: "inventory_has", label: "Inventory has item", badge: "Inv" },
                      { value: "inventory_missing", label: "Inventory missing item", badge: "Inv" },
                      { value: "inventory_gt", label: "Item count >", badge: "Inv" },
                      { value: "inventory_lt", label: "Item count <", badge: "Inv" },
                      { value: "inventory_full", label: "Inventory full", badge: "Inv" },
                      { value: "durability_lt", label: "Durability below", badge: "Inv" },
                      { value: "chat_contains", label: "Chat contains", badge: "Chat" },
                      { value: "on_hit", label: "On hit (damaged)", badge: "Vital" },
                      { value: "health_lt", label: "HP below", badge: "Vital" },
                      { value: "hunger_lt", label: "Hunger below", badge: "Vital" },
                      { value: "on_death", label: "On death", badge: "Vital" },
                      { value: "player_nearby", label: "Player nearby (blocks)", badge: "World" },
                      { value: "xp_gte", label: "XP level >=", badge: "World" },
                      { value: "every_seconds", label: "Every N seconds", badge: "Time" },
                      { value: "disconnected", label: "On disconnect", badge: "Net" },
                    ]}
                    onChange={(val) => {
                      const next = val as TriggerConditionType;
                      setConditionType(next);
                      if (
                        (next === "inventory_has" ||
                          next === "inventory_missing" ||
                          next === "inventory_gt" ||
                          next === "inventory_lt") &&
                        !conditionValue().includes(":")
                      ) {
                        setConditionValue("minecraft:diamond");
                      } else if (next === "health_lt") {
                        setConditionValue("6");
                      } else if (next === "hunger_lt") {
                        setConditionValue("14");
                      } else if (next === "player_nearby") {
                        setConditionValue("32");
                        setNearbyInterval("5");
                      } else if (next === "durability_lt") {
                        setConditionValue("30");
                      } else if (next === "xp_gte") {
                        setConditionValue("30");
                      } else if (next === "every_seconds") {
                        setConditionValue("60");
                      }
                    }}
                  />

                  <Show
                    when={
                      conditionType() === "inventory_has" ||
                      conditionType() === "inventory_missing" ||
                      conditionType() === "inventory_gt" ||
                      conditionType() === "inventory_lt"
                    }
                    fallback={
                      <Show
                        when={conditionType() === "player_nearby"}
                        fallback={
                          <div class="field">
                            <label for="trg-val">Value</label>
                            <input
                              id="trg-val"
                              type="text"
                              value={needsValue() ? conditionValue() : "—"}
                              onInput={(e) => setConditionValue(e.currentTarget.value)}
                              placeholder={
                                conditionType() === "health_lt"
                                  ? "6"
                                  : conditionType() === "hunger_lt"
                                    ? "14"
                                    : conditionType() === "durability_lt"
                                      ? "30"
                                      : conditionType() === "xp_gte"
                                        ? "30"
                                        : conditionType() === "every_seconds"
                                          ? "60"
                                          : "keyword"
                              }
                              disabled={!needsValue()}
                            />
                          </div>
                        }
                      >
                        <div class="field">
                          <label for="trg-nearby-dist">Radius (blocks)</label>
                          <input
                            id="trg-nearby-dist"
                            type="number"
                            min="1"
                            value={conditionValue()}
                            onInput={(e) => setConditionValue(e.currentTarget.value)}
                            placeholder="32"
                          />
                        </div>
                        <div class="field">
                          <label for="trg-nearby-interval">Check every (s)</label>
                          <input
                            id="trg-nearby-interval"
                            type="number"
                            min="1"
                            value={nearbyInterval()}
                            onInput={(e) => setNearbyInterval(e.currentTarget.value)}
                            placeholder="5"
                          />
                        </div>
                      </Show>
                    }
                  >
                    <ItemPicker
                      id="trg-item-val"
                      label="Target Item"
                      value={conditionValue()}
                      onChange={setConditionValue}
                    />
                    <Show
                      when={
                        conditionType() === "inventory_gt" || conditionType() === "inventory_lt"
                      }
                    >
                      <div class="field">
                        <label for="trg-min-count">
                          {conditionType() === "inventory_gt" ? "More than (>)" : "Less than (<)"}
                        </label>
                        <input
                          id="trg-min-count"
                          type="number"
                          min="0"
                          value={minCount()}
                          onInput={(e) => setMinCount(e.currentTarget.value)}
                          placeholder="64"
                        />
                      </div>
                    </Show>
                  </Show>
                </div>

                <Show when={pendingActions().length > 0}>
                  <div class="order-list" style={{ "margin-top": "0" }}>
                    <For each={pendingActions()}>
                      {(act, idx) => (
                        <div class="order-list-item">
                          <span class="order-list-num">#{idx() + 1}</span>
                          <span class="kw then">THEN</span>
                          <span class="order-list-cmd">{act.command}</span>
                          <span class="panel-badge">{act.delayMs}ms</span>
                          <button
                            type="button"
                            class="btn-ghost"
                            style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                            disabled={idx() === 0}
                            onClick={() => movePendingAction(idx(), -1)}
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            class="btn-ghost"
                            style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                            disabled={idx() === pendingActions().length - 1}
                            onClick={() => movePendingAction(idx(), 1)}
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            class="btn-danger"
                            style={{ height: "24px", padding: "0 8px", "font-size": "11px" }}
                            onClick={() => removePendingAction(idx())}
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>

                <div class="preview-bar">
                  <span class="log-time">
                    {pendingActions().length} action(s) queued for this condition
                  </span>
                  <button
                    type="submit"
                    class="btn-primary"
                    disabled={pendingActions().length === 0}
                  >
                    Add Rule
                  </button>
                </div>
              </form>

              <div class="item-list">
                <Show
                  when={triggers().length > 0}
                  fallback={<div class="console-empty">// No trigger rules configured.</div>}
                >
                  <For each={triggers()}>
                    {(rule) => {
                      const actions = () => getRuleActions(rule);
                      return (
                        <div
                          class={`item-row ${!rule.enabled ? "disabled" : ""}`}
                          style={{ "align-items": "flex-start" }}
                        >
                          <div style={{ flex: "1", "min-width": "0" }}>
                            <div class="rule-expr">
                              <strong>{rule.name}</strong>
                              <span class="kw if">IF</span>
                              <span>
                                {CONDITION_LABELS[rule.conditionType]}
                                {rule.conditionValue ? ` ${rule.conditionValue}` : ""}
                              </span>
                              <span class="panel-badge">{actions().length} actions</span>
                            </div>

                            <div class="order-list">
                              <For each={actions()}>
                                {(act, idx) => (
                                  <div class="order-list-item">
                                    <span class="order-list-num">#{idx() + 1}</span>
                                    <span class="kw then">THEN</span>
                                    <span class="order-list-cmd">{act.command}</span>
                                    <span class="panel-badge">{act.delayMs}ms</span>
                                  </div>
                                )}
                              </For>
                            </div>
                          </div>

                          <div class="item-actions">
                            <button
                              type="button"
                              class="btn-ghost"
                              onClick={() => toggleTrigger(rule.id)}
                            >
                              {rule.enabled ? "Disable" : "Enable"}
                            </button>
                            <button
                              type="button"
                              class="btn-danger"
                              onClick={() => removeTrigger(rule.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </Show>
              </div>
            </div>
          </section>

          <SaveConfigPanel category="triggers" title="Save Triggers Config" />
    </>
  );
}
