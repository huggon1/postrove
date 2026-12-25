import {
  test,
  expect,
  button,
  saveJson,
  screenshot,
  switchLanguage,
} from "../support/desktop";
import { randomUUID } from "node:crypto";

test("home and schedule cards use the saved zone and show a repeated name once", async ({
  profile,
  desktop,
}, info) => {
  const question = "Fictional scheduled briefing";
  await saveJson(profile, "focus-search.json", {
    version: 1,
    reports: [],
    follows: [
      {
        followId: randomUUID(),
        name: question,
        question,
        platforms: ["reddit"],
        advisorIds: ["reddit-ai-en"],
        period: "all",
        paused: false,
        revision: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: "2096-01-02T04:59:00.000Z",
        schedule: {
          version: 2,
          cadence: "once",
          timeZone: "America/New_York",
          startDate: "2096-01-01",
          times: ["23:59"],
        },
      },
    ],
  });
  const { page } = await desktop({ zone: "Asia/Shanghai" });

  for (const language of ["zh-CN", "en"] as const) {
    await switchLanguage(page, language);
    const en = language === "en";
    const homeTime = page.locator(".next-schedule time");
    await expect(homeTime).toContainText("23:59");
    await expect(page.locator(".next-schedule-zone")).toHaveText(
      "America/New_York",
    );
    const displayed = await homeTime.innerText();
    await button(page, en ? "Scheduled sends" : "定时发送").click();
    await expect(page.locator(".schedule-content time")).toHaveText(displayed);
    await expect(page.locator(".schedule-name")).toHaveCount(0);
    await expect(page.locator(".schedule-content h2")).toHaveText(question);
    for (const width of [1100, 640, 390]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(page.locator(".schedule-card")).toBeInViewport();
      const toggle = await page.getByRole("switch").boundingBox();
      expect(toggle!.width).toBeGreaterThan(toggle!.height * 1.5);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      await screenshot(page, `${language}-${width}.png`);
    }
  }
  await info.attach("copy-admission", {
    contentType: "application/json",
    body: JSON.stringify({
      existing:
        "Saved schedule zone and occurrence time, repeated in the existing next-send control.",
      requiredFeedback:
        "The next-send control shows the zone that determines the displayed occurrence.",
      trigger:
        "A future saved schedule is selected for the home next-send card.",
    }),
  });
});
