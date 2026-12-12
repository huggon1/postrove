import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import {
  canonicalPost,
  searchStateSchema,
} from "../../src/shared/focus-search-contracts";
import { forwardingStateSchema } from "../../src/main/services/forwarding/store";

const stamp = "2026-10-21T09:20:00.000Z";

const articleUrl =
  "https://www.xiaohongshu.com/explore/67f0a34b000000001a012345";
const blueUrl = "https://x.com/lin_dev/status/9999999999999999999";
const imageUrl = "https://postrove-demo.example/cover-yellow.png";
const blueImageUrl = "https://postrove-demo.example/cover-blue.png";
const imageId = createHash("sha256").update(imageUrl).digest("hex");
const blueImageId = createHash("sha256").update(blueImageUrl).digest("hex");

const copy = {
  "zh-CN": {
    question: "我想用 AI 做个像素游戏，该从哪开始？",
    title: "我用 AI 做了一个像素小游戏",
    blueTitle: "先把角色移动和跳跃做出来",
    summary:
      "先做一个场景，让角色能移动、跳跃和收集金币。每加一个动作就运行一次，再调整速度和碰撞。",
    blueSummary:
      "记录角色移动、落地检测和跳跃的实现过程。先测试手感，再补地图和美术。",
    replies: {
      x: "### 先做一个能玩的场景\n\n这篇开发记录从角色移动和跳跃开始，再加金币。每次只加一个动作，运行后再让 Agent 修改。",
      xiaohongshu:
        "### 看一遍从零开始的过程\n\n这篇笔记记录了用 AI 做像素小游戏的过程。建议先用简单方块测试移动和碰撞，再换成像素素材。",
      youtube:
        "### 跟着移动和碰撞教程试\n\n找到一段演示角色移动、跳跃和落地检测的视频。可以先完成这几个动作，再设计关卡。",
      reddit:
        "### 先测试手感，再加功能\n\n讨论里建议先做一个很小的原型。让角色移动起来，测试跳跃距离和落地，再补其他功能。",
    },
    sources: {
      x: "先把角色移动和跳跃做出来",
      xiaohongshu: "我用 AI 做了一个像素小游戏",
      youtube: "像素游戏：移动、跳跃和碰撞",
      reddit: "第一个像素游戏，该从哪开始？",
    },
    sourceDescription: "开发记录、操作教程和实际经验",
    nav: "阅读",
    open: "打开话题",
    close: "关闭",
    original: "原文",
    reading: "阅读版本",
    body: `![像素游戏开发记录](${imageUrl})

## 先做一个能玩的场景

我的目标是先让角色移动、跳跃，再收集一枚金币。地图只保留一块地面和一个平台，方便检查动作。

## 每加一个动作就运行一次

先用方块测试碰撞。确认角色能落地，再换上像素素材。把跳跃距离和速度分开调整。

\`\`\`text
第一步：移动与落地检测
第二步：跳跃与平台碰撞
第三步：金币与计数
\`\`\`

## 把问题说给 Agent

记录角色在哪个位置卡住，以及预期的动作。每次修改后都运行一次，再决定下一个任务。

[回到原始文章](${articleUrl})`,
    blueBody: `![角色移动和跳跃的开发记录](${blueImageUrl})

## 从移动和跳跃开始

先做一个只有地面的小场景。让角色左右移动，检测是否落地，再加入跳跃。

## 在小场景里测试手感

调整速度和跳跃高度，确认角色落地后能继续移动。最后加入一枚金币和一个计数器。

\`\`\`text
移动：方向输入 → 水平速度
跳跃：落地状态 → 向上速度
金币：碰撞检测 → 数量加一
\`\`\``,
  },
  en: {
    question: "I want to make a pixel game with AI. Where do I start?",
    title: "Your first pixel game with AI",
    blueTitle: "Start with movement and jumping",
    summary:
      "Build one scene with movement, jumping, and coins. Run it after each change, then tune speed and collisions.",
    blueSummary:
      "Notes on movement, ground checks, and jumping. Test the controls before adding a map and art.",
    replies: {
      x: "### Start with one playable scene\n\nThis devlog starts with movement and jumping, then adds a coin. Add one action at a time, run it, and ask your agent to adjust it.",
      xiaohongshu:
        "### Follow the first build\n\nThese notes follow a first pixel game built with AI. Test movement and collisions with simple blocks, then add pixel art.",
      youtube:
        "### Follow a movement tutorial\n\nThis video demonstrates movement, jumping, and ground checks. Try these actions before designing a level.",
      reddit:
        "### Test the controls before adding features\n\nThe discussion recommends a small prototype. Test movement, jump distance, and landing before adding more features.",
    },
    sources: {
      x: "Start with movement and jumping",
      xiaohongshu: "Your first pixel game with AI",
      youtube: "Pixel game movement, jumping, and collisions",
      reddit: "Where should a first pixel game start?",
    },
    sourceDescription: "Devlogs, tutorials, and practical lessons",
    nav: "Reading",
    open: "Open topic",
    close: "Close",
    original: "Original",
    reading: "Reading version",
    body: `![Pixel game development notes](${imageUrl})

## Start with one playable scene

I want the character to move, jump, and collect one coin. Keep one floor and one platform so each action is easy to test.

## Run the game after each change

Test collisions with simple blocks first. Add pixel art after landing works. Adjust jump distance and movement speed separately.

\`\`\`text
Step 1: movement and ground checks
Step 2: jumping and platform collisions
Step 3: coins and a counter
\`\`\`

## Give the agent a concrete problem

Record where the character gets stuck and what should happen. Run the game after every change, then choose the next task.

[Open the original article](${articleUrl})`,
    blueBody: `![Movement and jumping notes](${blueImageUrl})

## Start with movement and jumping

Build a small scene with a floor. Move the character left and right, check the ground, then add jumping.

## Test the controls in a small scene

Adjust movement speed and jump height. Check that the character can move after landing. Finally, add one coin and a counter.

\`\`\`text
Move: direction input → horizontal speed
Jump: grounded state → upward speed
Coin: collision check → count plus one
\`\`\``,
  },
};
const routes = [
  {
    platform: "x",
    advisorId: "x-grok-en",
    connectionId: "x-grok",
    routeId: "x-grok",
    promptLanguage: "en",
    url: blueUrl,
  },
  {
    platform: "xiaohongshu",
    advisorId: "xiaohongshu-diandian-zh",
    connectionId: "xiaohongshu-diandian",
    routeId: "xiaohongshu-diandian",
    promptLanguage: "zh-CN",
    url: articleUrl,
  },
  {
    platform: "youtube",
    advisorId: "youtube-gemini-en",
    connectionId: "gemini-web",
    routeId: "youtube-gemini",
    promptLanguage: "en",
    url: "https://www.youtube.com/watch?v=DEMO1234abc",
  },
  {
    platform: "reddit",
    advisorId: "reddit-ai-en",
    connectionId: "reddit-web",
    routeId: "reddit-ai",
    promptLanguage: "en",
    url: "https://www.reddit.com/r/postrove_demo/comments/pixelgame/",
  },
] as const;

