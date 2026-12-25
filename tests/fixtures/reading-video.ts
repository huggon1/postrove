import { randomUUID } from "node:crypto";
import {
  videoIdentity,
  videoTimestampUrl,
} from "../../src/shared/video-contracts";
import { videoSource } from "../../src/main/services/video-metadata";
import type { Chapter } from "../../src/shared/video-reading";
import type { ReadingMaterial } from "../../src/shared/reading-contracts";

export const videoSamples = {
  youtube: "https://www.youtube.com/watch?v=abcdefghijk",
  bilibili: "https://www.bilibili.com/video/BV1234567890?p=2",
  xiaohongshu: "https://www.xiaohongshu.com/explore/fictionalnote",
};

export const transcript = [
  "嗯，拍这条街，我先试了 1/30 秒。",
  "灯牌倒是清楚的，人走过来呢，脸全糊了。",
  "我把快门调到 1/125 秒。人清楚了，照片却暗了。",
  "所以我把 ISO 从 400 提到了 1600。",
  "那是不是夜景都要用这么快的快门？也不一定。",
  "你看我等到这儿没人，还是把快门调回了 1/30 秒。",
  "相机放在栏杆上，我又把 ISO 降回了 400。",
  "这次灯牌下的阴影就干净多了。我说的是这条街，别的地方还得看光线。",
];

export const chapters: Chapter[] = [
  {
    first: 0,
    last: 3,
    title: "拍清走动的人，快门得快一点",
    summary:
      "快门从 1/30 秒调到 1/125 秒后，人脸清楚了，但还得提高 ISO 来补足亮度。",
    body: "拍这条街时，我先试了 1/30 秒。灯牌倒是清楚的，人一走过来，脸就全糊了。\n\n我把快门调到 1/125 秒，人清楚了，照片却暗了。所以我把 ISO 从 400 提到了 1600。",
  },
  {
    first: 4,
    last: 7,
    title: "等街上空了，再把 ISO 降下来",
    summary: "没有行人时，借栏杆稳住相机就能用慢快门，暗部也更干净。",
    body: "夜景都要用这么快的快门吗？也不一定。等这儿没人了，我又把快门调回了 1/30 秒。\n\n我把相机放在栏杆上，把 ISO 降回了 400。这次灯牌下的阴影就干净多了。我说的是这条街，别的地方还得看光线。",
  },
];
export const intro =
  "同一条夜街，拍行人要先保证快门够快，拍空街则可以稳住相机，用慢快门换取更干净的暗部。两次试拍的差别，取决于画面里有没有人在动。";

export function videoMaterial(
  platform: keyof typeof videoSamples = "youtube",
  lines = transcript,
): ReadingMaterial {
  const video = videoIdentity(videoSamples[platform])!;
  const title = "同一条街，夜景快门怎么选？";
  const source = videoSource(
    video,
    { title },
    {
      language: "zh-CN",
      kind: "automatic",
      artifactKey:
        randomUUID() +
        "/" +
        platform +
        "/" +
        video.id +
        (video.part ? "-p" + video.part : ""),
      segments: lines.map((text, i) => ({
        id: "segment-" + i,
        start: i * 12,
        end: (i + 1) * 12,
        text,
        url: videoTimestampUrl(video, i * 12),
      })),
    },
  );
  return {
    id: "main",
    role: "main",
    url: source.sourceUrl,
    title,
    source,
    chunks: [],
    state: "pending",
    summary: "",
  };
}
