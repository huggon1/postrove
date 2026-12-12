/** Legacy imports are the only application operation allowed to open OS credential storage. */
interface LegacyStorage {
  isEncryptionAvailable(): boolean;
  getSelectedStorageBackend(): string;
  decryptString(bytes: Buffer): string;
}
export type LegacyReader = (bytes: Buffer) => string;

export const importingLegacySecrets = (env: NodeJS.ProcessEnv = process.env) =>
  env.POSTROVE_IMPORT_LEGACY_SECRETS === "1" && env.POSTROVE_EVAL_DENY_KEYCHAIN !== "1";

export function legacySecretReader(
  getStorage: () => LegacyStorage,
  env: NodeJS.ProcessEnv = process.env,
): LegacyReader | undefined {
  if (!importingLegacySecrets(env)) return;
  return (bytes) => {
    const storage = getStorage();
    if (
      !storage.isEncryptionAvailable() ||
      (process.platform === "linux" &&
        storage.getSelectedStorageBackend() === "basic_text")
    )
      throw new Error("旧凭据需要一次钥匙串读取");
    return storage.decryptString(bytes);
  };
}

export function readLegacyToken(raw: string, read: LegacyReader) {
  const bytes = Buffer.from(raw, "base64");
  if (!bytes.length || bytes.toString("base64") !== raw)
    throw new Error("旧令牌格式无效");
  return read(bytes);
}
