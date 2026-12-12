import { z } from "zod";
import {
  botGrantSchema,
  botReceiptSchema,
  pendingChatSchema,
  submissionSchema,
} from "../bots/contracts";

export const telegramChatIdSchema = z.string().regex(/^-?\d{1,20}$/);

export const telegramPendingChatSchema = pendingChatSchema
  .omit({ senderId: true })
  .extend({ chatId: telegramChatIdSchema });

// Telegram has a numeric update cursor and accepts older nonqueued task references.
export const telegramInboundSchema = z
  .strictObject({
    ...botReceiptSchema.shape,
    inboundKey: z.string().min(1).max(100),
    updateId: z.number().int().nonnegative(),
    chatId: telegramChatIdSchema,
    messageId: z.number().int().positive(),
  })
  .refine((inbound) =>
    inbound.outcome === "queued"
      ? !!inbound.taskId && !!inbound.acknowledgement
      : inbound.outcome === "unsupported"
        ? !!inbound.acknowledgement
        : !inbound.acknowledgement &&
          (inbound.outcome !== "retired_by_reset" || !inbound.taskId),
  );

export const telegramQueuedForwardingSchema = submissionSchema.safeExtend({
  telegramMessageKey: z.string().min(1).max(100),
});

export const telegramStateSchema = z
  .object({
    version: z.literal(1),
    botUsername: z.string().min(1).max(100).optional(),
    updateOffset: z.number().int().nonnegative(),
    authorizedChatIds: z.array(telegramChatIdSchema).max(100),
    grants: z.record(z.string(), botGrantSchema).optional(),
    pendingChats: z.array(telegramPendingChatSchema).max(500),
    inbound: z.array(telegramInboundSchema).max(1_000_000),
    queuedForwarding: z.array(telegramQueuedForwardingSchema).max(1_000_000),
    connection: z
      .object({
        status: z.enum(["disconnected", "polling", "failed"]),
        lastPollAt: z.string().datetime().optional(),
        lastError: z.string().max(500).optional(),
      })
      .strict(),
  })
  .strict();

export const telegramMessageSchema = z
  .object({
    message_id: z.number().int().positive(),
    text: z.string().max(4096).optional(),
    caption: z.string().max(1024).optional(),
    entities: z.array(z.unknown()).optional(),
    caption_entities: z.array(z.unknown()).optional(),
    chat: z
      .object({
        id: z.number().int(),
        type: z.string().max(40).optional(),
        title: z.string().max(300).optional(),
        first_name: z.string().max(300).optional(),
        last_name: z.string().max(300).optional(),
        username: z.string().max(100).optional(),
      })
      .passthrough(),
  })
  .passthrough();

export const telegramUpdateSchema = z
  .object({
    update_id: z.number().int().nonnegative(),
    message: telegramMessageSchema.optional(),
  })
  .passthrough();

export type TelegramPendingChat = z.infer<typeof telegramPendingChatSchema>;
export type TelegramInbound = z.infer<typeof telegramInboundSchema>;
export type TelegramQueuedForwarding = z.infer<
  typeof telegramQueuedForwardingSchema
>;
export type TelegramState = z.infer<typeof telegramStateSchema>;
export type TelegramMessage = z.infer<typeof telegramMessageSchema>;
export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;
