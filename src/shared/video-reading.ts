import { z } from "zod";
import type { TranscriptEvidence } from "./transcript-contracts";

export const speechRangeSchema = z
  .object({
    first: z.number().int().nonnegative(),
    last: z.number().int().nonnegative(),
  })
  .strict();
export const chapterSchema = speechRangeSchema.extend({
  title: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .regex(/^[^\r\n]+$/),
  summary: z.string().trim().min(1).max(1200),
  body: z.string().trim().min(1),
});
export type Chapter = z.infer<typeof chapterSchema>;
export type SpeechRange = z.infer<typeof speechRangeSchema>;

export function coversRange(chapters: SpeechRange[], range: SpeechRange) {
  let cursor = range.first;
  for (const chapter of chapters) {
    if (chapter.first !== cursor || chapter.last < cursor) return false;
    cursor = chapter.last + 1;
  }
  return chapters.length > 0 && cursor === range.last + 1;
}

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const pad = (value: number) =>
    String(Math.floor(value % 60)).padStart(2, "0");
  return (
    (minutes >= 60 ? Math.floor(minutes / 60) + ":" + pad(minutes) : minutes) +
    ":" +
    pad(seconds)
  );
}

export function chapterTime(
  evidence: TranscriptEvidence,
  chapter: SpeechRange,
) {
  const first = evidence.segments[chapter.first];
  const last = evidence.segments[chapter.last];
  const from = clock(first.start);
  const to = clock(Math.max(first.start, last.end));
  return {
    label: from === to ? from : from + "–" + to,
    url:
      ("video" in evidence && evidence.video.platform === "xiaohongshu") ||
      !first.url.startsWith("https://")
        ? undefined
        : first.url,
  };
}

export function chapterMarkdown(
  evidence: TranscriptEvidence,
  chapter: Chapter,
) {
  const { label, url } = chapterTime(evidence, chapter);
  const time = url ? "[" + label + "](<" + url + ">)" : label;
  return [
    "### " + chapter.title + " · " + time,
    "> " + chapter.summary.replace(/\n/g, "\n> "),
    chapter.body,
  ].join("\n\n");
}

export function transcriptLine(
  { start, url, text }: TranscriptEvidence["segments"][number],
  angleBrackets: boolean,
) {
  const time =
    Math.floor(start / 60) +
    ":" +
    String(Math.floor(start % 60)).padStart(2, "0");
  return (
    "[" + time + "](" + (angleBrackets ? "<" + url + ">" : url) + ") " + text
  );
}
