import { test, expect, button, saveJson, screenshot } from "../support/desktop";
import {
  savedReading,
  savedImageId,
  savedImageUrl,
} from "../fixtures/saved-reading";
import { readingCases } from "../fixtures/reading-cases";
import { sourcePlatform } from "../../src/shared/source-profiles";
import { forwardingStateSchema } from "../../src/main/services/forwarding/store";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { readNoteImages } from "../../src/main/services/note-image-text";
import { imageText } from "../../src/worker/jobs/forwarding/note-reading";

for (const language of ["zh-CN", "en"] as const) {
  const label = (zh: string, en: string) => (language === "en" ? en : zh);
  test(
    "saved social posts, discussion, README and web articles in " + language,
    async ({ profile, desktop }) => {
      test.setTimeout(120000);
      const tasks = readingCases.map((item) => {
        const task = savedReading().tasks[0];
        const m = task.materials![0];
        task.taskId = randomUUID();
        task.materialId = randomUUID();
        task.resultId = randomUUID();
        const s = m.source!;
        s.sourceUrl = m.url = task.target.sourceUrl = item.url;
        s.platform = sourcePlatform(item.url);
        s.title = m.title = item.title;
        s.sourceIdentity = item.title;
        s.images = [];
        s.markdown = item.input;
        s.contentBlocks = [{ type: "text", text: item.input }];
        m.summary = item.intro;
        m.chunks = [
          {
            index: 0,
            original: item.input,
            translated: item.reading,
            complete: true,
          },
        ];
        task.source = task.report!.source = s;
        task.report!.materials = [m];
        return task;
      });
      await saveJson(profile, "preferences.json", { language });
      await saveJson(
        profile,
        "forwarding.json",
        forwardingStateSchema.parse({ version: 1, tasks }),
      );
      const { page } = await desktop({ mode: "test" });
      await button(page, label("阅读", "Reading")).click();
      for (const item of readingCases) {
        await button(page, item.title).click();
        const reader = page.locator(".reader-scroll");
        await expect(reader.locator("h1")).toHaveCount(1);
        await expect(reader.locator(".reader-meta")).not.toContainText(
          item.title,
        );
        await expect(reader.locator(".reader-introduction")).toHaveCount(
          String(item.intro) === item.reading ? 0 : 1,
        );
        if (item.id === "G02") {
          await expect(reader.locator("pre")).toContainText(
            "node preview.mjs --dry-run",
          );
          await expect(reader.locator("tbody tr").last()).toContainText(
            "200 毫秒",
          );
        }
        if (item.id === "R02" || item.id === "X01")
          await expect(reader.locator("blockquote")).toHaveCount(1);
        if (item.id === "W05")
          await expect(reader.locator("a")).toHaveAttribute(
            "href",
            "https://journal.example.test/notes",
          );
        await screenshot(reader, item.id + "-" + language + ".png");
        await button(page, label("原文", "Original")).click();
        await expect(reader.locator(".reader-introduction")).toHaveCount(0);
        await button(page, label("阅读版本", "Reading version")).click();
        await expect(reader.locator(".markdown")).toBeVisible();
        await page.keyboard.press("Escape");
      }
    },
  );

  test(
    "cached card, local text recognition and keyboard enlargement in " +
      language,
    async ({ profile, desktop }) => {
      const cache = join(profile, "material-images");
      await mkdir(cache);
      const svg =
        '<svg width="1400" height="800" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f3ebd9"/><text x="100" y="220" font-family="Arial" font-size="76" fill="#344a38">WEST GATE</text><text x="100" y="390" font-family="Arial" font-size="58" fill="#344a38">Turn left at the second bridge</text></svg>';
      await writeFile(
        join(cache, savedImageId),
        await sharp(Buffer.from(svg)).png().toBuffer(),
      );
      await writeFile(join(cache, savedImageId + ".type"), "image/png");
      const store = savedReading();
      const task = store.tasks[0],
        m = task.materials![0],
        s = m.source!;
      s.platform = "xiaohongshu";
      m.url =
        s.sourceUrl =
        task.target.sourceUrl =
          "https://www.xiaohongshu.com/explore/fictionalcard";
      m.title = s.title = "雨天的河边路线";
      s.markdown =
        "周六北门临时关闭，绕到西边走。\n\n![路线卡](<" + savedImageUrl + ">)";
      s.contentBlocks = [{ type: "text", text: s.markdown }];
      await readNoteImages(cache, s.images, new AbortController().signal);
      const annotated = imageText(s, s.markdown);
      if (process.platform === "darwin")
        expect(annotated.toLowerCase()).toContain("west gate");
      m.summary = "北门临时关闭，当天改走西门。";
      m.chunks = [
        {
          index: 0,
          original: s.markdown,
          translated: annotated,
          complete: true,
        },
      ];
      task.source = task.report!.source = s;
      task.report!.materials = [m];
      await saveJson(profile, "preferences.json", { language });
      await saveJson(
        profile,
        "forwarding.json",
        forwardingStateSchema.parse(store),
      );
      const { page } = await desktop({ mode: "test" });
      await button(page, label("阅读", "Reading")).click();
      await button(page, m.title).click();
      const card = page.locator(".reader-scroll .markdown img");
      await expect(card).toHaveAttribute(
        "aria-label",
        label("放大图片", "Enlarge image") + " · 路线卡",
      );
      await card.focus();
      await card.press("Enter");
      const dialog = page.getByRole("dialog", {
        name: label("放大图片", "Enlarge image"),
        exact: true,
      });
      await expect(dialog.locator("img")).toHaveAttribute(
        "src",
        "postrove-image://" + savedImageId,
      );
      await expect
        .poll(() =>
          dialog
            .locator("img")
            .evaluate((el: HTMLImageElement) => el.naturalWidth),
        )
        .toBe(1400);
      await screenshot(page, "card-" + language + ".png");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(card).toBeVisible();
      if (process.platform === "darwin") {
        await expect(page.locator(".reader-article blockquote")).toContainText(
          /west gate/i,
        );
        await expect(page.locator(".reader-article blockquote")).toContainText(
          /second bridge/i,
        );
      }
      await page.setViewportSize({ width: 1100, height: 1100 });
      await screenshot(
        page.locator(".reader-article"),
        "carousel-" + language + ".png",
      );
    },
  );
}
