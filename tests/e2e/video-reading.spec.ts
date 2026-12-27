import { test, expect, button, saveJson, screenshot } from "../support/desktop";
import { videoMaterial, chapters, intro } from "../fixtures/reading-video";
import { savedReading } from "../fixtures/saved-reading";
import { forwardingStateSchema } from "../../src/main/services/forwarding/store";
import { chapterMarkdown } from "../../src/shared/video-reading";

for (const language of ["zh-CN", "en"] as const) {
  test(
    "chapter reading, skimming, original captions and seeking in " + language,
    async ({ profile, desktop }) => {
      const label = (zh: string, en: string) => (language === "en" ? en : zh);
      const store = savedReading();
      const task = store.tasks[0];
      const m = videoMaterial("bilibili");
      const source = m.source!;
      m.summary = intro;
      m.state = "completed";
      m.chunks = [
        {
          index: 0,
          complete: true,
          original: source.evidence!.segments.map((s) => s.text).join("\n"),
          translated: chapters
            .map((ch) => chapterMarkdown(source.evidence!, ch))
            .join("\n\n"),
          speech: { first: 0, last: 7 },
          chapters,
        },
      ];
      task.source = task.report!.source = source;
      task.target.sourceUrl = m.url;
      task.materials = task.report!.materials = [m];
      await saveJson(profile, "preferences.json", { language });
      await saveJson(
        profile,
        "forwarding.json",
        forwardingStateSchema.parse(store),
      );
      const { page, app } = await desktop({ mode: "test" });
      await app.evaluate(({ shell }) => {
        shell.openExternal = async (url) => {
          (globalThis as any).videoUrl = url;
        };
      });
      await button(page, label("阅读", "Reading")).click();
      await button(page, m.title).click();
      const reader = page.locator(".reader-scroll");
      await expect(reader.locator(".video-chapter")).toHaveCount(2);
      await expect(reader.locator(".reader-introduction")).toHaveText(intro);
      await expect(reader.locator(".markdown")).toHaveCount(2);
      await screenshot(reader, "chapters-" + language + ".png");
      await button(
        reader,
        label("只看分段摘要", "Show chapter summaries only"),
      ).click();
      await expect(reader.locator(".markdown")).toHaveCount(0);
      await screenshot(reader, "skim-" + language + ".png");
      await button(reader, chapters[1].title).click();
      await expect(reader.locator(".markdown")).toHaveCount(1);
      await reader.getByRole("link", { name: "0:48–1:36" }).click();
      await expect
        .poll(() => app.evaluate(() => (globalThis as any).videoUrl))
        .toBe(source.evidence!.segments[4].url);
      await button(
        reader,
        label("展开全部正文", "Expand all chapters"),
      ).click();
      await button(page, label("原文", "Original")).click();
      await expect(reader.getByRole("link")).toHaveCount(8);
      await button(page, label("阅读版本", "Reading version")).click();
      await expect(reader.locator(".markdown")).toHaveCount(2);
      await page.setViewportSize({ width: 390, height: 760 });
      await expect
        .poll(() => reader.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBe(0);
      await screenshot(reader, "compact-" + language + ".png");
    },
  );
}

test("a partially processed long video maps the active chapter to its original speech and back", async ({
  profile,
  desktop,
}) => {
  const store = savedReading(),
    task = store.tasks[0];
  const lines = Array.from(
    { length: 88 },
    (_, i) => "这是演示中的第 " + i + " 句话，说明对焦和曝光选择之间的关系。",
  );
  const m = videoMaterial("youtube", lines);
  const source = m.source!;
  m.state = "partial";
  m.chunks = Array.from({ length: 11 }, (_, index) => {
    const first = index * 8,
      last = first + 7;
    const cut = lines.slice(first, last + 1);
    const chapter = {
      first,
      last,
      title: "场景 " + index,
      summary: "从行人走动到街道恢复安静。",
      body: cut.join("\n\n"),
    };
    return {
      index,
      speech: { first, last },
      original: cut.join("\n"),
      complete: index !== 10,
      translated:
        index === 10 ? "" : chapterMarkdown(source.evidence!, chapter),
      ...(index === 10 ? {} : { chapters: [chapter] }),
    };
  });
  task.state = "failed";
  task.target.sourceUrl = m.url;
  task.source = task.report!.source = source;
  task.materials = task.report!.materials = [m];
  await saveJson(profile, "preferences.json", { language: "zh-CN" });
  await saveJson(
    profile,
    "forwarding.json",
    forwardingStateSchema.parse(store),
  );
  const { page } = await desktop({ mode: "test" });
  await button(page, "阅读").click();
  await button(page, m.title).click();
  const reader = page.locator(".reader-scroll");
  await expect(reader.locator(".video-chapter")).toHaveCount(10);
  const active = reader.locator(".video-chapter").nth(5);
  await active.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await button(page, "原文").click();
  await expect(
    reader.getByRole("link", { name: "8:00", exact: true }),
  ).toBeInViewport();
  await reader
    .getByRole("link", { name: "11:12", exact: true })
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await button(page, "阅读版本").click();
  await expect(button(reader, "场景 7")).toBeInViewport();
  await expect(reader).not.toContainText("第 87 句话");
  await button(page, "原文").click();
  await expect(reader).toContainText("第 87 句话");
});
