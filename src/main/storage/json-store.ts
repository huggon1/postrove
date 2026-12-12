import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ZodType } from "zod";
import { renameWithRetry } from "./rename-with-retry";

export function writePrivateJson(file: string, value: unknown) {
  return writePrivateFile(file, JSON.stringify(value));
}

export async function writePrivateFile(
  file: string,
  content: string | Uint8Array,
) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, content, {
      mode: 0o600,
      flag: "wx",
    });
    await renameWithRetry(temporary, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST")
      await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

/** Single writer per profile file. A failed commit leaves the last durable snapshot readable. */
export class JsonStore<S> {
  private pending = Promise.resolve();
  constructor(
    private readonly file: string,
    private readonly schema: ZodType<S>,
    private state: S,
    private readonly readError: string,
  ) {}

  protected async read(normalize?: (state: S) => void) {
    try {
      const state = this.schema.parse(
        JSON.parse(await readFile(this.file, "utf8")),
      );
      normalize?.(state);
      this.state = state;
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw new Error(this.readError);
    }
  }

  async open() {
    await this.read();
  }

  // Project before cloning so a single lookup never copies the whole library.
  snapshot<T>(project: (state: Readonly<S>) => T): T;
  snapshot(): S;
  snapshot<T>(project?: (state: Readonly<S>) => T) {
    return structuredClone(project ? project(this.state) : this.state);
  }

  update(change: (state: S) => unknown) {
    const commit = this.pending.then(async () => {
      const draft = this.snapshot();
      await change(draft);
      const next = this.schema.parse(draft);
      await writePrivateJson(this.file, next);
      this.state = next;
    });
    this.pending = commit.catch(() => {});
    return commit;
  }
}
