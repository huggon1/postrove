// node --import tsx scripts/film/capture.mjs [en|zh-CN]
// The shipping UI, with fictional replies and a cached article, entirely offline.
import { _electron as electron, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exampleData } from "../../src/shared/example.ts";
import { searchChannels } from "../../src/shared/ipc-contracts.ts";

const out = "tmp/film/shots";
const viewport = { width: 1100, height: 710 };
const story = {
  en: {
    question: "Why does my beat feel so stiff?",
    replies: [
      [
        "Swing the hi-hats",
        "At 120 BPM, delay every second 16th by **20 ms** for **58%** swing. Keep the kick and snare locked.",
        "The space between hi-hats",
        "Mika Lane · Drum notes",
      ],
      [
        "Play it softer",
        "Lower the velocity of the offbeats. Try **95** on the accents and **60** in between.",
        "One loop, two velocities",
        "Studio notebook",
      ],
      [
        "Make room for silence",
        "Mute the last hat before the snare. Listen for the little breath before it lands.",
        "A one-bar drum lesson",
        "Beat workshop",
      ],
      [
        "Tap along first",
        "Loop the beat and tap the hats by hand. Keep the take that makes your head move.",
        "How much swing is too much?",
        "r/WeAreTheMusicMakers",
      ],
    ],
    summary: "Loop one bar. Listen to the space between the hits.",
    heading: "Start with the hats.",
    body: "At **120 BPM**, each pair of sixteenth notes lasts 250 ms. Move the second hat from 125 ms to **145 ms**. That extra **20 ms** gives you **58%** swing. Leave the kick and snare on the grid.",
  },
  "zh-CN": {
    question: "为什么我做的鼓点这么僵硬？",
    replies: [
      [
        "让踩镲摇摆起来",
        "在 120 BPM 下，每对十六分音符的第二下踩镲推迟 **20 毫秒**，就是 **58%** 的摇摆。底鼓和军鼓不动。",
        "踩镲之间的空隙",
        "Mika Lane · 编鼓笔记",
      ],
      [
        "把反拍打轻一点",
        "试着把重音的力度设为 **95**，中间那一下降到 **60**。听听重音是不是更明显了。",
        "同一段鼓，两种力度",
        "录音室手记",
      ],
      [
        "给节奏留点空",
        "把军鼓前最后一下踩镲静音。听听军鼓落下前，节奏有没有多一口呼吸。",
        "用一个小节练习编鼓",
        "节奏工作坊",
      ],
      [
        "先跟着拍一遍",
        "循环播放鼓点，用手敲出踩镲。录几遍，留下让你忍不住点头的那一遍。",
        "摇摆多少才算合适？",
        "r/WeAreTheMusicMakers",
      ],
    ],
    summary: "循环一个小节，听听鼓点之间的空隙。",
    heading: "先从踩镲下手。",
    body: "在 **120 BPM** 下，每两个十六分音符共占 250 毫秒。把第二下踩镲从 125 毫秒挪到 **145 毫秒**。只推迟了 **20 毫秒**，摇摆就到了 **58%**。底鼓和军鼓留在原位。",
  },
};
await mkdir(out, { recursive: true });
const cover = await readFile("tmp/film/cover.png");

async function fixture(profile, lang) {
  const imageId = createHash("sha256").update(cover).digest("hex");
  const { tasks, topic, members } = exampleData(lang, () => `postrove-image://${imageId}`, false);
  const copy = story[lang];
  topic.question = copy.question;
  topic.sections.forEach((section, index) => {
    const text = (locale) => {
      const [title, body] = story[locale].replies[index];
      return `### ${title}\n\n${body}`;
    };
    section.prompt = section.platformPrompt = story[section.promptLanguage].question;
    section.rawReply = text(section.promptLanguage);
    section.readingReply = text(lang);
    const [, , title, description] = copy.replies[index];
    Object.assign(section.candidates[0], { title, description });
  });
  const task = tasks.find((row) => row.source.platform === "x");
  const {
    source,
    materials: [article],
    taskId,
    resultId,
  } = task;
  const { postKey, title } = topic.sections[0].candidates[0];
  const image = source.images[0];
  image.alt = title;
  const body = (c) => `![${title}](${image.url})\n\n**${c.heading}** ${c.body}`;
  const original = body(story[lang === "en" ? "zh-CN" : "en"]);
  Object.assign(source, {
    title,
    sourceIdentity: "Mika Lane",
    markdown: original,
    contentBlocks: [{ type: "text", text: original }],
  });
  Object.assign(article, {
    title,
    summary: copy.summary,
    chunks: [{ index: 0, original, translated: body(copy), complete: true }],
  });
  for (const [name, value] of Object.entries({
    preferences: { language: lang, readingLanguage: lang },
    advisors: { version: 1, enabled: members },
    forwarding: { version: 1, tasks: [task] },
    "business-generation": { generation: "search-follow-v1", state: "committed" },
  }))
    await writeFile(join(profile, name + ".json"), JSON.stringify(value), { mode: 0o600 });
  const cache = join(profile, "material-images", imageId);
  await mkdir(join(profile, "material-images"), { mode: 0o700 });
  await writeFile(cache, cover);
  await writeFile(cache + ".type", "image/png");
  return {
    topic,
    saved: { postKey, taskId, resultId, submitted: true },
    channels: searchChannels,
    profile,
  };
}

