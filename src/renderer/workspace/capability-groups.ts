import {
  advisorRoutes,
  advisors,
  allowsGuest,
  platformConnections,
  type AdvisorId,
} from "../../shared/advisor-contracts";
import type { CapabilityView } from "../../shared/capability-contracts";
import { sourceProfiles } from "../../shared/source-profiles";

const marks = { x: "𝕏", xiaohongshu: "红", youtube: "▶", reddit: "r" };
export const capabilityPlatforms = [
  ...advisorRoutes.map(({ platform: id, connectionId: connection }) => ({
    id,
    connection,
    name: sourceProfiles[id].name,
    mark: marks[id],
  })),
  { id: "github", name: "GitHub", mark: "⌘" },
  { id: "bilibili", name: "Bilibili", mark: "哔" },
  { id: "web", name: "其他网页", mark: "↗" },
] as const;
export type CapabilityPlatform = (typeof capabilityPlatforms)[number];
export interface CapabilityRequirement {
  id: "model" | "chrome" | "account" | "experts" | "reader" | "speech";
  label: string;
  ready: boolean;
}
export type RequirementId = CapabilityRequirement["id"];
export interface CapabilityGroup {
  name: string;
  requirements: CapabilityRequirement[];
  ready: boolean;
}

type Extra = "account" | "notes" | "captions" | "speech" | "experts";
type Group = [name: string, ...requirements: Extra[]];

// The registry owns search access. Each reading operation declares just the
// resources it adds to the common model and browser requirements.
const reading: Record<CapabilityPlatform["id"], Group[]> = {
  x: [["公开帖子"], ["账号可见帖子", "account"]],
  xiaohongshu: [
    ["公开图文笔记"],
    ["账号可见笔记", "account"],
    ["增强图文读取", "notes"],
    ["视频转录", "captions", "speech"],
  ],
  youtube: [["视频信息与网页字幕"], ["原始字幕", "captions"], ["视频转录", "captions", "speech"]],
  reddit: [["帖子与评论"], ["账号可见内容", "account"]],
  github: [["仓库 README"]],
  bilibili: [
    ["视频信息"],
    ["原始字幕", "captions"],
    ["视频转录", "captions", "speech"],
    ["账号可见字幕", "captions", "account"],
    ["账号可见视频转录", "captions", "speech", "account"],
  ],
  web: [["网页正文与图片"]],
};

export function capabilityGroups(
  platform: CapabilityPlatform,
  view: CapabilityView,
  signedIn: boolean,
  enabled: readonly AdvisorId[],
): CapabilityGroup[] {
  const { id } = platform;
  const connection = "connection" in platform ? platform.connection : undefined;
  const groups = reading[id].slice();
  if (connection) {
    const name = platformConnections.find((c) => c.id === connection)!.name + " 提问";
    groups.push(allowsGuest(connection) ? [name, "experts"] : [name, "account", "experts"]);
  }
  const extras: Record<Extra, CapabilityRequirement> = {
    account: { id: "account", label: "平台账号", ready: signedIn },
    notes: { id: "reader", label: "图文读取组件", ready: view.readers.xiaohongshu },
    captions: {
      id: "reader",
      label: id === "xiaohongshu" ? "视频读取组件" : "字幕读取组件",
      ready: id === "bilibili" ? view.readers.bilibili : view.readers.youtube,
    },
    speech: {
      id: "speech",
      label: "语音转文字",
      ready: view.speech.runtime === "ready" && view.speech.model === "ready",
    },
    experts: {
      id: "experts",
      label: "语言专家",
      ready: advisors.some((a) => a.platform === id && enabled.includes(a.id)),
    },
  };
  return groups.map(([name, ...needs]) => {
    const requirements: CapabilityRequirement[] = [
      { id: "model", label: "后台模型", ready: view.model },
      { id: "chrome", label: "Chrome", ready: view.chrome },
      ...needs.map((key) => extras[key]),
    ];
    return { name, requirements, ready: requirements.every((item) => item.ready) };
  });
}
