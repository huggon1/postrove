import { randomUUID } from "node:crypto";
import {
  sourceSchema,
  type SourceContent,
} from "../../shared/source-contracts";
import type { TranscriptEvidence } from "../../shared/transcript-contracts";
import type { SpeechResult } from "../../shared/speech-contracts";
import {
  videoIdentity,
  type VideoIdentity,
} from "../../shared/video-contracts";

export interface VideoMetadata {
  title: string;
  uploader?: string;
  description?: string;
  partTitle?: string;
  images?: SourceContent["images"];
  duration?: number;
}

export function videoMetadataMarkdown(metadata: VideoMetadata) {
  return [
    metadata.title && `# ${metadata.title}`,
    metadata.uploader,
    metadata.partTitle && metadata.partTitle !== metadata.title
      ? `## ${metadata.partTitle}`
      : undefined,
    metadata.description,
    ...(metadata.images ?? []).map(
      (image) =>
        `![${image.alt.replaceAll("[", "\\[").replaceAll("]", "\\]")}](<${image.url}>)`,
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function videoDescriptionReferences(
  description: string,
  video: VideoIdentity,
) {
  return [
    ...new Set(description.match(/https:\/\/[^\s<>"\u0000-\u001f]+/g) ?? []),
  ]
    .map((raw) => raw.replace(/[),.;]+$/, ""))
    .filter((raw) => {
      try {
        const url = new URL(raw);
        return (
          !url.username &&
          !url.password &&
          url.protocol === "https:" &&
          videoIdentity(raw)?.sourceKey !== video.sourceKey
        );
      } catch {
        return false;
      }
    })
    .slice(0, 30)
    .map((url) => ({ url, title: url }));
}

type Track = {
  artifactKey: string;
  segments: TranscriptEvidence["segments"];
  language: string;
  kind: TranscriptEvidence["trackKind"];
  speech?: SpeechResult;
  complete?: boolean;
};
export function speechTrack(
  artifactKey: string,
  segments: Track["segments"],
  speech: SpeechResult | undefined,
  issue?: string,
): Track | undefined {
  if (!speech || !segments.length) return;
  const languages = [
    ...new Set(
      speech.chunks.map((chunk) => chunk.detectedLanguage).filter(Boolean),
    ),
  ];
  const language =
    speech.language === "auto"
      ? (languages.length === 1 && languages[0]) || "und"
      : speech.language || "und";
  return {
    artifactKey,
    segments,
    language,
    kind: "automatic",
    speech,
    complete: speech.status === "completed" && !issue,
  };
}

/** The written source survives a missing track. Only observations carry transcript evidence. */
export function videoSource(
  video: VideoIdentity,
  metadata: VideoMetadata,
  track?: Track,
  options: {
    url?: string;
    title?: string;
    identity?: string;
    note?: string;
  } = {},
) {
  const markdown = [
    videoMetadataMarkdown(metadata),
    ...(track?.segments ?? []).map(({ start, url, text }) => {
      const time = `${Math.floor(start / 60)}:${String(Math.floor(start % 60)).padStart(2, "0")}`;
      return `[${time}](${video.platform === "xiaohongshu" ? `<${url}>` : url}) ${text}`;
    }),
  ]
    .filter(Boolean)
    .join("\n\n");
  const speech = track?.speech;
  return sourceSchema.parse({
    platform: video.platform,
    sourceUrl: options.url ?? video.url,
    ...(video.platform !== "xiaohongshu" || track
      ? { sourceKey: video.sourceKey }
      : {}),
    sourceIdentity: (
      options.identity ||
      metadata.uploader ||
      metadata.title ||
      video.url
    ).slice(0, 300),
    title: (options.title || metadata.title || video.url).slice(0, 500),
    fetchedAt: new Date().toISOString(),
    markdown,
    contentBlocks: Array.from(
      { length: Math.ceil(markdown.length / 300_000) },
      (_, index) => ({
        type: "text",
        text: markdown.slice(index * 300_000, (index + 1) * 300_000),
      }),
    ),
    images: metadata.images ?? [],
    completeness: "partial",
    completenessNote:
      options.note ??
      "Available original transcript and metadata; visual content coverage is unknown.",
    ...(track
      ? {
          evidence: {
            kind: "transcript",
            captureId: randomUUID(),
            videoId: video.id,
            video,
            language: track.language,
            trackKind: track.kind,
            provenance: speech
              ? {
                  source: "application_asr",
                  kind: "automatic",
                  engine: speech.backend,
                  model: speech.model,
                }
              : {
                  source: "platform_captions",
                  kind: track.kind === "creator" ? "human" : track.kind,
                },
            duration: speech?.duration ?? metadata.duration,
            transcriptCoverage: speech
              ? track.complete
                ? "complete"
                : "partial"
              : "unknown",
            visualCoverage: "unknown",
            artifactKey: track.artifactKey,
            segments: track.segments,
          },
        }
      : {}),
  });
}
