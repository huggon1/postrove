import { chmod, readFile, rm } from "node:fs/promises";
import {
  readLegacyToken,
  type LegacyReader,
} from "../../storage/legacy-secret";
import { writePrivateJson } from "../../storage/json-store";
import { z } from "zod";
import type { TelegramSecretCipher } from "./service";
import {
  encodeLocalIntegrationSecret,
  readLocalIntegrationSecret,
} from "../../storage/local-integration-secret";

const credentialFileSchema = z
  .object({
    version: z.literal(1),
    encryptedBotToken: z.string().min(1).max(4096),
  })
  .strict();
const localCredentialFileSchema = z
  .object({
    version: z.literal(2),
    botToken: z.string().regex(/^\d{5,20}:[A-Za-z0-9_-]{20,200}$/),
  })
  .strict();

export class TelegramCredentialStore implements TelegramSecretCipher {
  constructor(
    private readonly file: string,
    private readonly readLegacy?: LegacyReader,
  ) {}

  private get plainFile() {
    return this.file.endsWith(".enc")
      ? `${this.file.slice(0, -4)}.json`
      : `${this.file}.json`;
  }

  async setBotToken(rawToken: string) {
    const token = rawToken.trim();
    if (!localCredentialFileSchema.shape.botToken.safeParse(token).success)
      throw new Error("Telegram Bot Token 格式无效");
    await writePrivateJson(this.plainFile, { version: 2, botToken: token });
  }

  async getBotToken() {
    try {
      const parsed = localCredentialFileSchema.parse(
        JSON.parse(await readFile(this.plainFile, "utf8")),
      );
      await chmod(this.plainFile, 0o600);
      return parsed.botToken;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new Error("Telegram 本地凭据无法读取，原文件已保留");
    }
    if (!this.readLegacy) return;
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw new Error("Telegram 凭据无法读取");
    }
    try {
      const parsed = credentialFileSchema.parse(JSON.parse(raw));
      const token = readLegacyToken(parsed.encryptedBotToken, this.readLegacy);
      await this.setBotToken(token);
      return token;
    } catch {
      throw new Error("旧 Telegram 凭据无法迁移，原文件已保留");
    }
  }

  async clearBotToken() {
    await rm(this.plainFile, { force: true });
    await rm(this.file, { force: true });
    await rm(`${this.file}.tmp`, { force: true });
  }

  async encrypt(plainText: string) {
    return encodeLocalIntegrationSecret(plainText);
  }

  async decrypt(cipherText: string) {
    return readLocalIntegrationSecret(cipherText);
  }
}
