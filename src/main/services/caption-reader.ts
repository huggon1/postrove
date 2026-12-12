import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  readingDiagnosticSchema,
  type ReadingStage,
} from "../../shared/reading-diagnostics";
import { transcriptDiagnostic } from "../../shared/reading-observations";
import {
  videoArtifactKey,
  videoIdentity,
  type VideoIdentity,
} from "../../shared/video-contracts";
import { writePrivateFile } from "../storage/json-store";
import { readVideoCheckpoint } from "./video-checkpoint";
import {
  VideoDownloader,
  youtubeRuntimeVersion,
  type TranscriptRun,
} from "./video-runtime";
import type { VideoSpeechFallback } from "./video-speech";
import type {
  VideoReadSession,
  VideoTranscriptReader,
  VideoTranscriptResult,
} from "./video-transcript";

export interface CaptionAttempt {
  video: VideoIdentity;
  key: string;
  directory: string;
  signal: AbortSignal;
  budget: AbortSignal;
  session?: VideoReadSession;
  stage: ReadingStage;
  save(name: string, value: unknown): Promise<void>;
  progress(stage: ReadingStage): Promise<void>;
}

/** One writer per attempt. A restart only retries missing resources that became available. */
export abstract class CaptionReader implements VideoTranscriptReader {
  protected abstract readonly platform: "youtube" | "bilibili";
  private pending = new Map<string, Promise<VideoTranscriptResult>>();
  constructor(
    private root: string,
    readonly evidenceRoot: string,
    private run?: TranscriptRun,
    protected speech?: Pick<VideoSpeechFallback, "read" | "ready">,
  ) {}
  protected get downloader() {
    return new VideoDownloader(
      this.root,
      this.run,
      this.platform === "youtube",
    );
  }
  available() {
    return this.downloader.available();
  }
  protected abstract extract(
    attempt: CaptionAttempt,
  ): Promise<VideoTranscriptResult>;

  async read(
    raw: string,
    attemptId: string,
    signal: AbortSignal,
    session?: VideoReadSession,
  ) {
    const video = videoIdentity(raw);
    if (video?.platform !== this.platform)
      throw new Error("Invalid transcript identity");
    const key = videoArtifactKey(attemptId, video);
    const current = this.pending.get(key);
    if (current && signal.aborted) throw new Error("Cancelled");
    if (current) return current;
    const directory = join(this.evidenceRoot, key);
    const task: CaptionAttempt = {
      video,
      key,
      directory,
      signal,
      session,
      stage: "readiness",
      // Bilibili performs several requests as one operation. Speech has its own budget.
      budget:
        this.platform === "bilibili"
          ? AbortSignal.any([signal, AbortSignal.timeout(75_000)])
          : signal,
      save: (name, value) =>
        writePrivateFile(
          join(directory, name),
          typeof value === "string" ? value : JSON.stringify(value),
        ),
      progress: async (stage) => {
        task.stage = stage;
        await this.state(task, { state: "running" });
      },
    };
    const operation = this.capture(task).finally(() =>
      this.pending.delete(key),
    );
    this.pending.set(key, operation);
    return operation;
  }
  private state(task: CaptionAttempt, fields: object) {
    return task.save("reader-attempt.json", {
      ...fields,
      stage: task.stage,
      video: task.video,
      videoId: task.video.id,
      runtime:
        this.platform === "youtube"
          ? youtubeRuntimeVersion
          : { downloader: youtubeRuntimeVersion.downloader },
      at: new Date().toISOString(),
    });
  }
  private async resume({
    directory,
    video,
    key,
  }: CaptionAttempt): Promise<VideoTranscriptResult | undefined> {
    let saved;
    try {
      saved = JSON.parse(
        await readFile(join(directory, "reader-attempt.json"), "utf8"),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    const complete = saved.state === "completed";
    const diagnostic = readingDiagnosticSchema.safeParse(saved.diagnostic).data;
    if (
      (saved.reason === "transcript_runtime_unavailable" &&
        (await this.available())) ||
      (complete &&
        diagnostic?.category === "readiness" &&
        (await this.speech?.ready()))
    )
      return;
    const checkpoint = await readVideoCheckpoint(
      directory,
      video,
      key,
      complete,
    );
    if (checkpoint)
      return diagnostic ? { ...checkpoint, diagnostic } : checkpoint;
    return {
      outcome: "unavailable",
      reason:
        saved.state === "unavailable" ? saved.reason : "transcript_interrupted",
    };
  }
  private async capture(task: CaptionAttempt): Promise<VideoTranscriptResult> {
    const saved = await this.resume(task);
    if (saved && task.signal.aborted) throw new Error("Cancelled");
    if (saved) return saved;
    const { signal, budget, save } = task;
    await task.progress("readiness");
    try {
      if (signal.aborted) throw new Error("Cancelled");
      const result = await this.extract(task);
      if (result.outcome === "content") {
        await save("references.json", result.references);
        await save("source.json", result.source);
        await this.state(task, {
          state: "completed",
          diagnostic: result.diagnostic,
        });
      } else
        await this.state(task, { state: "unavailable", reason: result.reason });
      return result;
    } catch (error) {
      const reason = signal.aborted
        ? "cancelled"
        : budget.aborted
          ? "transcript_timeout"
          : error instanceof Error &&
              /^(?:(?:transcript_|bilibili_|invalid_|empty_)[a-z0-9_-]{1,64}|need_login_subtitle)$/.test(
                error.message,
              )
            ? error.message
            : "transcript_extraction_failed";
      const diagnostic =
        this.platform === "bilibili"
          ? { ...transcriptDiagnostic(reason), stage: task.stage }
          : undefined;
      await this.state(task, { state: "unavailable", reason, diagnostic });
      if (signal.aborted) throw new Error("Cancelled");
      const checkpoint = await readVideoCheckpoint(
        task.directory,
        task.video,
        task.key,
      );
      if (checkpoint?.outcome === "content" && diagnostic) {
        checkpoint.source.completenessNote = `Saved metadata and available transcript. Capture: ${reason}. Visual coverage: unknown.`;
        await save("source.json", checkpoint.source);
        return { ...checkpoint, diagnostic };
      }
      return checkpoint ?? { outcome: "unavailable", reason };
    }
  }
}
