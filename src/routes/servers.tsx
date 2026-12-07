import { createFileRoute } from "@tanstack/solid-router";
import { For, Show, createSignal } from "solid-js";
import { addServer, deleteServer, useServers } from "../lib/bot";
import { showToast } from "../lib/toast";

export const Route = createFileRoute("/servers")({
  component: ServersPage,
});

function ServersPage() {
  const servers = useServers();

  const [name, setName] = createSignal("");
  const [address, setAddress] = createSignal("");
  const [notes, setNotes] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const handleAdd = async (e: SubmitEvent) => {
    e.preventDefault();
    const addr = address().trim();
    if (!addr) return;
    setBusy(true);
    try {
      const created = await addServer(name().trim(), addr, notes().trim());
      showToast(`Server "${created.name}" (${created.address}) saved`);
      setName("");
      setAddress("");
      setNotes("");
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Register Server</h2>
            <span class="panel-badge">sqlite</span>
          </div>
        </div>

        <form class="panel-body" onSubmit={handleAdd}>
          <p class="helper-text">
            Save Minecraft server addresses one by one to SQLite for quick selection in Overview.
          </p>

          <div class="builder-grid">
            <div class="field">
              <label for="srv-name">Server Name</label>
              <input
                id="srv-name"
                type="text"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
                placeholder="DonutSMP / Local Dev"
              />
            </div>

            <div class="field">
              <label for="srv-addr">Server Address</label>
              <input
                id="srv-addr"
                type="text"
                value={address()}
                onInput={(e) => setAddress(e.currentTarget.value)}
                placeholder="donutsmp.net or localhost:25565"
              />
            </div>

            <div class="field">
              <label for="srv-notes">Notes (optional)</label>
              <input
                id="srv-notes"
                type="text"
                value={notes()}
                onInput={(e) => setNotes(e.currentTarget.value)}
                placeholder="Survival / Trading Hall"
              />
            </div>

            <button
              type="submit"
              class="btn-primary"
              disabled={!address().trim() || busy()}
            >
              {busy() ? "Saving..." : "+ Add Server"}
            </button>
          </div>
        </form>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title-group">
            <h2 class="panel-title">Registered Servers</h2>
            <span class="panel-badge">{servers().length} saved</span>
          </div>
        </div>

        <div class="panel-body">
          <div class="item-list">
            <Show
              when={servers().length > 0}
              fallback={
                <div class="console-empty">
                  // No servers registered yet. Add one above to use it in Overview.
                </div>
              }
            >
              <For each={servers()}>
                {(srv) => (
                  <div class="item-row">
                    <div class="item-main">
                      <span class="order-chip TRADE">SERVER</span>
                      <strong class="item-code">{srv.name}</strong>
                      <span class="panel-badge">{srv.address}</span>
                      <Show when={srv.notes}>
                        <span class="log-time">{srv.notes}</span>
                      </Show>
                    </div>

                    <div class="item-actions">
                      <button
                        type="button"
                        class="btn-danger"
                        onClick={async () => {
                          await deleteServer(srv.id);
                          showToast(`Deleted server "${srv.name}"`, "info");
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>
      </section>
    </>
  );
}
