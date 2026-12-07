export type {
  BotAccount,
  BotStatus,
  ConnectionDefaults,
  LoadingModalState,
  LogEntry,
  MsAuthPrompt,
  SavedServer,
} from "../types/bot";

export {
  areAllSyncAccountsEnabled,
  dismissMsAuthPrompt,
  hideLoadingModal,
  isAccountSyncEnabled,
  loadDefaultSettings,
  saveDefaultSettings,
  setAllSyncAccounts,
  setSyncConsoleServer,
  setSyncMode,
  showLoadingModal,
  toggleSyncAccount,
  useAccounts,
  useActiveAccount,
  useAllBotStatuses,
  useDefaultSettings,
  useLoadingModal,
  useMsAuthPrompt,
  useMsProfiles,
  useServers,
  useSyncConsoleServer,
  useSyncMode,
  useSyncSelectedAccountIds,
  type AutomationSyncMode,
} from "./bot/store";

export {
  addAccount,
  addServer,
  deleteAccount,
  deleteServer,
  loginMicrosoftAccount,
  refreshMicrosoftAuthStates,
  setActiveAccount,
  updateAccountServer,
} from "./bot/accounts";

export {
  connectBot,
  disconnectBot,
  getConnectedBotIds,
  getCurrentBotId,
  getSessionsForAccount,
  makeBotSessionKey,
  sendChat,
  setFocusedBotSession,
} from "./bot/sessions";

export { appendLog, clearLogs, useBotLogs } from "./bot/logs";

export {
  botStatusQueryOptions,
  getBotStatus,
  hydrateBotStore,
  subscribeBotEvents,
  useConnectBotMutation,
  useDisconnectBotMutation,
  useSendChatMutation,
} from "./bot/events";
