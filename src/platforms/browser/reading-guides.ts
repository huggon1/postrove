import {
  repositoryUrlSchema,
  xhsNoteUrlSchema,
  xPostUrlSchema,
  type ReadingSkill,
  type SourceContent,
} from "../../shared/source-contracts";
import { sourcePlatform } from "../../shared/source-profiles";

// A site's account/session is broader than the resource its reader handles.
export function readingSkillFor(url: string): ReadingSkill {
  const platform = sourcePlatform(url);
  switch (platform) {
    case "github": {
      const page = new URL(url);
      if (
        page.searchParams.has("tab") &&
        page.searchParams.get("tab") !== "readme-ov-file"
      )
        return "web-reading";
      page.search = "";
      page.hash = "";
      return repositoryUrlSchema.safeParse(page.href).success
        ? "github-reading"
        : "web-reading";
    }
    case "x":
      return xPostUrlSchema.safeParse(url).success
        ? "x-reading"
        : "web-reading";
    case "xiaohongshu":
      return xhsNoteUrlSchema.safeParse(url).success
        ? "xiaohongshu-reading"
        : "web-reading";
    default:
      return `${platform}-reading`;
  }
}

export function materialReadingSkill(source: SourceContent): ReadingSkill {
  return (
    source.readingSkill ??
    readingSkillFor(source.resolvedSourceUrl ?? source.sourceUrl)
  );
}

const video = {
  translation:
    "Keep the creator's description separate from speech. Preserve changes of speaker, corrections, demonstrations and the conditions attached to each result. Never invent unseen actions.",
  summary:
    "Explain the central question, how the speaker reached the result and any decisive qualification. Use only captured speech or text. For metadata alone describe only the stated subject, without inferring the ending or visuals.",
};

// Bundled policy only. Browser/model output never supplies presentation instructions.
export const readingGuides = {
  "web-reading": {
    translation:
      "Follow the page's own structure. Keep examples with their explanations, questions with their answers, and table cells with their row and column labels. Keep separate authors distinct.",
    summary:
      "Infer the page's purpose from its content. For an article give the claim and reasoning, for a guide give the goal and a prerequisite, for a discussion identify the question and the attributed response. Do not impose a template on other pages.",
  },
  "github-reading": {
    translation:
      "Preserve README section hierarchy, prerequisites, platform differences and the distinction between a command and its output.",
    summary:
      "Explain what the project does and one concrete use or constraint documented in the README. Do not infer capabilities from the repository name.",
  },
  "x-reading": {
    translation:
      "Keep the author's text, embedded quotations and replies distinct, including who corrected or disputed a claim. Preserve image order.",
    summary:
      "Give the author's point and decisive context. Attribute quoted claims separately. Keep a short post to one sentence.",
  },
  "xiaohongshu-reading": {
    translation:
      "Keep the note's steps, quantities and exceptions with the corresponding images in carousel order. Blockquotes immediately under an image may be incomplete machine-read lines. Retain their placement and uncertainty. Do not infer missing steps from them. Separate written description from transcribed speech. Do not infer what an unseen image shows.",
    summary:
      "Describe the author's concrete experience or method and the conditions under which it worked. Keep personal observations attributed. Never infer missing steps from a cover or caption.",
  },
  "reddit-reading": {
    translation:
      "Keep the selected post or comment distinct from the parent and ancestors. Preserve author boundaries, questions, disagreements and caveats.",
    summary:
      "Lead with the selected post or comment. Include only context needed to understand the response. Never present one comment as community consensus.",
  },
  "youtube-reading": video,
  "bilibili-reading": {
    ...video,
    summary: "Cover the selected part only. " + video.summary,
  },
} satisfies Record<ReadingSkill, Record<"translation" | "summary", string>>;
