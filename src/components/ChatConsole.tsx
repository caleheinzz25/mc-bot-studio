import { For, Show, createEffect, createSignal } from "solid-js";
import { useQuery } from "@tanstack/solid-query";
import {
  botStatusQueryOptions,
  clearLogs,
  getCurrentBotId,
  useActiveAccount,
  useAllBotStatuses,
  useBotLogs,
  useSendChatMutation,
  type LogEntry,
} from "../lib/bot";
import { useUiPrefs } from "../lib/uiPrefs";

interface ChatConsoleProps {
  tall?: boolean;
}

const FILTERS: Array<{ value: "all" | LogEntry["kind"]; label: string }> = [
  { value: "all", label: "All" },
  { value: "chat", label: "Chat" },
  { value: "system", label: "System" },
  { value: "error", label: "Errors" },
];

export function ChatConsole(props: ChatConsoleProps) {
  const statusQuery = useQuery(botStatusQueryOptions);
  const logs = useBotLogs();
  const activeAccount = useActiveAccount();
  const allStatuses = useAllBotStatuses();
  const sendChatMutation = useSendChatMutation();
  const uiPrefs = useUiPrefs();

  const canSendChat = () => Boolean(statusQuery.data?.connected);

  const scopeBadge = () => {
    const st = allStatuses()[getCurrentBotId()];
    if (st?.address) {
      return `${st.username ?? activeAccount()?.username ?? "bot"} @ ${st.address}`;
    }
    return activeAccount()?.username ?? "default";
  };

  const [message, setMessage] = createSignal("");
  const [filter, setFilter] = createSignal<"all" | LogEntry["kind"]>("all");
  const [search, setSearch] = createSignal("");
  let scrollRef: HTMLDivElement | undefined;

  const filteredLogs = () => {
    const f = filter();
    const q = search().trim().toLowerCase();
    return logs().filter((entry) => {
      if (f !== "all" && entry.kind !== f) return false;
      if (q && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
  };

  createEffect(() => {
    filteredLogs();
    if (uiPrefs().autoScrollConsole && scrollRef) {
      scrollRef.scrollTop = scrollRef.scrollHeight;
    }
  });

  const handleSend = (e: SubmitEvent) => {
    e.preventDefault();
    const text = message().trim();
    if (!text || !canSendChat()) return;
    sendChatMutation.mutate(text, {
      onSuccess: () => setMessage(""),
    });
  };

  return (
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title-group">
          <h2 class="panel-title">Console Output</h2>
          <span class="panel-badge">{filteredLogs().length} events</span>
          <span class="panel-badge">{scopeBadge()}</span>
        </div>

        <div class="console-controls">
          <div class="filter-tabs" role="tablist" aria-label="Log filter">
            <For each={FILTERS}>
              {(item) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={filter() === item.value}
                  class={filter() === item.value ? "filter-tab active" : "filter-tab"}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                </button>
              )}
            </For>
          </div>

          <input
            type="search"
            class="search-input"
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
            placeholder="Filter output..."
            aria-label="Filter console output"
          />

          <button type="button" class="btn-ghost" onClick={() => clearLogs()}>
            Clear
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        class={props.tall ? "console-stream tall" : "console-stream"}
        style={{ "font-size": `${uiPrefs().consoleFontSize}px` }}
      >
        <Show
          when={filteredLogs().length > 0}
          fallback={
            <div class="console-empty">
              {logs().length === 0
                ? "// Waiting for bot events. Connect to a server to stream live chat & telemetry."
                : "// No events match the current filter."}
            </div>
          }
        >
          <For each={filteredLogs()}>
            {(entry) => (
              <div class="log-line">
                <Show when={uiPrefs().showTimestamps}>
                  <span class="log-time">{entry.timestamp}</span>
                </Show>
                <span class={`log-tag ${entry.kind}`}>{entry.kind.toUpperCase()}</span>
                <span>{entry.message}</span>
              </div>
            )}
          </For>
        </Show>
      </div>

      <form class="prompt-bar" onSubmit={handleSend}>
        <span class="prompt-prefix">&gt;_</span>
        <input
          type="text"
          value={message()}
          onInput={(e) => setMessage(e.currentTarget.value)}
          placeholder={
            canSendChat()
              ? "Send chat message or /command..."
              : "Connect bot to enable command prompt..."
          }
          disabled={!canSendChat() || sendChatMutation.isPending}
        />
        <button
          type="submit"
          class="btn-primary"
          disabled={!canSendChat() || !message().trim() || sendChatMutation.isPending}
        >
          Send
        </button>
      </form>
    </section>
  );
}
