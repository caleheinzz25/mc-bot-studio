import {
  sequenceRunningByBot,
  sessionConfigsByBot,
  useSavedConfigs,
} from "../../lib/automation";
import {
  useAccounts,
  useAllBotStatuses,
} from "../../lib/bot";

export function OverviewTelemetry() {
  const accounts = useAccounts();
  const allStatuses = useAllBotStatuses();
  const savedConfigs = useSavedConfigs();

  const onlineCount = () =>
    Object.values(allStatuses()).filter((s) => s?.connected).length;
  const connectingCount = () =>
    Object.values(allStatuses()).filter((s) => !s?.connected && s?.connecting).length;
  const totalBots = () => accounts().length;

  const activeConfigsCount = () =>
    Object.values(sessionConfigsByBot()).reduce((sum, list) => sum + list.length, 0);
  const runningSequencesCount = () =>
    Object.values(sequenceRunningByBot()).filter(Boolean).length;

  const onlineTileClass = () => {
    if (onlineCount() > 0) return "stat-value online";
    if (connectingCount() > 0) return "stat-value connecting";
    return "stat-value";
  };

  return (
    <section class="telemetry-grid">
      <div class="stat-tile">
        <span class="stat-label">Bots Online</span>
        <span class={onlineTileClass()}>
          {onlineCount()} / {totalBots()}
          {connectingCount() > 0 ? ` (+${connectingCount()})` : ""}
        </span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Control Mode</span>
        <span class="stat-value">Per-Bot Session</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Active Configs</span>
        <span class="stat-value">
          {activeConfigsCount()} active · {savedConfigs().length} saved
        </span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Sequences</span>
        <span class={runningSequencesCount() > 0 ? "stat-value online" : "stat-value"}>
          {runningSequencesCount() > 0 ? `${runningSequencesCount()} running` : "Idle"}
        </span>
      </div>
    </section>
  );
}
