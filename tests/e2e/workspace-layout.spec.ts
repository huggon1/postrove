import {
  test,
  expect,
  button,
  screenshot,
  switchLanguage,
} from "../support/desktop";

// The desktop sidebar becomes a compact navigation bar below 936 px.
// Check both sides of that breakpoint for clipped controls and duplicate headings.
test("topic navigation and settings fit both languages at desktop and compact widths", async ({
  desktop,
}, info) => {
  test.setTimeout(120_000);
  const { page } = await desktop();

  const measurements: unknown[] = [];
  for (const language of ["zh-CN", "en"] as const) {
    await switchLanguage(page, language);
    const english = language === "en";
    const settings = english ? "Settings" : "设置";
    await expect(button(page, settings)).toBeVisible();
    for (const width of [1280, 960, 936, 935, 760, 700, 640, 601, 390]) {
      await page.setViewportSize({
        width,
        height: width === 640 ? 480 : 900,
      });
      const sidebar = page.locator(".topbar .sidebar-toggle");
      if (width >= 936) await expect(sidebar).toBeVisible();
      else await expect(sidebar).toBeHidden();
      const controls = page.locator(
        width >= 936 ? ".topbar button" : ".topbar button:not(.sidebar-toggle)",
      );
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport();
        const bounds = await control.boundingBox();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      }
      for (const name of english
        ? ["Topics", "Reading", "Scheduled sends", "Settings"]
        : ["话题", "阅读", "定时发送", "设置"]) {
        await button(page, name).click();
        await expect(page.locator("main h1")).toHaveText(name);
        await expect(page.locator("main h1")).toHaveCount(1);
        if (name === settings) {
          const sections = page.getByRole("navigation", {
            name: english ? "Settings sections" : "设置分类",
          });
          await button(
            sections,
            english ? "Background models" : "后台模型",
          ).click();
          await expect(
            button(page, english ? "New connection" : "新建连接"),
          ).toBeVisible();
        }
        const bounds = await page.evaluate(() => {
          const main = document.querySelector("main")!;
          const heading = main.querySelector("h1")!.getBoundingClientRect();
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            mainOverflow: main.scrollWidth - main.clientWidth,
            headingLeft: heading.left,
            headingRight: heading.right,
            viewportWidth: window.innerWidth,
          };
        });
        expect(bounds.overflow).toBeLessThanOrEqual(1);
        expect(bounds.mainOverflow).toBeLessThanOrEqual(1);
        expect(bounds.headingLeft).toBeGreaterThanOrEqual(0);
        expect(bounds.headingRight).toBeLessThanOrEqual(bounds.viewportWidth);
        measurements.push({ language, width, name, ...bounds });
      }
      await screenshot(page, `${language}-${width}-settings.png`);
    }
  }
  await info.attach("layout-measurements", {
    body: JSON.stringify(measurements, null, 2),
    contentType: "application/json",
  });
});
