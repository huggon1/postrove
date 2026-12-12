import { readBatches, type Versioned } from "../shared/visible-list";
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

const read = (channel: string) => () => ipcRenderer.invoke(channel);
const list =
  <Row extends Versioned<object>>(channel: string) =>
  (versions: string[]) =>
    readBatches<Row>(versions, (request) =>
      ipcRenderer.invoke(channel, request),
    );
const send = (channel: string) => (value: unknown) =>
  ipcRenderer.invoke(channel, value);
const pair = (channel: string) => (key: unknown, value: unknown) =>
  ipcRenderer.invoke(channel, key, value);
const subscribe = (channel: string) => (listener: () => void) => {
  const handler = () => listener();
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

const bridge: DesktopBridge = {
  capabilityView: read(capabilityChannels.view),
  openChromeDownload: read(capabilityChannels.chrome),
  speechInstallView: read(capabilityChannels.speechView),
  installSpeech: read(capabilityChannels.install),
  cancelSpeechInstall: read(capabilityChannels.cancel),
  readingSiteStatus: send(readingSiteChannels.status),
  refreshReadingSiteAccount: send(readingSiteChannels.refreshAccount),
  openReadingSiteHome: send(readingSiteChannels.home),
  loginReadingSite: send(readingSiteChannels.login),
  logoutReadingSite: send(readingSiteChannels.logout),
  platformStatus: send(platformConnectionChannels.status),
  refreshPlatformAccount: send(platformConnectionChannels.refreshAccount),
  openPlatformHome: send(platformConnectionChannels.home),
  loginPlatform: send(platformConnectionChannels.login),
  logoutPlatform: send(platformConnectionChannels.logout),
  advisorSettings: read("advisors:view"),
  saveAdvisorSettings: send("advisors:save"),
  cancelAdvisorRun: (taskId, sectionId) =>
    ipcRenderer.invoke(searchChannels.cancelSection, { taskId, sectionId }),
  revealResult: (kind, taskId) =>
    ipcRenderer.invoke("results:reveal", { kind, taskId }),
  copyResultPath: (kind, taskId) =>
    ipcRenderer.invoke("results:copy-path", { kind, taskId }),
  saveReadingLanguage: send("preferences:save-reading-language"),
  botStatus: send(botChannels.status),
  saveBotCredentials: pair(botChannels.save),
  clearBotCredentials: send(botChannels.clear),
  verifyBot: send(botChannels.verify),
  authorizeBotChat: pair(botChannels.authorize),
  revokeBotChat: pair(botChannels.revoke),
  startBotRegistration: send(botChannels.register),
  cancelBotRegistration: send(botChannels.cancelRegistration),
  recordDeletions: read(deletionChannels.view),
  deleteRecord: send(deletionChannels.delete),
  undoDeletion: send(deletionChannels.undo),
  clearEndedTasks: read(deletionChannels.clearEnded),
  applicationUpdates: read(updateChannels.view),
  checkForUpdates: read(updateChannels.check),
  downloadUpdate: read(updateChannels.download),
  cancelUpdateDownload: read(updateChannels.cancelDownload),
  installUpdate: send(updateChannels.install),
  cancelUpdateWait: read(updateChannels.cancelWait),
  dismissUpdateSuccess: read(updateChannels.dismissSuccess),
  onUpdateChanged: subscribe(updateChannels.changed),
  follows: read(searchChannels.follows),
  saveFollow: send(searchChannels.saveFollow),
  updateFollow: send(searchChannels.updateFollow),
  setFollowPaused: (followId, paused) =>
    ipcRenderer.invoke(searchChannels.pauseFollow, { followId, paused }),
  deleteFollow: send(searchChannels.deleteFollow),
  exportTaskPiLogs: send("tasks:export-pi-logs"),
  focusSearchReports: read(searchChannels.reports),
  topicReports: list(searchChannels.topicReports),
  searchReadiness: send(searchChannels.readiness),
  openPlatformAccountAction: send(platformConnectionChannels.openAccountAction),
  startFocusSearch: send(searchChannels.start),
  retryFocusSearch: send(searchChannels.retry),
  cancelFocusSearch: send(searchChannels.cancel),
  addSearchCandidates: send(searchChannels.add),
  openSearchCandidate: send(searchChannels.open),
  preferences: read("preferences:view"),
  saveLanguage: send("preferences:save"),
  saveTaskBrowserVisible: send("preferences:save-task-browser"),
  unifiedTaskSnapshots: read(taskChannels.snapshots),
  taskActivities: send(taskChannels.activities),
  readingTasks: list(forwardingChannels.tasks),
  forwardingTasks: read(forwardingChannels.tasks),
  forwardingTask: send(forwardingChannels.task),
  addLink: send(forwardingChannels.add),
  retryForwarding: send(forwardingChannels.retry),
  cancelForwarding: send(forwardingChannels.cancel),
  openSource: send(forwardingChannels.openSource),
  openRepositoryLink: send(forwardingChannels.openRepositoryLink),
  telegramStatus: read(telegramChannels.status),
  saveTelegramBotToken: send(telegramChannels.saveToken),
  clearTelegramBotToken: read(telegramChannels.clearToken),
  verifyTelegramBot: read(telegramChannels.verifyBot),
  authorizeTelegramChat: send(telegramChannels.authorizeChat),
  revokeTelegramChat: send(telegramChannels.revokeChat),
  modelView: read(modelChannels.view),
  saveModel: send(modelChannels.save),
  loginModel: send(modelChannels.login),
  selectModelConnection: send(modelChannels.select),
  activateModelConnection: send(modelChannels.activate),
  removeModelConnection: send(modelChannels.remove),
  configureModelCatalog: send(modelChannels.configure),
  respondModelAuth: send(modelChannels.respond),
  openModelAuthUrl: send(modelChannels.openAuthUrl),
  cancelModelLogin: read(modelChannels.cancelLogin),
  refreshModels: send(modelChannels.refresh),
  checkModel: read(modelChannels.check),
  cancelModelCheck: read(modelChannels.cancelCheck),
  xStatus: read(xChannels.status),
  loginX: read(xChannels.login),
  logoutX: read(xChannels.logout),
  xhsStatus: read(xhsChannels.status),
  loginXhs: read(xhsChannels.login),
  logoutXhs: read(xhsChannels.logout),
  onChanged: subscribe(channels.changed),
};

if (process.argv.includes("--postrove-demo"))
  contextBridge.exposeInMainWorld("postroveDemo", true);
contextBridge.exposeInMainWorld("postrove", bridge);
