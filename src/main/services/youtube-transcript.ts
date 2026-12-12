import { chmod, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { transcriptSegmentSchema } from "../../shared/transcript-contracts";
import { videoSource, videoDescriptionReferences } from "./video-metadata";
import { CaptionReader, type CaptionAttempt } from "./caption-reader";
import type { VideoTranscriptResult } from "./video-transcript";
export { youtubeRuntimeVersion, type TranscriptRun } from "./video-runtime";
type Track = { language: string; kind: "creator" | "automatic" };
type Metadata = {
  id?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  description?: string;
  language?: string;
  duration?: number;
  subtitles?: Record<string, { ext?: string; url?: string }[]>;
  automatic_captions?: Record<string, { ext?: string; url?: string }[]>;
};
export function selectTranscriptTrack(metadata: Metadata): Track | undefined {
  const candidates: Track[] = [];
  for (const [kind, tracks] of [
    ["creator", metadata.subtitles],
    ["automatic", metadata.automatic_captions],
  ] as const)
    for (const [language, formats] of Object.entries(tracks ?? {})) {
      if (language === "live_chat" || !/^[A-Za-z0-9_-]{1,80}$/.test(language))
        continue;
      if (
        formats.some((format) => {
          try {
            return (
              format.ext === "json3" &&
              !!format.url &&
              !new URL(format.url).searchParams.has("tlang")
            );
          } catch {
            return false;
          }
        })
      )
        candidates.push({ language, kind });
    }
  const original = metadata.language?.replace(/-orig$/, "");
  return (
    candidates.find(
      (track) => track.kind === "creator" && track.language === original,
    ) ??
    candidates.find(
      (track) =>
        track.kind === "automatic" &&
        (track.language.endsWith("-orig") || track.language === original),
    ) ??
    candidates.find((track) => track.kind === "creator") ??
    candidates[0]
  );
}

/** json3 rolling captions repeat a window; remove only overlap in adjacent timed windows. */
export function normalizeTranscript(
  raw: string,
  videoId: string,
  duration?: number,
) {
  const input = JSON.parse(raw);
  if (!Array.isArray(input.events)) throw new Error("invalid_captions");
  const segments: Array<{
    id: string;
    start: number;
    end: number;
    text: string;
    url: string;
  }> = [];
  let previousText = "",
    previousEnd = -1;
  for (const event of input.events) {
    if (!Array.isArray(event.segs)) continue;
    const start = Number(event.tStartMs) / 1000;
    const length = Number(event.dDurationMs) / 1000;
    if (
      !Number.isFinite(start) ||
      start < 0 ||
      !Number.isFinite(length) ||
      length < 0
    )
      throw new Error("invalid_captions");
    if (duration !== undefined && start > duration + 2)
      throw new Error("invalid_caption_time");
    const end =
      duration === undefined
        ? start + length
        : Math.min(start + length, duration);
    const fullText = event.segs
      .map((segment: { utf8?: string }) => segment.utf8 ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!fullText) continue;
    let text = fullText;
    if (start < previousEnd && previousText) {
      let overlap = Math.min(previousText.length, text.length);
      while (
        overlap > 0 &&
        previousText.slice(-overlap) !== text.slice(0, overlap)
      )
        overlap--;
      if (
        overlap === text.length ||
        (overlap >= 4 &&
          (/\s/.test(text[overlap] ?? "") ||
            /[^\x00-\x7f]/.test(text.slice(0, overlap))))
      )
        text = text.slice(overlap).trim();
    }
    previousText = fullText;
    previousEnd = end;
    if (text)
      segments.push(
        transcriptSegmentSchema.parse({
          id: `segment-${segments.length + 1}`,
          start,
          end: Math.max(start, end),
          text,
          url: `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(start)}s`,
        }),
      );
  }
  if (!segments.length) throw new Error("empty_captions");
  return segments;
}
export class YoutubeTranscriptReader extends CaptionReader {
  protected readonly platform = "youtube";
  protected async extract({
    video,
    signal,
    key,
    directory,
    save,
    progress,
  }: CaptionAttempt): Promise<VideoTranscriptResult> {
    if (!(await this.available()))
      throw new Error("transcript_runtime_unavailable");
    const metadataBytes = await this.downloader.execute(
      video.url,
      directory,
      signal,
      ["--dump-single-json"],
    );
    await save("metadata.json", metadataBytes);
    const metadata: Metadata = JSON.parse(metadataBytes);
    if (metadata.id !== video.id)
      throw new Error("transcript_identity_changed");
    const track = selectTranscriptTrack(metadata);
    const details = {
      title: String(metadata.title || video.url),
      uploader: metadata.channel || metadata.uploader,
      description: metadata.description,
      duration:
        typeof metadata.duration === "number" &&
        Number.isFinite(metadata.duration) &&
        metadata.duration >= 0
          ? metadata.duration
          : undefined,
    };
    await progress("captions");
    if (!track) {
      if (!this.speech) throw new Error("transcript_captions_missing");
      return this.speech.read({
        video,
        metadata: details,
        directory,
        artifactKey: key,
        signal,
      });
    }
    await this.downloader.execute(video.url, directory, signal, [
      track.kind === "creator" ? "--write-subs" : "--write-auto-subs",
      "--sub-langs",
      track.language,
      "--sub-format",
      "json3",
      "--output",
      "captions.%(ext)s",
    ]);
    const names = (await readdir(directory)).filter((name) =>
      /^captions\.[A-Za-z0-9_-]+\.json3$/.test(name),
    );
    if (names.length !== 1)
      throw new Error("transcript_caption_artifact_missing");
    if ((await stat(join(directory, names[0]))).size > 20 * 1024 * 1024)
      throw new Error("transcript_output_limit");
    await chmod(join(directory, names[0]), 0o600);
    const captions = await readFile(join(directory, names[0]), "utf8");
    if (Buffer.byteLength(captions) > 20 * 1024 * 1024)
      throw new Error("transcript_output_limit");
    await save("captions.json3", captions);
    const segments = normalizeTranscript(captions, video.id, details.duration);
    const references = videoDescriptionReferences(
      details.description ?? "",
      video,
    );
    const source = videoSource(video, details, {
      ...track,
      segments,
      artifactKey: key,
    });
    await save("segments.json", segments);
    return { outcome: "content", source, references };
  }
}
