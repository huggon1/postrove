import { test, expect, saveJson, button } from "../support/desktop";
import { seedDemo } from "../support/demo";

for (const language of ["zh-CN", "en"] as const) {
  const en = language === "en";
  for (const seeded of [false, true])
    test(`research desk ${seeded ? "lookup and comparison" : "first launch"} in ${language}${en && seeded ? " @smoke" : ""}`, async ({
      desktop,
      profile,
    }, info) => {
      const demo = seeded ? await seedDemo(profile, language, true) : undefined;
      if (!seeded) await saveJson(profile, "preferences.json", { language });
      const { page, app } = await desktop({ demo: seeded });
      await page.emulateMedia({ colorScheme: "light" });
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
        await page.setViewportSize({ width: 1100, height: 760 });
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true),
        );
        const watch = page.getByRole("button", {
          name: en ? /Watch demo/ : /观看演示/,
        });
        await expect(page.locator("video")).toHaveCount(0);
        await watch.click();
        const film = page.locator("video");
        await expect(film).toBeFocused();
        await expect(film).toHaveAttribute(
          "src",
          en ? "../assets/film/postrove.mp4" : "../assets/film/postrove-zh-CN.mp4",
        );
        await expect
          .poll(() => film.evaluate((el: HTMLVideoElement) => el.currentTime))
          .toBeGreaterThan(0);
        await expect
          .poll(() =>
            film.evaluate(
              (el: HTMLVideoElement) =>
                Array.from(el.textTracks).find(
                  (t) => t.mode === "showing" && t.cues?.length === 11,
                )?.language,
            ),
          )
          .toBe(language);
        await film.evaluate((el: HTMLVideoElement) => {
          el.pause();
          el.currentTime = 9.5;
        });
        await expect
          .poll(() => film.evaluate((el: HTMLVideoElement) => el.seeking))
          .toBe(false);
        await shot("watch");
        await page.keyboard.press("Escape");
        await expect(watch).toBeFocused();
        await expect(film).toHaveCount(0);
        const external: string[] = [];
        await page.route(/^https?:/, (route) => {
          external.push(new URL(route.request().url()).hostname);
          return route.abort();
        });
        const preview = button(page, en ? "Open sample topic" : "打开示例话题");
        await page.locator("#message").fill("My draft");
        await preview.click();
        await page.locator(".compare-mode").click();
        await expect(page.locator(".compare-mode")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(page.locator(".source-title")).toHaveCount(4);
        await expect(page.locator(".thread-modal .danger-text")).toHaveCount(0);
        await shot("sample");
        for (const source of await page.locator(".source-title").all()) {
          await source.click();
          const reader = page.locator(".reader-modal");
          await expect(reader.locator("h1").first()).toBeVisible();
          await expect(reader.locator("a")).toHaveCount(0);
          const image = reader.locator(".markdown img");
          if (await image.count()) {
            await image.evaluate((img: HTMLImageElement) => img.decode());
            expect(await image.getAttribute("src")).toMatch(/-lab\.svg$/);
          }
          await page.keyboard.press("Escape");
          await expect(source).toBeFocused();
        }
        // Esc cancels a nested search in place. Enter jumps directly to
        // a passage, even when a different source is already open.
        const lookup = page.getByRole("combobox");
        await page.keyboard.press(shortcut + "+k");
        await expect(lookup).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(page.locator(".compare-mode")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await page.locator(".source-title").last().click();
        for (const query of [
          "horizontal speed",
          en ? "after landing. Finally" : "最后加入",
        ]) {
          await page.keyboard.press(shortcut + "+k");
          await lookup.fill(query);
          await expect(page.getByRole("option").first()).toBeVisible();
          await lookup.press("Enter");
          await expect(page.locator(".reader-modal .markdown")).toContainText(
            query,
          );
          await expect
            .poll(() => page.evaluate(() => CSS.highlights.has("found")))
            .toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(page.locator(".compare-mode")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await page.keyboard.press("Escape");
        await expect(preview).toBeFocused();
        await expect(page.locator("#message")).toHaveValue("My draft");
        await expect(page.locator(".topic-card")).toHaveCount(0);
        expect(external).toEqual([]);
        await page.unroute(/^https?:/);
        await page.locator("#message").fill("");
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
        await expect(page.locator("html")).toHaveCSS(
          "background-color",
          "rgb(33, 33, 33)",
        );
        await shot("start-dark");
        await models.click();
        await expect(page.locator(".model-settings")).toBeVisible();
        await shot("models-dark");
        await page.keyboard.press(shortcut + "+n");
        await expect(page.locator("#message")).toBeFocused();
      } else {
        await expect(page.locator(".topic-card")).toHaveCount(1);
        await page.setViewportSize({ width: 1100, height: 760 });
        const toggle = page.locator(".sidebar-toggle");
        await page.emulateMedia({ colorScheme: "dark" });
        await shot("topic-dark");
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
        await page.emulateMedia({ colorScheme: "light" });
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
        await page.emulateMedia({ colorScheme: "dark" });
        await shot("compare-dark");
        await page.emulateMedia({ colorScheme: "light" });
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
        const sources = page.locator(".thread-modal .source-title");
        await expect(sources).toHaveCount(4);
        for (const source of await sources.all()) {
          await expect(source).toBeEnabled();
          await source.click();
          await expect(page.locator(".reader-article h1")).toBeVisible();
          await expect(
            page.locator(".reader-modal").getByRole("button", {
              name: en ? "Open source link" : "打开原链接",
            }),
          ).toHaveCount(0);
          await page.keyboard.press("Escape");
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
        await page.setViewportSize({ width: 1100, height: 760 });
        await page.emulateMedia({ colorScheme: "dark" });
        await expect(page.locator(".reader-article .markdown")).toContainText(
          "horizontal speed",
        );
        await expect
          .poll(() =>
            page.evaluate(() => {
              const rect = CSS.highlights.get("found")?.values().next()
                .value as Range | undefined;
              const scroll = document
                .querySelector(".reader-scroll")!
                .getBoundingClientRect();
              const hit = rect?.getBoundingClientRect();
              return (
                !!hit &&
                hit.height > 0 &&
                hit.top >= scroll.top &&
                hit.bottom <= scroll.bottom
              );
            }),
          )
          .toBe(true);
        await shot("reader-dark");
        await page.keyboard.press("Escape");
        await button(page, en ? "Reading" : "阅读").click();
        await expect(page.locator(".reading-card-title")).toHaveCount(4);
        const plain = page.locator(".reading-cover:not(:has(img))");
        await expect(plain).toHaveCount(2);
        const cover = page.locator(".reading-cover img").first();
        await cover.evaluate(
          (el: HTMLImageElement) => (el.src = "data:image/png;base64,AA=="),
        );
        await expect(cover).toBeHidden();
        await expect(page.locator(".reading-origin").first()).toBeVisible();
        await expect(page.locator(".reading-cover").first()).toHaveCSS(
          "background-image",
          "none",
        );
        await shot("library-dark");
        await page.locator(".library-search input").fill("horizontal speed");
        await expect(page.locator(".reading-card-title")).toHaveCount(1);
        await page.locator(".reading-card-title").click();
        await expect(page.locator(".reader-article .markdown")).toContainText(
          "horizontal speed",
        );
      }
      expect(errors).toEqual([]);
    });
}
