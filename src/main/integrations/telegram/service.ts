import { setTimeout as delay } from "node:timers/promises";
import { BotInbox } from "../bots/inbox";
import { telegramInboxRepository, telegramView } from "./inbox-repository";
import { TelegramBotClient } from "./bot-client";
import {
  telegramChatIdSchema,
  type TelegramMessage,
  type TelegramUpdate,
} from "./contracts";
import { parseSingleTelegramLink } from "./link-parser";
import { TelegramStore } from "./store";
import type {
  TelegramStatus,
  TelegramForwardingSubmission,
} from "../../../shared/telegram-contracts";
export type { TelegramStatus } from "../../../shared/telegram-contracts";

export interface TelegramSecretCipher {
  encrypt(plainText: string): Promise<string>;
  decrypt(cipherText: string): Promise<string>;
}

export type TelegramQueuedRequest = TelegramForwardingSubmission;

export interface TelegramQueueSink {
  submit(request: TelegramQueuedRequest): Promise<void>;
}

function chatTitle(message: TelegramMessage) {
  return (
    message.chat.title ||
    [message.chat.first_name, message.chat.last_name]
      .filter(Boolean)
      .join(" ") ||
    message.chat.username ||
    message.chat.id.toString()
  );
}

export class TelegramService {
  private running = false;
  private closed = false;
  private inbox: BotInbox;
  private deliverySignal?: AbortSignal;
  private loop?: Promise<void>;
  private controller?: AbortController;

  constructor(
    private readonly store: TelegramStore,
    private readonly getBotToken: () => Promise<string | undefined>,
    cipher: TelegramSecretCipher,
    sink: TelegramQueueSink,
    private readonly request: typeof fetch = fetch,
    private readonly changed: () => void = () => {},
  ) {
    this.inbox = new BotInbox(telegramInboxRepository(store), {
      origin: { channel: "telegram", accountId: "legacy-telegram" },
      protect: (value) => cipher.encrypt(value),
      reveal: (value) => cipher.decrypt(value),
      submit: (request) =>
        sink.submit({
          taskId: request.taskId,
          resultId: request.resultId,
          sourceUrl: request.sourceUrl,
          entry: "telegram",
          telegramMessageKey: request.origin.messageKey,
          xhsAccessToken: request.xhsAccessToken,
        }),
      send: async (chatId, text) => {
        const client = await this.client();
        if (!client) throw new Error("Bot disconnected");
        await client.sendMessage(chatId, text, this.deliverySignal);
      },
    });
  }

  private async client() {
    const token = await this.getBotToken();
    if (!token) return undefined;
    return new TelegramBotClient(token, this.request);
  }

  async status(): Promise<TelegramStatus> {
    const token = await this.getBotToken();
    return this.store.snapshot((state) => {
      const { status, lastPollAt, lastError } = state.connection;
      return {
        ...telegramView(state).status,
        botUsername: token ? state.botUsername : undefined,
        configured: !!token,
        status:
          !token || (status === "polling" && !this.running)
            ? "disconnected"
            : status,
        lastPollAt,
        ...(token && lastError ? { lastError } : {}),
      };
    });
  }

  async verifyBot() {
    const client = await this.client();
    if (!client) throw new Error("请先保存 Telegram Bot Token");
    const bot = await client.getMe();
    await this.store.update((state) => {
      state.botUsername = bot.username;
      state.connection = { status: this.running ? "polling" : "disconnected" };
    });
    this.changed();
    return { username: bot.username ?? bot.first_name };
  }

  validateToken(token: string) {
    return new TelegramBotClient(token, this.request).getMe();
  }

  async saveIdentity(username?: string) {
    await this.store.update((state) => {
      state.botUsername = username;
    });
    this.changed();
  }

  async clearIdentity() {
    await this.store.update((state) => {
      delete state.botUsername;
    });
  }

  async authorizeChat(rawChatId: string) {
    await this.inbox.authorize(telegramChatIdSchema.parse(rawChatId));
    this.changed();
  }
  async revokeChat(rawChatId: string) {
    await this.inbox.revoke(telegramChatIdSchema.parse(rawChatId));
    this.changed();
  }
  private persistUpdate({ message, update_id }: TelegramUpdate) {
    if (!message)
      return this.store.update((s) => {
        s.updateOffset = Math.max(s.updateOffset, update_id + 1);
      });
    const chatId = String(message.chat.id);
    return this.inbox.receive({
      key: `${chatId}:${message.message_id}`,
      chatId,
      messageId: message.message_id,
      updateId: update_id,
      title: chatTitle(message),
      username: message.chat.username,
      link: parseSingleTelegramLink(message),
    });
  }
  async drainQueuedForwarding() {
    await this.inbox.drain();
    this.changed();
  }

  async pollOnce(timeoutSeconds = 0, signal?: AbortSignal) {
    this.deliverySignal = signal;
    const client = await this.client();
    if (signal?.aborted) return;
    if (!client) {
      this.running = false;
      await this.store.update((state) => {
        state.connection = { status: "disconnected" };
      });
      this.changed();
      return;
    }
    if (this.store.snapshot((s) => s.connection.status) !== "polling") {
      await this.store.update((state) => {
        state.connection.status = "polling";
      });
      if (signal?.aborted) return;
      this.changed();
    }
    try {
      const offset = this.store.snapshot((s) => s.updateOffset);
      const updates = await client.getUpdates(offset, timeoutSeconds, signal);
      for (const update of updates) await this.persistUpdate(update);
      await this.drainQueuedForwarding();

      await this.store.update((state) => {
        state.connection = {
          status: "polling",
          lastPollAt: new Date().toISOString(),
        };
      });
      this.changed();
    } catch (error) {
      if (signal?.aborted) return;
      const lastError =
        error instanceof Error && error.message.length <= 500
          ? error.message
          : "Telegram 接收失败";
      await this.store.update((state) => {
        state.connection = { status: "failed", lastError };
      });
      this.changed();
      throw new Error(lastError);
    }
  }

  start() {
    if (this.closed || this.running) return;
    this.running = true;
    this.controller = new AbortController();
    this.loop = this.runLoop(this.controller.signal);
  }

  private async runLoop(signal: AbortSignal) {
    while (this.running && !signal.aborted) {
      try {
        await this.pollOnce(20, signal);
      } catch {
        if (signal.aborted) break;
        await delay(5000, undefined, { signal }).catch(() => {});
      }
    }
  }

  shutdown() {
    this.closed = true;
    return this.stop();
  }

  async stop() {
    this.running = false;
    this.controller?.abort();
    await this.loop;
    await this.inbox.drain();
    this.loop = undefined;
    this.controller = undefined;
    if (this.store.snapshot((s) => s.connection.status) === "polling")
      await this.store.update((state) => {
        state.connection = { status: "disconnected" };
      });
  }
}
