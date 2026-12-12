import { z } from "zod";
import type { Language } from "./language";
import { sourceProfiles, type SourceProfileId } from "./source-profiles";

// A website session can serve several search routes. IDs are persisted in old
// reports, so adding a locale must never rename an existing expert.
const connections = {
  "x-grok": { site: "x", name: "Grok", guest: false },
  "xiaohongshu-diandian": { site: "xiaohongshu", name: "点点", guest: false },
  "gemini-web": { site: "gemini", name: "Gemini", guest: false },
  "reddit-web": { site: "reddit", name: "Reddit AI", guest: true },
} as const;

export const advisorRoutes = [
  {
    id: "x-grok",
    connectionId: "x-grok",
    platform: "x",
    skill: "x-search",
    experts: [
      ["zh-CN", "x-grok-zh"],
      ["en", "x-grok-en"],
    ],
    legacy: "en",
  },
  {
    id: "xiaohongshu-diandian",
    connectionId: "xiaohongshu-diandian",
    platform: "xiaohongshu",
    skill: "xiaohongshu-search",
    experts: [["zh-CN", "xiaohongshu-diandian-zh"]],
    legacy: "zh-CN",
  },
  {
    id: "youtube-gemini",
    connectionId: "gemini-web",
    platform: "youtube",
    skill: "gemini-youtube-search",
    experts: [
      ["zh-CN", "youtube-gemini-zh"],
      ["en", "youtube-gemini-en"],
    ],
    legacy: "zh-CN",
  },
  {
    id: "reddit-ai",
    connectionId: "reddit-web",
    platform: "reddit",
    skill: "reddit-search",
    experts: [["en", "reddit-ai-en"]],
    legacy: "en",
  },
] as const satisfies readonly {
  id: string;
  connectionId: keyof typeof connections;
  platform: SourceProfileId;
  skill: string;
  experts: readonly (readonly [Language, string])[];
  legacy: Language;
}[];

export type AdvisorRoute = (typeof advisorRoutes)[number];
export const advisors = advisorRoutes.flatMap(
  ({ connectionId, platform, skill, experts }) =>
    experts.map(([language, id]) => ({
      id,
      connectionId,
      platform,
      name: connections[connectionId].name,
      language,
      skill,
    })),
);
export type Advisor = (typeof advisors)[number];
export const advisorIdSchema = z.enum(advisors.map(({ id }) => id));
export type AdvisorId = Advisor["id"];
export const platformConnectionIdSchema = z.enum([
  ...new Set(advisorRoutes.map((route) => route.connectionId)),
]);
export type PlatformConnectionId = AdvisorRoute["connectionId"];
export const platformConnections = platformConnectionIdSchema.options.map(
  (id) => {
    const route = advisorRoutes.find((route) => route.connectionId === id)!;
    return {
      id,
      ...connections[id],
      source: sourceProfiles[route.platform].name,
      advisorId: route.experts[0][1],
    };
  },
);

export const allowsGuest = (connectionId: string) =>
  platformConnections.some((item) => item.id === connectionId && item.guest);

export function advisorById(id: AdvisorId): Advisor {
  return advisors.find((advisor) => advisor.id === id)!;
}
export function advisorRouteFor(advisor: Advisor): AdvisorRoute {
  return advisorRoutes.find((route) =>
    route.experts.some(([, id]) => id === advisor.id),
  )!;
}
export function legacyAdvisor(
  platform: Advisor["platform"],
  language?: Language,
): AdvisorId {
  const { experts, legacy } = advisorRoutes.find(
    (route) => route.platform === platform,
  )!;
  return (experts.find(([locale]) => locale === (language ?? legacy)) ??
    experts[0])[1];
}

export const advisorSettingsSchema = z
  .object({
    version: z.literal(1),
    enabled: z
      .array(advisorIdSchema)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .strict();
export type AdvisorSettings = z.infer<typeof advisorSettingsSchema>;
export const saveAdvisorSettingsSchema = advisorSettingsSchema.pick({
  enabled: true,
});
