import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { _electron as electron, expect } from "@playwright/test";
import { seedDemo } from "../../tests/support/demo.ts";

const viewport = { width: 1100, height: 760 };
await mkdir("tmp/screens", { recursive: true });
for (const lang of ["en", "zh-CN"]) {
  const profile = await mkdtemp(join(tmpdir(), "postrove-demo-"));
  let app;
  try {
    const c = await seedDemo(profile, lang);
    app = await electron.launch({
      args: ["--use-mock-keychain", "."],
      env: {
        ...process.env,
        TZ: "Asia/Shanghai",
        POSTROVE_TEST_DATA: profile,
        POSTROVE_RUN_MODE: "review",
        POSTROVE_EVAL_DENY_KEYCHAIN: "1",
      },
    });
    const page = await app.firstWindow();
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.route(/^https?:/, (route) => route.abort());
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const display = await app.context().newCDPSession(page);
    await display.send("Emulation.setDeviceMetricsOverride", {
      ...viewport,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    async function capture(scene, publish = false) {
      await page.mouse.move(1, 1);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {})),
        );
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      });
      const rail = await page.locator(".topbar").boundingBox();
      const heading = await page.locator("main h1").first().boundingBox();
      expect(heading.x).toBeGreaterThanOrEqual(rail.width);
      expect(errors).toEqual([]);
      const { data } = await display.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, ...viewport, scale: 2 },
      });
      const png = Buffer.from(data, "base64");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
        2200, 1520,
      ]);
      await writeFile(
        join(
          publish ? "assets/screenshots" : "tmp/screens",
          `${scene}-${lang}.png`,
        ),
        png,
      );
    }
    await expect(page.locator(".topic-card")).toHaveCount(1);
    await expect(page.locator(".avatar-stack .avatar")).toHaveCount(4);
    await capture("topics", true);
    await page.locator(".topic-content").click();
    await expect(page.locator(".full-reply")).toHaveCount(4);
    await capture("topic", true);
    await page.locator(".compare-mode").click();
    await capture("compare", true);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: c.nav, exact: true }).click();
    await expect(page.locator(".reading-card-title")).toHaveCount(2);
    await capture("library");
    await page.getByRole("button", { name: c.title, exact: true }).click();
    await expect(page.locator(".reader-article h1")).toHaveText(c.title);
    await page
      .locator(".markdown img")
      .first()
      .evaluate((img) => img.decode());
    await capture("reading", true);
    await page.getByRole("button", { name: c.original, exact: true }).click();
    await page
      .locator(".markdown img")
      .first()
      .evaluate((img) => img.decode());
    await capture("reading-original");
  } finally {
    await app?.close();
    await rm(profile, { recursive: true, force: true });
  }
}
