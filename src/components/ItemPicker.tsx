import { invoke } from "@tauri-apps/api/core";
import { useQuery } from "@tanstack/solid-query";
import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import type { MinecraftItemRecord } from "../types/bot";

export type { MinecraftItemRecord };

interface ItemPickerProps {
  id?: string;
  label: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (registryId: string) => void;
}

export function ItemPicker(props: ItemPickerProps) {
  const [open, setOpen] = createSignal(false);
  const [debouncedQuery, setDebouncedQuery] = createSignal(props.value);

  createEffect(() => {
    const val = props.value;
    if (!val) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(val), 500);
    onCleanup(() => clearTimeout(timer));
  });

  const itemsQuery = useQuery(() => ({
    queryKey: ["minecraft-items", debouncedQuery()] as const,
    queryFn: () =>
      invoke<MinecraftItemRecord[]>("db_search_minecraft_items", {
        query: debouncedQuery(),
        limit: 20,
      }),
    enabled: open(),
    staleTime: 1000 * 60 * 5,
  }));

  return (
    <div class="field item-picker">
      <label for={props.id}>{props.label}</label>
      <div class="input-wrap">
        <input
          id={props.id}
          type="text"
          value={props.value}
          placeholder={props.placeholder ?? "Search item (e.g. emerald, diamond)..."}
          disabled={props.disabled}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onInput={(e) => {
            props.onChange(e.currentTarget.value);
            setOpen(true);
          }}
        />
        <Show when={props.value && !props.disabled}>
          <button
            type="button"
            class="input-clear"
            aria-label="Clear item"
            onMouseDown={(e) => {
              e.preventDefault();
              props.onChange("");
              setOpen(true);
            }}
          >
            ×
          </button>
        </Show>
      </div>

      <Show when={open() && !props.disabled}>
        <div class="item-dropdown" role="listbox">
          <Show
            when={!itemsQuery.isLoading}
            fallback={<div class="item-option-meta" style={{ padding: "6px 9px" }}>Searching items...</div>}
          >
            <Show
              when={(itemsQuery.data?.length ?? 0) > 0}
              fallback={<div class="item-option-meta" style={{ padding: "6px 9px" }}>No matching Minecraft items found.</div>}
            >
              <For each={itemsQuery.data}>
                {(item) => (
                  <button
                    type="button"
                    class="item-option"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      props.onChange(item.registryId);
                      setOpen(false);
                    }}
                  >
                    <span class="item-option-name">{item.displayName}</span>
                    <span class="item-option-meta">
                      {item.registryId} · x{item.maxStackSize}
                    </span>
                  </button>
                )}
              </For>
            </Show>
          </Show>
        </div>
      </Show>
    </div>
  );
}
