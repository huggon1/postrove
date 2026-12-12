import { randomUUID } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { readLegacyToken, type LegacyReader } from "./legacy-secret";
import { writePrivateJson } from "./json-store";
import { forwardingStateSchema } from "../services/forwarding/store";
import { telegramStateSchema } from "../integrations/telegram/contracts";

const localPrefix = "local-v1:";

export function encodeLocalIntegrationSecret(value: string): string {
  if (!value || value.length > 4000) throw new Error("待恢复令牌格式无效");
  return `${localPrefix}${value}`;
}

export function readLocalIntegrationSecret(value: string): string {
  if (!value.startsWith(localPrefix)) throw new Error("Invalid local token");
  const secret = value.slice(localPrefix.length);
  if (!secret || secret.length > 4000) throw new Error("待恢复令牌格式无效");
  return secret;
}

export async function migrateQueuedIntegrationSecrets(
  file: string,
  kind: "telegram" | "forwarding",
  readLegacy?: LegacyReader,
): Promise<void> {
  // The ordinary startup path leaves encrypted entries in place. The caller
  // validates each store once, even for libraries with large captured pages.
  if (!readLegacy) {
    try {
      await chmod(file, 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return;
  }
  let original: Buffer;
  try {
    original = await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw new Error(`${kind} 待恢复数据无法读取，原文件已保留`);
  }
  let state:
    | ReturnType<typeof telegramStateSchema.parse>
    | ReturnType<typeof forwardingStateSchema.parse>;
  try {
    const parsed: unknown = JSON.parse(original.toString("utf8"));
    state =
      kind === "telegram"
        ? telegramStateSchema.parse(parsed)
        : forwardingStateSchema.parse(parsed);
  } catch {
    throw new Error(`${kind} 待恢复数据格式无效，原文件已保留`);
  }
  const entries = "tasks" in state ? state.tasks : state.queuedForwarding;
  let migrated = false;
  for (const entry of entries) {
    const value = entry.xhsAccessTokenCiphertext;
    if (!value) continue;
    try {
      if (value.startsWith(localPrefix)) {
        readLocalIntegrationSecret(value);
        continue;
      }
    } catch {
      throw new Error(`${kind} 本地待恢复令牌格式无效，原文件已保留`);
    }
    try {
      entry.xhsAccessTokenCiphertext = encodeLocalIntegrationSecret(
        readLegacyToken(value, readLegacy),
      );
    } catch {
      throw new Error(`${kind} 旧待恢复令牌无法迁移，原文件已保留`);
    }
    migrated = true;
  }
  if (!migrated) {
    await chmod(file, 0o600);
    return;
  }
  try {
    await writeFile(`${file}.${randomUUID()}.legacy`, original, {
      flag: "wx",
      mode: 0o600,
    });
    await writePrivateJson(file, state);
  } catch {
    throw new Error(`${kind} 待恢复数据迁移未完成，原文件已保留`);
  }
}
