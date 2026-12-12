import { z } from "zod";
import { requests } from "../../ipc";
import {
  botChannels,
  botChannelSchema,
  type BotChannel,
  type BotStatus,
} from "../../../shared/bot-contracts";
export interface BotManagement {
  status(): BotStatus;
  save(value: unknown): Promise<void>;
  clear(): Promise<void>;
  verify(): Promise<void>;
  authorize(id: string): Promise<void>;
  revoke(id: string): Promise<void>;
  register(): Promise<void>;
  cancelRegistration(): void;
}
/** Registry dispatch keeps future providers out of the renderer and queue. */
export function registerBotIpc(
  registry: ReadonlyMap<BotChannel, BotManagement>,
  expected: string,
) {
  const service = (channel: unknown) => {
    const bot = registry.get(botChannelSchema.parse(channel));
    if (!bot) throw new Error("Unavailable channel");
    return bot;
  };
  const chat = z.string().min(1).max(220);
  requests(
    expected,
    botChannels,
    {
      status: (channel) => service(channel).status(),
      save: (channel, value) => service(channel).save(value),
      clear: (channel) => service(channel).clear(),
      verify: (channel) => service(channel).verify(),
      authorize: (channel, id) => service(channel).authorize(chat.parse(id)),
      revoke: (channel, id) => service(channel).revoke(chat.parse(id)),
      register: (channel) => service(channel).register(),
      cancelRegistration: (channel) => service(channel).cancelRegistration(),
    },
    {
      invalid: "无效的机器人请求",
      failed: "机器人操作未完成，请检查应用配置、发布状态和网络后重试",
    },
  );
}
