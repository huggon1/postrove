import { readingGuides } from "./reading-guides";
import { readingSkillSchema } from "../../shared/source-contracts";
import { advisorRoutes } from "../../shared/advisor-contracts";
import geminiSearch from "./skills/gemini-youtube-search/SKILL.md";
import redditSearch from "./skills/reddit-search/SKILL.md";
import bilibiliReading from "./skills/bilibili-reading/SKILL.md";
import youtubeReading from "./skills/youtube-reading/SKILL.md";
import redditReading from "./skills/reddit-reading/SKILL.md";
import xSearch from "./skills/x-search/SKILL.md";
import xhsSearch from "./skills/xiaohongshu-search/SKILL.md";
import xReading from "./skills/x-reading/SKILL.md";
import xhsReading from "./skills/xiaohongshu-reading/SKILL.md";
import githubReading from "./skills/github-reading/SKILL.md";
import webReading from "./skills/web-reading/SKILL.md";

export interface PlatformSkillSummary {
  name: string;
  description: string;
}

const contents = [
  xSearch,
  geminiSearch,
  redditSearch,
  youtubeReading,
  bilibiliReading,
  redditReading,
  xhsSearch,
  xReading,
  xhsReading,
  githubReading,
  webReading,
];

export const platformSkills = () => contents;

function permittedSkills(purpose: string, platform: string) {
  if (purpose !== "search")
    return contents.filter(({ name }) => name.endsWith("-reading"));
  const route = advisorRoutes.find(
    (route) => route.id === platform || route.platform === platform,
  );
  return contents.filter(({ name }) => name === route?.skill);
}

export function platformSkillCatalog(
  purpose: string,
  platform: string,
): PlatformSkillSummary[] {
  return permittedSkills(purpose, platform).map(({ name, description }) => ({
    name,
    description,
  }));
}

export function loadPlatformSkill(
  name: string,
  purpose: string,
  platform: string,
) {
  const skill = permittedSkills(purpose, platform).find(
    (item) => item.name === name,
  );
  if (!skill) throw new Error("Platform skill is outside this task's catalog");
  const reading = readingSkillSchema.safeParse(name);
  if (!reading.success) return skill.content;
  const guide = readingGuides[reading.data];
  return `${skill.content}\n\n## Context needed for the reading version\n\n${guide.translation} Capture the source verbatim. The application prepares the reading version later.`;
}
