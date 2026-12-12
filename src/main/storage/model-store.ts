import { readFile, rm } from "node:fs/promises";
import { z } from "zod";
import { apiSettingsSchema } from "../../shared/model-contracts";
import type { LegacyReader } from "./legacy-secret";
import { writePrivateJson } from "./json-store";
const storedSchema = apiSettingsSchema.extend({ apiKey: z.string().min(1) });
function readConnection(value: unknown) {
  if ((value as { method?: string } | null)?.method !== "generic_api")
    return null;
  return storedSchema.parse(value);
}
export type StoredConnection = z.infer<typeof storedSchema>;
type MigrationCheck = (source: StoredConnection) => Promise<boolean>;
export interface ProtectedStorage {
  load(): Promise<StoredConnection | null>;
  save(value: StoredConnection): Promise<void>;
  retire?(matches: MigrationCheck): Promise<void>;
}
export class ModelStore implements ProtectedStorage {
  private imported?: Buffer;
  constructor(
    private file: string,
    private readLegacy?: LegacyReader,
  ) {}
  private get plainFile(): string {
    return this.file.endsWith(".enc")
      ? `${this.file.slice(0, -4)}.json`
      : `${this.file}.json`;
  }
  async load() {
    try {
      return readConnection(JSON.parse(await readFile(this.plainFile, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new Error("模型配置无法读取，原文件已保留");
    }
    if (!this.readLegacy) return null;
    let bytes: Buffer;
    try {
      bytes = await readFile(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new Error("模型配置读取失败");
    }
    try {
      const value = readConnection(JSON.parse(this.readLegacy(bytes)));
      if (value) {
        await this.save(value);
        this.imported = bytes;
      }
      return value;
    } catch {
      throw new Error("旧模型配置无法迁移，原文件已保留");
    }
  }
  async save(value: StoredConnection) {
    await writePrivateJson(this.plainFile, storedSchema.parse(value));
  }
  async retire(matches: MigrationCheck) {
    let raw: string;
    try {
      raw = await readFile(this.plainFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    const value = readConnection(JSON.parse(raw));
    if (!value || !(await matches(value))) return;
    const evidenceFile = this.plainFile.replace(/\.json$/, ".migrated.json");
    await writePrivateJson(evidenceFile, {
      method: value.method,
      modelId: value.modelId,
      baseUrl: value.baseUrl,
      api: value.api,
      migratedTo: "pi",
    });
    if ((await readFile(this.plainFile, "utf8")) !== raw) return;
    await rm(this.plainFile, { force: true });
    // A plaintext migration or a stale marker cannot authorize deleting another backup.
    const imported = this.imported;
    this.imported = undefined;
    if (imported && imported.equals(await readFile(this.file)))
      await rm(this.file, { force: true });
  }
}
