import { requests } from "../../ipc";
import { z } from "zod";
import { telegramChannels } from "../../../shared/ipc-contracts";
import type { TelegramCredentialStore } from "./credential-store";
import type { TelegramService } from "./service";

export function registerTelegramIpc(
  service: TelegramService,
  credentials: TelegramCredentialStore,
  expected: string,
  changed: () => void,
) {
  const chat = z.string().max(20);
  requests(
    expected,
    telegramChannels,
    {
      status: () => service.status(),
      saveToken: async (input) => {
        const token = z
          .string()
          .regex(/^\d{5,20}:[A-Za-z0-9_-]{20,200}$/)
          .parse(input);
        const bot = await service.validateToken(token);
        await service.stop();
        try {
          await credentials.setBotToken(token);
          await service.saveIdentity(bot.username);
        } finally {
          await service.start();
        }
        changed();
      },
      clearToken: async () => {
        await service.stop();
        await credentials.clearBotToken();
        await service.clearIdentity();
        changed();
      },
      verifyBot: () => service.verifyBot(),
      authorizeChat: (id) => service.authorizeChat(chat.parse(id)),
      revokeChat: (id) => service.revokeChat(chat.parse(id)),
    },
    {
      invalid: "无效的 Telegram 请求",
      failed: (error) =>
        error instanceof Error ? error.message : "Telegram 操作未完成",
    },
  );
}
