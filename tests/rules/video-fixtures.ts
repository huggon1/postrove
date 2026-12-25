import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { youtubeRuntimeVersion } from "../../src/main/services/video-runtime";
import type {
  VideoTranscriptReader,
  VideoReadSession,
} from "../../src/main/services/video-transcript";
import type { SourceContent } from "../../src/shared/source-contracts";
import { scratch } from "./fixtures";

// Only YouTube checks for a JS runtime. All extractors use injected process runners.
export async function videoRuntime(t: TestContext, programs = ["yt-dlp"]) {
  const root = await scratch(t);
  const runtimeRoot = join(root, "runtime"),
    evidenceRoot = join(root, "evidence");
  const bin = join(runtimeRoot, "youtube");
  const manifest = join(bin, "runtime.json");
  await mkdir(bin, { recursive: true });
  await writeFile(manifest, JSON.stringify(youtubeRuntimeVersion));
  for (const name of programs) {
    const file = process.platform === "win32" ? name + ".exe" : name;
    await writeFile(join(bin, file), "fixture", { mode: 0o700 });
  }
  return { root, runtimeRoot, evidenceRoot, manifest };
}

// One immutable request identity. Replays call the same real reader. The test
// supplies the expected artifact path independently of the production key builder.
export function videoAttempt(
  reader: VideoTranscriptReader,
  url: string,
  evidenceRoot: string,
  key: string,
  session?: VideoReadSession,
) {
  const attempt = randomUUID();
  const directory = join(evidenceRoot, attempt, key);
  const read = (signal = new AbortController().signal) =>
    reader.read(url, attempt, signal, session);
  async function content(signal?: AbortSignal) {
    const result = await read(signal);
    assert.equal(result.outcome, "content");
    return result;
  }
  return {
    attempt,
    read,
    content,
    directory,
    file: (name: string) => readFile(join(directory, name), "utf8"),
  };
}

export async function publishReading(
  root: string,
  evidenceRoot: string,
  attemptId: string,
  sourceUrl: string,
  state: "completed" | "cancelled" | "failed",
  source?: SourceContent,
) {
  const { ResultPublisher } =
    await import("../../src/main/services/result-publisher");
  const publisher = new ResultPublisher(
    join(root, "results"),
    undefined,
    evidenceRoot,
  );
  const now = new Date().toISOString();
  await publisher.publishReading({
    task: {
      taskId: randomUUID(),
      resultId: randomUUID(),
      materialId: randomUUID(),
      attemptId,
      target: { sourceUrl, entry: "app" },
      state,
      activities: [],
      phase: state,
      createdAt: now,
      updatedAt: now,
      finishedAt: now,
    },
    partial: {
      materials: source
        ? [
            {
              id: "main",
              role: "main",
              url: sourceUrl,
              title: "Fixture",
              source,
              chunks: [],
              summary: "",
              state: "partial",
            },
          ]
        : [],
    },
  });
  const directory = join(root, "results", "reading", attemptId);
  const manifest = JSON.parse(
    await readFile(join(directory, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.status, state);
  assert.equal(manifest.runId, attemptId);
  return { directory, manifest };
}
