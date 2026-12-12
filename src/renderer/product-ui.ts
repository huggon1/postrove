import { visibleList } from "../shared/visible-list";
import type { FocusSearchReport } from "../shared/focus-search-contracts";
import { sourcePlatform } from "../shared/source-profiles";
import type { ReadingMaterial } from "../shared/reading-contracts";
import type { ModelReply } from "../shared/model-contracts";
import { bridge } from "./bridge";
import { t, tf } from "./i18n";

export interface UiForwardingReport {
  materials?: ReadingMaterial[];
  outputLanguage?: "zh-CN" | "en";
  materialId: string;
  taskId: string;
  title: string;
  platform: import("../shared/source-contracts").SourceContent["platform"];
  sourceUrl: string;
  sourceIdentity: string;
  fetchedAt: string;
  completedAt?: string;
  summary: string;
  reportState: "complete" | "partial" | "processing";
  stageLabel: string;
  taskMessage?: string;
}
export interface UiTask {
  taskId: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  phase: string;
  error?: string;
}
export interface UiContentWorkspace {
  reports: UiForwardingReport[];
  tasks: UiTask[];
  partialReports?: UiForwardingReport[];
}
export interface UiSettings {
  telegram: {
    botUsername?: string;
    configured: boolean;
    connected: boolean;
    status: string;
    chats: Array<{ chatId: string; label: string; allowed: boolean }>;
    pendingChats: Array<{ chatId: string; label: string; lastSeenAt: string }>;
    pendingCount: number;
    lastPollAt?: string;
    error?: string;
  };
}

export interface ProductUiBridge {
  uiTopics(): Promise<ModelReply<FocusSearchReport[]>>;
  uiContent(): Promise<ModelReply<UiContentWorkspace>>;
  uiSettings(): Promise<ModelReply<UiSettings>>;
  uiSaveTelegramToken(token: string): Promise<ModelReply<void>>;
  uiClearTelegramBotToken(): Promise<ModelReply<void>>;
  uiVerifyTelegramBot(): Promise<ModelReply<void>>;
  uiAuthorizeTelegramChat(chatId: string): Promise<ModelReply<void>>;
  uiRevokeTelegramChat(chatId: string): Promise<ModelReply<void>>;
}
const failed = <T>(message: string): ModelReply<T> => ({ ok: false, message });

export function productUiBridge(): ProductUiBridge {
  const missing = () => t("状态读取失败");
  const reading = visibleList(
    bridge.readingTasks,
    (summary, content) => ({ ...summary, content }),
    missing,
  );
  const replyOperation = async <T>(
    operation: (() => Promise<ModelReply<T>>) | undefined,
    name: string,
  ) => (operation ? operation() : failed<T>(tf("{0} 服务尚未连接。", name)));
  return {
    uiTopics: bridge.topicReports
      ? visibleList(
          bridge.topicReports,
          ({ submissions }, body) => ({ ...body, submissions }),
          missing,
        )
      : bridge.focusSearchReports,
    uiContent: async () => {
      const forwardingReply = await reading();
      if (!forwardingReply.ok) return forwardingReply;
      const summaries = forwardingReply.value;
      const reports: UiForwardingReport[] = [];
      const partialReports: UiForwardingReport[] = [];
      for (const summary of summaries) {
        const { content } = summary;
        const { materials, outputLanguage } = content;
        const report: UiForwardingReport = {
          materials,
          outputLanguage,
          materialId: summary.materialId,
          taskId: summary.taskId,
          title: content.title || materials?.[0]?.title || summary.sourceUrl,
          platform: content.platform ?? sourcePlatform(summary.sourceUrl),
          sourceUrl: summary.sourceUrl,
          sourceIdentity:
            content.sourceIdentity ?? new URL(summary.sourceUrl).hostname,
          fetchedAt: summary.createdAt,
          completedAt: summary.finishedAt,
          summary: materials?.[0]?.summary ?? "",
          reportState:
            summary.state === "completed"
              ? "complete"
              : ["running", "queued"].includes(summary.state)
                ? "processing"
                : "partial",
          stageLabel: summary.phase,
          taskMessage: summary.message,
        };
        if (content.hasReport) reports.push(report);
        else partialReports.push(report);
      }
      const tasks: UiTask[] = summaries.map((summary) => ({
        taskId: summary.taskId,
        status: summary.state,
        phase: summary.phase,
        error: summary.message,
      }));
      return { ok: true, value: { tasks, reports, partialReports } };
    },
    uiSettings: async () => {
      if (!bridge.telegramStatus)
        return failed(t("Telegram 设置服务尚未连接。"));
      const telegramReply = await bridge.telegramStatus();
      if (!telegramReply.ok) return telegramReply;
      const telegram = telegramReply.value;
      const chatTitle = new Map(
        telegram.pendingChats.map((chat) => [chat.chatId, chat.title]),
      );
      return {
        ok: true,
        value: {
          telegram: {
            botUsername: telegram.botUsername,
            configured: telegram.configured,
            connected: telegram.status === "polling",
            status:
              telegram.status === "polling"
                ? t("正在接收消息")
                : telegram.status === "failed"
                  ? t("连接失败")
                  : telegram.configured
                    ? t("等待接收消息")
                    : t("未连接"),
            chats: telegram.authorizedChatIds.map((chatId) => ({
              chatId,
              label: chatTitle.get(chatId) ?? chatId,
              allowed: true,
            })),
            pendingChats: telegram.pendingChats
              .filter(
                (chat) => !telegram.authorizedChatIds.includes(chat.chatId),
              )
              .map((chat) => ({
                chatId: chat.chatId,
                label: chat.title || chat.username || chat.chatId,
                lastSeenAt: chat.lastSeenAt,
              })),
            pendingCount: telegram.queued + telegram.pendingAcknowledgements,
            lastPollAt: telegram.lastPollAt,
            error: telegram.lastError,
          },
        },
      };
    },
    uiSaveTelegramToken: (token) =>
      replyOperation(
        bridge.saveTelegramBotToken
          ? () => bridge.saveTelegramBotToken!(token)
          : undefined,
        t("保存 Telegram 凭据"),
      ),
    uiClearTelegramBotToken: () =>
      replyOperation(
        bridge.clearTelegramBotToken
          ? () => bridge.clearTelegramBotToken!()
          : undefined,
        t("清除 Telegram 凭据"),
      ),
    uiVerifyTelegramBot: async () => {
      const reply = await replyOperation(
        bridge.verifyTelegramBot
          ? () => bridge.verifyTelegramBot!()
          : undefined,
        t("验证 Telegram Bot"),
      );
      return reply.ok ? { ok: true, value: undefined } : reply;
    },
    uiAuthorizeTelegramChat: (chatId) =>
      replyOperation(
        bridge.authorizeTelegramChat
          ? () => bridge.authorizeTelegramChat!(chatId)
          : undefined,
        t("授权 Telegram 聊天"),
      ),
    uiRevokeTelegramChat: (chatId) =>
      replyOperation(
        bridge.revokeTelegramChat
          ? () => bridge.revokeTelegramChat!(chatId)
          : undefined,
        t("撤销 Telegram 聊天"),
      ),
  };
}
