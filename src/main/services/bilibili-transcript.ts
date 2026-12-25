import {
  videoTimestampUrl,
  type VideoIdentity,
} from "../../shared/video-contracts";
import { transcriptSegmentSchema } from "../../shared/transcript-contracts";
import { videoSource, videoDescriptionReferences } from "./video-metadata";
import { fetchBilibiliJson, bilibiliJsonUrl } from "./video-session";
import { CaptionReader, type CaptionAttempt } from "./caption-reader";
import type { VideoTranscriptResult } from "./video-transcript";
const maxBytes = 20 * 1024 * 1024;
type Subtitle = { ext?: string; data?: string };
type Metadata = {
  id?: string;
  _type?: string;
  subtitles?: Record<string, Subtitle[]>;
};
const numericId = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? String(value)
    : typeof value === "string" && /^[1-9]\d{0,19}$/.test(value)
      ? value
      : undefined;
function apiData(raw: any) {
  if (raw?.code === -101) throw new Error("bilibili_login_required");
  if (typeof raw?.code === "number" && raw.code !== 0)
    throw new Error(`bilibili_api_${raw.code}`);
  if (raw?.code !== 0 || !raw.data || typeof raw.data !== "object")
    throw new Error("transcript_extraction_failed");
  return raw.data;
}
function coverImage(raw: unknown, title: string) {
  if (typeof raw !== "string") return [];
  try {
    const url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password ||
      !url.hostname.endsWith(".hdslb.com")
    )
      return [];
    url.protocol = "https:";
    return [{ imageId: "bilibili-cover", url: url.href, alt: title }];
  } catch {
    return [];
  }
}
export function selectBilibiliTrack(
  metadata: Metadata,
): { language: string; srt: string } | undefined {
  const tracks = Object.entries(metadata.subtitles ?? {}).flatMap(
    ([language, formats]) =>
      language !== "danmaku" && /^[A-Za-z0-9_-]{1,80}$/.test(language)
        ? formats
            .filter(
              (format) =>
                format.ext === "srt" &&
                typeof format.data === "string" &&
                format.data.trim(),
            )
            .map((format) => ({ language, srt: format.data! }))
        : [],
  );
  return (
    tracks.find((track) => /^(?:zh|ai-zh)(?:-|$)/.test(track.language)) ??
    tracks[0]
  );
}
function seconds(raw: string) {
  const match = raw.match(/^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/);
  if (!match) throw new Error("invalid_captions");
  return (
    Number(match[1]) * 3600 +
    Number(match[2]) * 60 +
    Number(match[3]) +
    Number(match[4]) / 1000
  );
}
export function normalizeSrt(
  raw: string,
  video: VideoIdentity,
  duration?: number,
) {
  if (Buffer.byteLength(raw) > maxBytes)
    throw new Error("transcript_output_limit");
  const segments = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((cue, index) => {
      const lines = cue.split("\n");
      if (/^\d+$/.test(lines[0])) lines.shift();
      const time = lines
        .shift()
        ?.match(
          /^(\d{2,}:[0-5]\d:[0-5]\d[,.]\d{3})\s*-->\s*(\d{2,}:[0-5]\d:[0-5]\d[,.]\d{3})$/,
        );
      if (!time) throw new Error("invalid_captions");
      const start = seconds(time[1]),
        end = seconds(time[2]);
      if (end < start || (duration !== undefined && start > duration + 2))
        throw new Error("invalid_caption_time");
      return transcriptSegmentSchema.parse({
        id: `segment-${index + 1}`,
        start,
        end:
          duration === undefined
            ? end
            : Math.max(start, Math.min(end, duration)),
        text: lines.join("\n").trim(),
        url: videoTimestampUrl(video, start),
      });
    });
  if (!segments.length || segments.length > 100_000)
    throw new Error("empty_captions");
  return segments;
}
function srtTime(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new Error("invalid_captions");
  const ms = Math.round(value * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}
function subtitleSrt(raw: any) {
  if (!Array.isArray(raw?.body) || raw.body.length > 100_000)
    throw new Error("invalid_captions");
  return raw.body
    .map((line: any, index: number) => {
      if (typeof line.content !== "string") throw new Error("invalid_captions");
      return `${index + 1}\n${srtTime(line.from)} --> ${srtTime(line.to)}\n${line.content}\n`;
    })
    .join("\n");
}

export class BilibiliTranscriptReader extends CaptionReader {
  protected readonly platform = "bilibili";
  protected async extract(
    attempt: CaptionAttempt,
  ): Promise<VideoTranscriptResult> {
    const { video, key, directory, signal, budget, session, save, progress } =
      attempt;
    const getJson = (url: string) =>
      session
        ? session.getJson(bilibiliJsonUrl(url).href, budget)
        : fetchBilibiliJson(url, budget);
    await progress("source");
    const query = video.id.startsWith("BV")
      ? `bvid=${video.id}`
      : `aid=${video.id.slice(2)}`;
    const view = apiData(
      await getJson(`https://api.bilibili.com/x/web-interface/view?${query}`),
    );
    if (
      video.id.startsWith("BV")
        ? view.bvid !== video.id
        : numericId(view.aid) !== video.id.slice(2)
    )
      throw new Error("transcript_identity_changed");
    if (
      typeof view.bvid !== "string" ||
      !/^BV[A-Za-z0-9]{10}$/.test(view.bvid) ||
      !numericId(view.aid)
    )
      throw new Error("transcript_identity_changed");
    const page = Array.isArray(view.pages)
      ? view.pages.find((page: any) => page.page === video.part)
      : undefined;
    const cid = numericId(
      page?.cid ?? (video.part === 1 ? view.cid : undefined),
    );
    if (!cid) throw new Error("transcript_identity_changed");
    Object.assign(video, { cid, aid: numericId(view.aid), bvid: view.bvid });
    const duration =
      typeof page?.duration === "number" &&
      Number.isFinite(page.duration) &&
      page.duration >= 0
        ? page.duration
        : undefined;
    // Keep public source metadata; signed media URLs and session state stay out of packages.
    const title = String(view.title ?? video.url).slice(0, 500);
    const metadata = {
      video,
      bvid: view.bvid,
      aid: numericId(view.aid),
      title,
      uploader: String(view.owner?.name ?? "").slice(0, 300),
      description: String(view.desc ?? "").slice(0, 300_000),
      partTitle:
        typeof page?.part === "string" ? page.part.slice(0, 500) : undefined,
      images: coverImage(view.pic, title),
      duration,
    };
    await save("metadata.json", metadata);
    const references = videoDescriptionReferences(metadata.description, video);
    await save(
      "source.json",
      videoSource(video, metadata, undefined, {
        note: "Metadata captured; transcript pending. Visual coverage: unknown.",
      }),
    );
    await save("references.json", references);
    attempt.stage = "readiness";
    if (!(await this.available()))
      throw new Error("transcript_runtime_unavailable");
    await progress("captions");
    let track: ReturnType<typeof selectBilibiliTrack> = undefined;
    let extractorFailure: string | undefined;
    try {
      const bytes = await this.downloader.execute(
        video.url,
        directory,
        budget,
        [
          "--write-subs",
          "--sub-langs",
          "all,-danmaku",
          "--sub-format",
          "srt",
          "--dump-single-json",
        ],
      );
      if (Buffer.byteLength(bytes) > maxBytes)
        throw new Error("transcript_output_limit");
      const extracted: Metadata = JSON.parse(bytes);
      const bvid = String(view.bvid);
      if (
        extracted._type === "playlist" ||
        ![
          `${bvid}_p${video.part}`,
          ...(video.part === 1 ? [bvid] : []),
        ].includes(extracted.id ?? "")
      )
        throw new Error("transcript_identity_changed");
      track = selectBilibiliTrack(extracted);
    } catch (error) {
      if (
        budget.aborted ||
        (error instanceof Error &&
          /^(transcript_identity_changed|transcript_output_limit)$/.test(
            error.message,
          ))
      )
        throw error;
      extractorFailure = "transcript_extraction_failed";
    }
    if (!track) {
      const rawPlayer = (await getJson(
        `https://api.bilibili.com/x/player/wbi/v2?bvid=${view.bvid}&cid=${cid}`,
      )) as { code?: number };
      const player =
        rawPlayer?.code === -101 && this.speech
          ? { need_login_subtitle: true }
          : apiData(rawPlayer);
      if (player.cid !== undefined && numericId(player.cid) !== cid)
        throw new Error("transcript_identity_changed");
      const subtitles: any[] = Array.isArray(player.subtitle?.subtitles)
        ? player.subtitle.subtitles
        : [];
      const listed = subtitles.filter(
        (sub) =>
          typeof sub.lan === "string" &&
          /^[A-Za-z0-9_-]{1,80}$/.test(sub.lan) &&
          typeof sub.subtitle_url === "string" &&
          sub.subtitle_url,
      );
      const selected =
        listed.find((sub) => /^(?:zh|ai-zh)(?:-|$)/.test(sub.lan)) ?? listed[0];
      await save("metadata.json", {
        ...metadata,
        needLoginSubtitle: player.need_login_subtitle === true,
        subtitleLanguages: listed.map((sub) => sub.lan),
        ...(extractorFailure ? { extractorFailure } : {}),
      });
      if (!selected && this.speech) {
        return this.speech.read({
          video,
          metadata,
          directory,
          artifactKey: key,
          signal,
          session,
        });
      }
      if (!selected)
        throw new Error(
          player.need_login_subtitle === true
            ? "need_login_subtitle"
            : "bilibili_subtitles_unavailable",
        );
      const subtitleUrl = selected.subtitle_url.startsWith("//")
        ? `https:${selected.subtitle_url}`
        : selected.subtitle_url;
      const raw = await getJson(subtitleUrl);
      await save("captions.json", raw);
      track = { language: selected.lan, srt: subtitleSrt(raw) };
    }
    if (budget.aborted) throw new Error("transcript_timeout");
    await save("captions.srt", track.srt);
    const segments = normalizeSrt(track.srt, video, duration);
    await save("segments.json", segments);
    const kind = track.language.startsWith("ai-") ? "automatic" : "unknown";
    const source = videoSource(video, metadata, {
      kind,
      language: track.language,
      segments,
      artifactKey: key,
    });
    if (budget.aborted) throw new Error("transcript_timeout");
    return { outcome: "content", source, references };
  }
}