for (const lang of process.argv.length > 2 ? process.argv.slice(2) : ["en", "zh-CN"]) {
  const profile = await mkdtemp(join(tmpdir(), "postrove-film-"));
  let app;
  try {
    const data = await fixture(profile, lang);
    app = await electron.launch({
      args: [
        "--use-mock-keychain",
        "--password-store=basic",
        "--disable-background-networking",
        "--disable-component-update",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost",
        ".",
      ],
      env: {
        HOME: profile,
        TMPDIR: profile,
        PATH: process.env.PATH,
        TZ: "Asia/Shanghai",
        POSTROVE_TEST_DATA: profile,
        POSTROVE_RUN_MODE: "review",
        POSTROVE_EVAL_DENY_KEYCHAIN: "1",
      },
      timeout: 60000,
    });
    const page = await app.firstWindow();
    await page.route(/^https?:/, (route) => route.abort());
    await app.evaluate(({ app, ipcMain }, { topic, saved, channels, profile }) => {
      if (
        app.isPackaged ||
        app.getPath("userData") !== profile ||
        !app.commandLine.hasSwitch("use-mock-keychain")
      )
        throw Error("Expected an isolated review session");
      let sent = false;
      const stub = (name, value) => {
        ipcMain.removeHandler(name);
        ipcMain.handle(name, (_, arg) => ({ ok: true, value: value(arg) }));
      };
      const { reportId, submissions, ...body } = topic;
      stub(channels.topicReports, () =>
        sent ? [{ reportId, submissions, content: { ...body, reportId } }] : [],
      );
      stub(channels.start, ({ question, advisorIds }) => {
        if (question !== topic.question || advisorIds.length !== 4) throw Error("Invalid topic");
        sent = true;
        return reportId;
      });
      stub(channels.add, ({ candidateIds }) => {
        if (candidateIds[0] !== topic.sections[0].candidates[0].candidateId) throw Error("Wrong source");
        submissions.push(saved);
        return [saved];
      });
      ipcMain.removeHandler("capabilities:view");
      ipcMain.handle("capabilities:view", () => ({ model: true }));
    }, data);
    const cdp = await app.context().newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      ...viewport,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await cdp.send("Emulation.setScrollbarsHidden", { hidden: true });
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    // All camera positions use CSS pixels. The delivered PNGs have two pixels per unit.
    const anchors = {};
    const textRect = (locator) =>
      locator.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const { x, y, width, height } = range.getBoundingClientRect();
        return { x, y, width, height };
      });
    async function highlights(scene, article) {
      const emphasis = article.locator(".markdown strong");
      anchors[scene + "-delay"] = await textRect(emphasis.filter({ hasText: /^20 (?:ms|毫秒)$/ }));
      anchors[scene + "-swing"] = await textRect(emphasis.filter({ hasText: "58%" }));
    }
    async function capture(scene, target) {
      await page.mouse.move(1, 1);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {})),
        );
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      anchors[scene] = await target.boundingBox();
      const shot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      const png = Buffer.from(shot.data, "base64");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2200, 1420]);
      const path = join(out, `${scene}-${lang}.png`);
      await writeFile(path, png);
      console.log(path, anchors[scene]);
    }
    await expect(page.locator(".recipient-chips .member-chip")).toHaveCount(4, { timeout: 20000 });
    await expect(page.locator(".topic-card")).toHaveCount(0);
    const message = page.locator("#message");
    const send = page.locator(".send-button");
    await message.fill(data.topic.question);
    await expect(send).toBeEnabled();
    anchors.message = await message.boundingBox();
    await capture("composer", send);
    anchors.members = await Promise.all(
      (await page.locator(".recipient-chips .member-chip").all()).map((el) => el.boundingBox()),
    );
    // A textarea's painted text is inside Chromium's own shadow root.
    const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    function textNode(node) {
      if (node.nodeType === 3 && node.nodeValue === data.topic.question) return node.backendNodeId;
      for (const child of [...(node.shadowRoots ?? []), ...(node.children ?? [])]) {
        const id = textNode(child);
        if (id) return id;
      }
    }
    const { quads } = await cdp.send("DOM.getContentQuads", { backendNodeId: textNode(root) });
    const [x, y, right, , , bottom] = quads[0];
    anchors["message-text"] = { x, y, width: right - x, height: bottom - y };
    anchors["message-end"] = { x: right, y, width: 0, height: bottom - y };
    await send.click();
    await expect(page.locator(".full-reply")).toHaveCount(4);
    const compare = page.locator(".compare-mode");
    await capture("topic", compare);
    await compare.click();
    const first = page.locator(".source-tile .tiny-button").first();
    await expect(first).toBeInViewport();
    await capture("compare", first);
    const headings = page.locator(".full-reply .markdown h3");
    anchors["compare-title-1"] = await textRect(headings.first());
    anchors["compare-title-2"] = await textRect(headings.nth(1));
    await highlights("compare", page.locator(".full-reply").first());
    await first.click();
    await expect(first).toHaveClass(/ready/);
    await capture("collect", first);
    await first.click();
    await page.emulateMedia({ colorScheme: "dark" });
    const reader = page.locator(".reader-modal");
    const image = reader.locator(".markdown img").first();
    for (const scene of ["reading", "original"]) {
      if (scene === "original") await reader.locator(".content-language-modes button").last().click();
      await image.evaluate((img) => img.decode());
      await capture(scene, image);
      await highlights(scene, reader);
      anchors[scene + "-switch"] = await reader
        .locator(".content-language-modes button")
        .nth(scene === "reading" ? 1 : 0)
        .boundingBox();
    }
    await writeFile(join(out, `anchors-${lang}.json`), JSON.stringify(anchors, null, 2));
  } finally {
    await app?.close();
    await rm(profile, { recursive: true, force: true });
  }
}