export async function seedDemo(
  profile: string,
  language: keyof typeof copy,
  interactive = false,
) {
  const c = copy[language];
  const search = { version: 1, reports: [demoTopic(language)], follows: [] };
  const zh = language === "zh-CN";
  const [motion, game, video, forum] = routes;
  const readings = [
    {
      route: game,
      identity: zh ? "像素实验室" : "Pixel Lab",
      title: c.title,
      original: copy["zh-CN"].body,
      translated: c.body,
      summary: c.summary,
      image: { url: imageUrl, id: "interface-yellow", hash: imageId },
    },
    {
      route: motion,
      identity: "lin.dev",
      title: c.blueTitle,
      original: copy.en.blueBody,
      translated: c.blueBody,
      summary: c.blueSummary,
      image: { url: blueImageUrl, id: "interface-blue", hash: blueImageId },
    },
  ];
  // The tour opens a local note for each candidate, including the two links
  // left uncollected in the production screenshots.
  const extra = interactive
    ? [video, forum].map((route) => ({
        route,
        identity: route === video ? "Pixel Lab" : "r/postrove_demo",
        title: c.sources[route.platform],
        original: copy.en.replies[route.platform],
        translated: c.replies[route.platform],
        summary:
          route === video
            ? zh
              ? "从移动开始，再加落地检测。"
              : "Start with movement, then test landing."
            : zh
              ? "地图只放一个平台，用它反复测试跳跃。"
              : "Use one platform to test the jump repeatedly.",
        image: undefined,
      }))
    : [];
  const tasks = [...readings, ...extra].map(
    ({ route, identity, title, original, translated, summary, image }) => {
      const { platform, url } = route;
      const source = {
        platform,
        sourceUrl: url,
        sourceIdentity: identity,
        title,
        fetchedAt: stamp,
        markdown: original,
        contentBlocks: [{ type: "text", text: original }],
        images: image
          ? [
              {
                imageId: image.id,
                url: image.url,
                alt: "Pixel game notes",
                cachedUrl: `postrove-image://${image.hash}`,
              },
            ]
          : [],
        completeness: "complete",
        completenessNote: "Complete demo article.",
      };
      const materials = [
        {
          id: (image?.id ?? platform) + "-main",
          role: "main",
          url,
          title,
          source,
          chunks: [{ index: 0, original, translated, complete: true }],
          summary,
          state: "completed",
        },
      ];
      return {
        taskId: randomUUID(),
        resultId: randomUUID(),
        materialId: randomUUID(),
        target: { entry: "app", sourceUrl: url },
        state: "completed",
        phase: "已保存",
        outputLanguage: language,
        materials,
        source,
        report: { materials, source, outputLanguage: language },
        activities: [],
        createdAt: stamp,
        updatedAt: stamp,
        finishedAt: stamp,
      };
    },
  );
  const forwarding = forwardingStateSchema.parse({ version: 1, tasks });
  const files = {
    "business-generation.json": {
      generation: "search-follow-v1",
      state: "committed",
    },
    "preferences.json": { language, readingLanguage: language },
    "advisors.json": { version: 1, enabled: routes.map((r) => r.advisorId) },
    "focus-search.json": search,
    "forwarding.json": forwarding,
  };
  for (const [name, value] of Object.entries(files))
    await writeFile(join(profile, name), JSON.stringify(value), {
      mode: 0o600,
    });
  const dir = join(profile, "material-images");
  await mkdir(dir, { recursive: true });
  for (const [id, art] of [
    [imageId, "pixel"],
    [blueImageId, "motion"],
  ]) {
    await sharp(`tests/support/${art}-lab.svg`).png().toFile(join(dir, id));
    await writeFile(join(dir, id + ".type"), "image/png");
  }
  return c;
}

export function demoTopic(language: keyof typeof copy) {
  const c = copy[language];
  const report = {
    reportId: randomUUID(),
    taskId: randomUUID(),
    question: c.question,
    createdAt: stamp,
    finishedAt: stamp,
    outputLanguage: language,
    origin: "manual",
    status: "completed",
    taskOutcome: "completed",
    period: "all",
    platforms: routes.map((r) => r.platform),
    submissions: [],
    sections: routes.map((route) => ({
      sectionId: randomUUID(),
      ...route,
      url: undefined,
      runId: randomUUID(),
      prompt: copy[route.promptLanguage].question,
      platformPrompt: copy[route.promptLanguage].question,
      state: "completed",
      finishedAt: stamp,
      rawReply: copy[route.promptLanguage].replies[route.platform],
      readingReply: c.replies[route.platform],
      citationExtraction: { state: "completed" },
      candidates: [
        {
          candidateId: randomUUID(),
          postKey: canonicalPost(route.platform, route.url)!.key,
          url: route.url,
          title: c.sources[route.platform],
          description: c.sourceDescription,
        },
      ],
    })),
  };
  return searchStateSchema.parse({ version: 1, reports: [report], follows: [] })
    .reports[0];
}
