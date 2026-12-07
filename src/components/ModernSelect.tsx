import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
  description?: string;
  keywords?: string;
}

interface ModernSelectProps {
  id?: string;
  label: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function ModernSelect(props: ModernSelectProps) {
  const [open, setOpen] = createSignal(false);
  const [search, setSearch] = createSignal("");
  const [debouncedSearch, setDebouncedSearch] = createSignal("");
  let containerRef: HTMLDivElement | undefined;
  let searchInputRef: HTMLInputElement | undefined;

  const selected = createMemo(() =>
    props.options.find((opt) => opt.value === props.value),
  );

  createEffect(() => {
    const val = search();
    if (!val) {
      setDebouncedSearch("");
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(val), 500);
    onCleanup(() => clearTimeout(timer));
  });

  const filteredOptions = createMemo(() => {
    const q = debouncedSearch().trim().toLowerCase();
    if (!q) return props.options;
    return props.options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.badge?.toLowerCase().includes(q) ?? false) ||
        (opt.description?.toLowerCase().includes(q) ?? false) ||
        (opt.keywords?.toLowerCase().includes(q) ?? false),
    );
  });

  createEffect(() => {
    if (!open()) {
      setSearch("");
      setDebouncedSearch("");
      return;
    }
    queueMicrotask(() => searchInputRef?.focus());
    const handleOutside = (e: MouseEvent) => {
      if (containerRef && !containerRef.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    onCleanup(() => document.removeEventListener("mousedown", handleOutside));
  });

  return (
    <div ref={containerRef} class="field modern-select">
      <Show when={props.label}>
        <label for={props.id}>{props.label}</label>
      </Show>
      <button
        id={props.id}
        type="button"
        class={`select-trigger ${open() ? "open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open()}
        disabled={props.disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span class="select-trigger-text">
          <span class="select-trigger-label">
            {selected()?.label ?? props.placeholder ?? "Select..."}
          </span>
          <Show when={selected()?.badge}>
            {(badge) => <span class="select-badge">{badge()}</span>}
          </Show>
        </span>
        <svg
          class={`select-chevron ${open() ? "rotated" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <Show when={open() && !props.disabled}>
        <div class="select-popover" role="listbox">
          <Show when={props.searchable || props.options.length > 7}>
            <div class="select-search-wrap">
              <input
                ref={searchInputRef}
                type="text"
                class="select-search"
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                placeholder="Filter options..."
              />
            </div>
          </Show>

          <div class="select-options">
            <Show
              when={filteredOptions().length > 0}
              fallback={<div class="select-empty">No matching options</div>}
            >
              <For each={filteredOptions()}>
                {(opt) => {
                  const isSelected = () => opt.value === props.value;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected()}
                      class={`select-option ${isSelected() ? "selected" : ""}`}
                      onClick={() => {
                        props.onChange(opt.value);
                        setOpen(false);
                      }}
                    >
                      <div class="select-option-main">
                        <span class="select-option-label">{opt.label}</span>
                        <Show when={opt.description}>
                          {(desc) => <span class="select-option-desc">{desc()}</span>}
                        </Show>
                      </div>
                      <div class="select-option-right">
                        <Show when={opt.badge}>
                          {(badge) => <span class="select-badge">{badge()}</span>}
                        </Show>
                        <Show when={isSelected()}>
                          <span class="select-check">✓</span>
                        </Show>
                      </div>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
