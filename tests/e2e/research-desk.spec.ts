import { _electron as electron, test, expect } from "@playwright/test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { seedDemo } from "../support/demo";

for (const language of ["zh-CN", "en"] as const) {
  const en = language === "en";
  for (const seeded of [false, true])
    test(`research desk ${seeded ? "lookup and comparison" : "first launch"} in ${language}${en && seeded ? " @smoke" : ""}`, async ({}, info) => {
      const profile = await mkdtemp(join(tmpdir(), "postrove-desk-"));
      const demo = seeded ? await seedDemo(profile, language) : undefined;
      if (!seeded)
        await writeFile(
          join(profile, "preferences.json"),
          JSON.stringify({ language }),
        );
      const app = await electron.launch({
        args: ["--use-mock-keychain", "."],
        env: {
          ...process.env,
          POSTROVE_TEST_DATA: profile,
          POSTROVE_RUN_MODE: "review",
          POSTROVE_EVAL_DENY_KEYCHAIN: "1",
        },
      });
      try {
        const page = await app.firstWindow();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const shortcut = process.platform === "darwin" ? "Meta" : "Control";
        const shot = async (name: string) =>
          page.screenshot({
            path: info.outputPath(name + "-" + language + ".png"),
            animations: "disabled",
          });
        const widths = [1100, 640, 390];
        if (!demo) {
          const models = page.locator(".first-topic").getByRole("button", {
            name: en ? "Background models" : "后台模型",
          });
          await expect(models).toBeVisible();
          await page
            .locator(".first-topic img")
            .evaluate((img: HTMLImageElement) => img.decode());
          for (const width of widths) {
            await page.setViewportSize({
              width,
              height: width === 640 ? 480 : 760,
            });
            await shot("start-" + width);
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth - innerWidth,
              ),
            ).toBeLessThanOrEqual(0);
          }
          await models.click();
          await expect(page.locator(".model-settings")).toBeVisible();
          await page.keyboard.press(shortcut + "+n");
          await expect(page.locator("#message")).toBeFocused();
        } else {
          await expect(page.locator(".topic-card")).toHaveCount(1);
          await page.setViewportSize({ width: 1100, height: 760 });
          const toggle = page.locator(".sidebar-toggle");
          await toggle.click();
          const rail = page.locator(".topbar");
          await expect(rail).toHaveCSS("width", "68px");
          await shot("collapsed");
          await page.keyboard.press(shortcut + "+Backslash");
          await expect(rail).toHaveCSS("width", "220px");
          const chips = page.locator(".member-chip");
          await expect(chips).toHaveCount(4);
          await chips.first().click();
          await expect(chips).toHaveCount(3);
          await expect(page.locator("#message")).toBeFocused();
          await page.locator("#message").fill("a private draft");
          await page.keyboard.press(shortcut + "+k");
          const input = page.getByRole("combobox");
          await expect(input).toBeFocused();
          await input.fill("no-such-label");
          await expect(page.getByRole("option")).toHaveCount(0);
          await input.fill(en ? "pixel" : "像素");
          await expect(page.getByRole("option").nth(1)).toBeVisible();
          await input.press("ArrowDown");
          await expect(input).toHaveAttribute(
            "aria-activedescendant",
            "result-1",
          );
          await shot("search");
          await input.fill(en ? "a coin" : "先做一个能玩的场景");
          await expect(page.locator("#result-0")).toContainText(demo.question);
          await input.press("Enter");
          const compare = page.getByRole("button", {
            name: en ? "Compare" : "并排比较",
            exact: true,
          });
          await compare.click();
          await expect(compare).toHaveAttribute("aria-pressed", "true");
          for (const width of widths) {
            await page.setViewportSize({ width, height: 760 });
            const list = page.locator(".reply-list");
            await page.locator(".reply-jump-nav button").last().click();
            await expect(list.locator("article").last()).toBeFocused();
            await expect(list.locator("article").last()).toBeInViewport();
            await expect
              .poll(() => list.evaluate((el) => el.scrollLeft))
              .toBeGreaterThan(0);
            expect(
              await page
                .locator(".thread-modal")
                .evaluate((el) => el.scrollWidth - el.clientWidth),
            ).toBeLessThanOrEqual(1);
            await shot("compare-" + width);
          }
          await page.keyboard.press("Escape");
          await expect(page.locator("#message")).toHaveValue("a private draft");
          await page
            .getByRole("button", { name: en ? "Search" : "搜索", exact: true })
            .click();
          await input.fill("方向输入");
          await expect(page.getByRole("option")).toHaveCount(en ? 0 : 1);
          await input.fill("horizontal speed");
          await expect(page.getByRole("option")).toHaveCount(1);
          await input.press("Enter");
          await expect(page.locator(".reader-article h1")).toHaveText(
            demo.blueTitle,
          );
        }
        expect(errors).toEqual([]);
      } finally {
        await app.close();
        await rm(profile, { recursive: true, force: true });
      }
    });
}
