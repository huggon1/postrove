import { botChannels } from "../shared/bot-contracts";
import { capabilityChannels } from "../shared/capability-contracts";
import { deletionChannels } from "../shared/deletion-contracts";
import { updateChannels } from "../shared/update-contracts";
import { contextBridge, ipcRenderer } from "electron";
import {
  channels,
  searchChannels,
  taskChannels,
  forwardingChannels,
  telegramChannels,
  modelChannels,
  platformConnectionChannels,
  readingSiteChannels,
  xChannels,
  xhsChannels,
  type DesktopBridge,
} from "../shared/ipc-contracts";

const bridge: DesktopBridge = {
  capabilityView: () => ipcRenderer.invoke(capabilityChannels.view),
  openChromeDownload: () => ipcRenderer.invoke(capabilityChannels.chrome),
  speechInstallView: () => ipcRenderer.invoke(capabilityChannels.speechView),
  installSpeech: () => ipcRenderer.invoke(capabilityChannels.install),
  cancelSpeechInstall: () => ipcRenderer.invoke(capabilityChannels.cancel),
  readingSiteStatus: (id) => ipcRenderer.invoke(readingSiteChannels.status, id),
  refreshReadingSiteAccount: (id) =>
    ipcRenderer.invoke(readingSiteChannels.refreshAccount, id),
  openReadingSiteHome: (id) => ipcRenderer.invoke(readingSiteChannels.home, id),
  loginReadingSite: (id) => ipcRenderer.invoke(readingSiteChannels.login, id),
  logoutReadingSite: (id) => ipcRenderer.invoke(readingSiteChannels.logout, id),
  platformStatus: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.status, id),
  refreshPlatformAccount: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.refreshAccount, id),
  openPlatformHome: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.home, id),
  loginPlatform: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.login, id),
  logoutPlatform: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.logout, id),
  advisorSettings: () => ipcRenderer.invoke("advisors:view"),
  saveAdvisorSettings: (input) => ipcRenderer.invoke("advisors:save", input),
  cancelAdvisorRun: (taskId, sectionId) =>
    ipcRenderer.invoke(searchChannels.cancelSection, { taskId, sectionId }),
  revealResult: (kind, taskId) =>
    ipcRenderer.invoke("results:reveal", { kind, taskId }),
  copyResultPath: (kind, taskId) =>
    ipcRenderer.invoke("results:copy-path", { kind, taskId }),
  saveReadingLanguage: (language) =>
    ipcRenderer.invoke("preferences:save-reading-language", language),
  botStatus: (channel) => ipcRenderer.invoke(botChannels.status, channel),
  saveBotCredentials: (channel, credentials) =>
    ipcRenderer.invoke(botChannels.save, channel, credentials),
  clearBotCredentials: (channel) =>
    ipcRenderer.invoke(botChannels.clear, channel),
  verifyBot: (channel) => ipcRenderer.invoke(botChannels.verify, channel),
  authorizeBotChat: (channel, id) =>
    ipcRenderer.invoke(botChannels.authorize, channel, id),
  revokeBotChat: (channel, id) =>
    ipcRenderer.invoke(botChannels.revoke, channel, id),
  startBotRegistration: (channel) =>
    ipcRenderer.invoke(botChannels.register, channel),
  cancelBotRegistration: (channel) =>
    ipcRenderer.invoke(botChannels.cancelRegistration, channel),
  recordDeletions: () => ipcRenderer.invoke(deletionChannels.view),
  deleteRecord: (record) => ipcRenderer.invoke(deletionChannels.delete, record),
  undoDeletion: (id) => ipcRenderer.invoke(deletionChannels.undo, id),
  clearEndedTasks: () => ipcRenderer.invoke(deletionChannels.clearEnded),
  applicationUpdates: () => ipcRenderer.invoke(updateChannels.view),
  checkForUpdates: () => ipcRenderer.invoke(updateChannels.check),
  downloadUpdate: () => ipcRenderer.invoke(updateChannels.download),
  cancelUpdateDownload: () => ipcRenderer.invoke(updateChannels.cancelDownload),
  installUpdate: (wait) => ipcRenderer.invoke(updateChannels.install, wait),
  cancelUpdateWait: () => ipcRenderer.invoke(updateChannels.cancelWait),
  dismissUpdateSuccess: () => ipcRenderer.invoke(updateChannels.dismissSuccess),
  onUpdateChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on(updateChannels.changed, handler);
    return () => ipcRenderer.removeListener(updateChannels.changed, handler);
  },
  follows: () => ipcRenderer.invoke(searchChannels.follows),
  saveFollow: (input) => ipcRenderer.invoke(searchChannels.saveFollow, input),
  updateFollow: (input) =>
    ipcRenderer.invoke(searchChannels.updateFollow, input),
  setFollowPaused: (followId, paused) =>
    ipcRenderer.invoke(searchChannels.pauseFollow, { followId, paused }),
  deleteFollow: (followId) =>
    ipcRenderer.invoke(searchChannels.deleteFollow, followId),
  exportTaskPiLogs: (taskId) =>
    ipcRenderer.invoke("tasks:export-pi-logs", taskId),
  focusSearchReports: () => ipcRenderer.invoke(searchChannels.reports),
  searchReadiness: (ids) => ipcRenderer.invoke(searchChannels.readiness, ids),
  openPlatformAccountAction: (id) =>
    ipcRenderer.invoke(platformConnectionChannels.openAccountAction, id),
  startFocusSearch: (input) => ipcRenderer.invoke(searchChannels.start, input),
  retryFocusSearch: (taskId) =>
    ipcRenderer.invoke(searchChannels.retry, taskId),
  cancelFocusSearch: (taskId) =>
    ipcRenderer.invoke(searchChannels.cancel, taskId),
  addSearchCandidates: (input) => ipcRenderer.invoke(searchChannels.add, input),
  openSearchCandidate: (input) =>
    ipcRenderer.invoke(searchChannels.open, input),
  preferences: () => ipcRenderer.invoke("preferences:view"),
  saveLanguage: (language) => ipcRenderer.invoke("preferences:save", language),
  saveTaskBrowserVisible: (visible) =>
    ipcRenderer.invoke("preferences:save-task-browser", visible),
  unifiedTaskSnapshots: () => ipcRenderer.invoke(taskChannels.snapshots),
  taskActivities: (taskId) =>
    ipcRenderer.invoke(taskChannels.activities, taskId),
  readingTasks: (versions) =>
    ipcRenderer.invoke(forwardingChannels.tasks, versions),
  forwardingTasks: () => ipcRenderer.invoke(forwardingChannels.tasks),
  forwardingTask: (taskId) =>
    ipcRenderer.invoke(forwardingChannels.task, taskId),
  addLink: (url) => ipcRenderer.invoke(forwardingChannels.add, url),
  retryForwarding: (taskId) =>
    ipcRenderer.invoke(forwardingChannels.retry, taskId),
  cancelForwarding: (taskId) =>
    ipcRenderer.invoke(forwardingChannels.cancel, taskId),
  openSource: (materialId) =>
    ipcRenderer.invoke(forwardingChannels.openSource, materialId),
  openRepositoryLink: (url) =>
    ipcRenderer.invoke(forwardingChannels.openRepositoryLink, url),
  telegramStatus: () => ipcRenderer.invoke(telegramChannels.status),
  saveTelegramBotToken: (token) =>
    ipcRenderer.invoke(telegramChannels.saveToken, token),
  clearTelegramBotToken: () => ipcRenderer.invoke(telegramChannels.clearToken),
  verifyTelegramBot: () => ipcRenderer.invoke(telegramChannels.verifyBot),
  authorizeTelegramChat: (chatId) =>
    ipcRenderer.invoke(telegramChannels.authorizeChat, chatId),
  revokeTelegramChat: (chatId) =>
    ipcRenderer.invoke(telegramChannels.revokeChat, chatId),
  modelView: () => ipcRenderer.invoke(modelChannels.view),
  saveModel: (input) => ipcRenderer.invoke(modelChannels.save, input),
  loginModel: (input) => ipcRenderer.invoke(modelChannels.login, input),
  selectModelConnection: (input) =>
    ipcRenderer.invoke(modelChannels.select, input),
  activateModelConnection: (input) =>
    ipcRenderer.invoke(modelChannels.activate, input),
  removeModelConnection: (input) =>
    ipcRenderer.invoke(modelChannels.remove, input),
  configureModelCatalog: (input) =>
    ipcRenderer.invoke(modelChannels.configure, input),
  respondModelAuth: (input) => ipcRenderer.invoke(modelChannels.respond, input),
  openModelAuthUrl: (url) => ipcRenderer.invoke(modelChannels.openAuthUrl, url),
  cancelModelLogin: () => ipcRenderer.invoke(modelChannels.cancelLogin),
  refreshModels: (connectionId) =>
    ipcRenderer.invoke(modelChannels.refresh, connectionId),
  checkModel: () => ipcRenderer.invoke(modelChannels.check),
  cancelModelCheck: () => ipcRenderer.invoke(modelChannels.cancelCheck),
  xStatus: () => ipcRenderer.invoke(xChannels.status),
  loginX: () => ipcRenderer.invoke(xChannels.login),
  logoutX: () => ipcRenderer.invoke(xChannels.logout),
  xhsStatus: () => ipcRenderer.invoke(xhsChannels.status),
  loginXhs: () => ipcRenderer.invoke(xhsChannels.login),
  logoutXhs: () => ipcRenderer.invoke(xhsChannels.logout),
  onChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on(channels.changed, handler);
    return () => ipcRenderer.removeListener(channels.changed, handler);
  },
};

contextBridge.exposeInMainWorld("postrove", bridge);
