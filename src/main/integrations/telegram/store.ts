import { JsonStore } from "../../storage/json-store";
import { telegramStateSchema, type TelegramState } from "./contracts";

export const emptyTelegramState = (): TelegramState => ({
  version: 1,
  updateOffset: 0,
  authorizedChatIds: [],
  pendingChats: [],
  inbound: [],
  queuedForwarding: [],
  connection: { status: "disconnected" },
});

export class TelegramStore extends JsonStore<TelegramState> {
  constructor(file: string) {
    super(
      file,
      telegramStateSchema,
      emptyTelegramState(),
      "Telegram 入队数据无法读取，原文件已保留",
    );
  }
}
