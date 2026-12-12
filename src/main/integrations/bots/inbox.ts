import { randomUUID } from "node:crypto";
import type {
  BotInboxState,
  BotMessage,
  InboxDelivery,
  InboxRepository,
} from "./contracts";
const received = "已收取，正在处理。你可以在 Postrove 中查看进度。";
const unsupported = {
  no_link: "请发送一条 HTTPS 网页链接。",
  multiple_links: "请每条消息只发送一个链接。",
  extra_text: "请单独发送链接，每条消息只提交一个。",
  unsupported: "请使用 HTTPS 网页链接，并单独发送。",
};

type Submission = BotInboxState["queuedForwarding"][number];

// JsonStore replaces the committed state on every successful write. Reuse its
// pending deliveries and counts without copying historical receipts into a view.
export function inboxProjection<Q extends Pick<Submission, "taskId" | "state">>(
  convert: (item: Q) => Submission,
) {
  type Inbox = Pick<
    BotInboxState,
    "inbound" | "authorizedChatIds" | "pendingChats"
  > & {
    queuedForwarding: Q[];
  };
  const project = (inbox: Inbox) => {
    const pending = inbox.inbound.filter(
      (r) => r.acknowledgement?.state === "pending",
    );
    const waiting = new Set(pending.map((r) => r.taskId));
    const queued: Submission[] = [];
    for (const task of inbox.queuedForwarding) {
      if (task.state === "queued") queued.push(convert(task));
      else waiting.delete(task.taskId);
    }
    const ready = pending.filter(
      (r) => r.outcome !== "queued" || !waiting.has(r.taskId),
    );
    return {
      deliveries: { queued, ready },
      status: {
        authorizedChatIds: inbox.authorizedChatIds,
        pendingChats: inbox.pendingChats,
        queued: queued.length,
        pendingAcknowledgements: pending.length,
      },
    };
  };
  const cache = new WeakMap<Inbox, ReturnType<typeof project>>();
  return (state: Inbox) => {
    const previous = cache.get(state);
    if (previous) return previous;
    const view = project(state);
    cache.set(state, view);
    return view;
  };
}
export const botView = inboxProjection<Submission>((task) => task);

/** Durable business receipt. Adapters acknowledge transport only after receive resolves.
 * Parsing and user-facing acknowledgements run through drain, outside event callbacks. */
export class BotInbox {
  private draining?: Promise<void>;
  constructor(
    private readonly store: InboxRepository,
    private readonly delivery: InboxDelivery,
  ) {}
  async receive(message: BotMessage) {
    const token =
      message.link.ok && message.link.xhsAccessToken
        ? await this.delivery.protect(message.link.xhsAccessToken)
        : undefined;
    await this.store.update((state) => {
      if (state.inbound.some((item) => item.inboundKey === message.key)) return;
      const seen = {
        chatId: message.chatId,
        title: message.title,
        ...(message.username ? { username: message.username } : {}),
        senderId: message.senderId,
        lastSeenAt: new Date().toISOString(),
      };
      const existing = state.pendingChats.find(
        (chat) => chat.chatId === message.chatId,
      );
      if (existing) Object.assign(existing, seen);
      else {
        state.pendingChats.push(seen);
        if (state.pendingChats.length > 500) state.pendingChats.shift();
      }
      const grant = state.grants[message.chatId];
      const authorized =
        state.authorizedChatIds.includes(message.chatId) &&
        (!grant?.senderId || grant.senderId === message.senderId) &&
        (!grant ||
          message.sentAt === undefined ||
          message.sentAt >= grant.since);
      const receipt = {
        inboundKey: message.key,
        chatId: message.chatId,
        messageId: message.messageId,
        ...(message.updateId !== undefined
          ? { updateId: message.updateId }
          : {}),
        receivedAt: new Date().toISOString(),
      };
      if (!authorized)
        state.inbound.push({ ...receipt, outcome: "unauthorized" });
      else if (!message.link.ok)
        state.inbound.push({
          ...receipt,
          outcome: "unsupported",
          acknowledgement: {
            text: unsupported[message.link.reason],
            state: "pending",
          },
        });
      else {
        const taskId = randomUUID();
        state.inbound.push({
          ...receipt,
          outcome: "queued",
          taskId,
          acknowledgement: { text: received, state: "pending" },
        });
        state.queuedForwarding.push({
          taskId,
          resultId: randomUUID(),
          sourceUrl: message.link.sourceUrl,
          messageKey: message.key,
          ...(token ? { xhsAccessTokenCiphertext: token } : {}),
          state: "queued",
          queuedAt: receipt.receivedAt,
        });
      }
    }, message.updateId);
  }
  async authorize(chatId: string) {
    await this.store.update((state) => {
      const chat = state.pendingChats.find((item) => item.chatId === chatId);
      if (!chat) throw new Error("该聊天尚未向机器人发送消息");
      if (state.authorizedChatIds.includes(chatId)) return;
      state.authorizedChatIds.push(chatId);
      state.grants[chatId] = {
        since: Date.now(),
        ...(chat.senderId ? { senderId: chat.senderId } : {}),
      };
    });
  }
  async revoke(chatId: string) {
    await this.store.update((state) => {
      state.authorizedChatIds = state.authorizedChatIds.filter(
        (id) => id !== chatId,
      );
      delete state.grants[chatId];
    });
  }
  drain() {
    if (this.draining) return this.draining;
    this.draining = this.deliver().finally(() => {
      this.draining = undefined;
    });
    return this.draining;
  }
  private async deliver() {
    for (const item of this.store.deliveries().queued) {
      let token: string | undefined;
      if (item.xhsAccessTokenCiphertext) {
        try {
          token = await this.delivery.reveal(item.xhsAccessTokenCiphertext);
        } catch {
          // A pending legacy credential blocks only its own receipt.
          continue;
        }
      }
      try {
        await this.delivery.submit({
          taskId: item.taskId,
          resultId: item.resultId,
          sourceUrl: item.sourceUrl,
          origin: { ...this.delivery.origin, messageKey: item.messageKey },
          ...(token ? { xhsAccessToken: token } : {}),
        });
        await this.store.update((state) => {
          const current = state.queuedForwarding.find(
            (q) => q.taskId === item.taskId,
          )!;
          current.state = "submitted";
          current.submittedAt = new Date().toISOString();
          delete current.xhsAccessTokenCiphertext;
        });
      } catch {
        break;
      }
    }
    for (const item of this.store.deliveries().ready) {
      try {
        await this.delivery.send(
          item.chatId,
          item.acknowledgement!.text,
          item.inboundKey,
        );
        await this.store.update((state) => {
          state.inbound.find(
            (r) => r.inboundKey === item.inboundKey,
          )!.acknowledgement!.state = "sent";
        });
      } catch {
        break;
      }
    }
  }
}
