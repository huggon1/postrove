import {
  test,
  expect,
  button,
  field,
  saveJson,
  screenshot,
  switchLanguage,
} from "../support/desktop";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

test("alarm schedules save rich rules, validate previews, pause, and survive restart", async ({
  profile,
  desktop,
}, info) => {
  test.setTimeout(120_000);
  await saveJson(profile, "advisors.json", {
    version: 1,
    enabled: ["x-grok-zh"],
  });
  let { app, page } = await desktop();

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const snapshot = async () =>
    JSON.parse(await readFile(join(profile, "focus-search.json"), "utf8"));
  await button(page, "定时发送").click();
  await button(page, "新建定时消息").click();
  let editor = page.locator(".schedule-editor");
  await field(editor, "名称").fill("阅读简报");
  await field(editor, "消息内容").fill("这周有哪些值得阅读的长文章？");
  await field(editor, "发送时间").fill("08:30");
  await button(editor, "添加时间").click();
  await field(editor, "发送时间 2").fill("18:00");
  await button(editor, "周末").click();
  await field(editor, "重复周数").fill("2");
  await editor.locator("summary").click();
  await field(editor, "时区").selectOption("Asia/Shanghai");
  await field(editor, "开始日期").fill("2096-01-01");
  await field(editor, "结束日期（可选）").fill("2096-03-31");
  await expect(editor.locator(".schedule-preview time")).toHaveCount(3);
  const expected = await editor
    .locator(".schedule-preview time")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("datetime")));
  await screenshot(page, "zh-weekly.png");
  await field(editor, "发送时间 2").fill("08:30");
  await expect(editor.getByRole("alert")).toHaveText("发送时间重复，请调整");
  await expect(
    editor.getByRole("button", { name: "保存定时消息" }),
  ).toBeDisabled();
  await field(editor, "发送时间 2").fill("18:00");
  for (const day of ["星期六", "星期日"]) await button(editor, day).click();
  await expect(editor.getByRole("alert")).toHaveText("请选择发送星期");
  await button(editor, "周末").click();
  await field(editor, "结束日期（可选）").fill("2095-12-31");
  await expect(editor.getByRole("alert")).toHaveText(
    "结束日期应在开始日期当日或之后",
  );
  await field(editor, "结束日期（可选）").fill("2096-03-31");
  await editor.getByRole("button", { name: "保存定时消息" }).click();
  await expect(editor).toHaveCount(0);
  let saved = (await snapshot()).follows[0];
  expect(saved.schedule).toEqual({
    version: 2,
    cadence: "weekly",
    timeZone: "Asia/Shanghai",
    startDate: "2096-01-01",
    endDate: "2096-03-31",
    times: ["08:30", "18:00"],
    interval: 2,
    weekdays: [0, 6],
  });
  expect(saved.nextRunAt).toBe(expected[0]);
  await page.getByRole("switch", { name: "暂停定时发送" }).click();
  await expect(
    page.getByRole("switch", { name: "恢复定时发送" }),
  ).not.toBeChecked();
  expect((await snapshot()).follows[0].paused).toBe(true);
  await app.close();
  ({ app, page } = await desktop());
  page.on("pageerror", (error) => errors.push(error.message));
  await button(page, "定时发送").click();
  await expect(
    page.getByRole("switch", { name: "恢复定时发送" }),
  ).not.toBeChecked();
  await page.getByRole("switch", { name: "恢复定时发送" }).click();
  await expect(
    page.getByRole("switch", { name: "暂停定时发送" }),
  ).toBeChecked();
  await page.getByRole("button", { name: "编辑定时消息" }).click();
  editor = page.locator(".schedule-editor");
  await expect(field(editor, "发送时间 2")).toHaveValue("18:00");
  await field(editor, "重复").selectOption("monthly");
  await field(editor, "每月日期").selectOption("31");
  await expect(editor.getByText("缺少该日期的月份跳过")).toBeVisible();
  await field(editor, "按").selectOption("weekday");
  await field(editor, "第几个星期").selectOption("-1");
  await field(editor, "星期").selectOption("5");
  await screenshot(page, "zh-monthly.png");
  await editor.getByRole("button", { name: "保存定时消息" }).click();
  await expect(editor).toHaveCount(0);
  saved = (await snapshot()).follows[0];
  expect(saved.schedule.monthly).toEqual({
    kind: "weekday",
    ordinal: -1,
    weekday: 5,
  });
  expect(saved.schedule.interval).toBe(2);
  await switchLanguage(page, "en");
  await button(page, "Scheduled sends").click();
  await page.getByRole("button", { name: "Edit scheduled message" }).click();
  editor = page.locator(".schedule-editor");
  await field(editor, "Repeat").selectOption("interval");
  await field(editor, "Repeat interval").fill("90");
  await field(editor, "Interval unit").selectOption("minutes");
  await expect(field(editor, "Send time 2")).toHaveCount(0);
  await expect(editor.locator(".schedule-preview strong")).toHaveText(
    "Every 90 minutes",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor).toHaveCSS("opacity", "1");
  expect(
    await editor.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  await screenshot(page, "en-interval-compact.png");
  await editor.getByRole("button", { name: "Save schedule" }).click();
  await expect(editor).toHaveCount(0);
  expect((await snapshot()).follows[0].schedule).toMatchObject({
    cadence: "interval",
    interval: 90,
    unit: "minutes",
    times: ["08:30"],
  });
  await page.getByRole("button", { name: "Edit scheduled message" }).click();
  await field(editor, "Repeat").selectOption("once");
  await field(editor, "Date").fill("2000-01-01");
  await expect(editor.getByRole("alert")).toHaveText(
    "No future sends. Adjust the dates or repeat rule.",
  );
  await field(editor, "Date").fill("2096-12-25");
  await expect(editor.locator(".schedule-preview time")).toHaveCount(1);
  await screenshot(page, "en-once-compact.png");
  await page.setViewportSize({ width: 1280, height: 900 });
  await screenshot(page, "en-once-desktop.png");
  await editor.getByRole("button", { name: "Save schedule" }).click();
  await expect(editor).toHaveCount(0);
  expect((await snapshot()).follows[0].schedule).toEqual({
    version: 2,
    cadence: "once",
    timeZone: "Asia/Shanghai",
    startDate: "2096-12-25",
    times: ["08:30"],
  });
  expect(errors).toEqual([]);
  await info.attach("copy-admission", {
    contentType: "application/json",
    body: JSON.stringify(
      {
        existing: [
          "Name, message, recipients, save/cancel, weekdays, next send, pause/resume, ended",
        ],
        requiredControls: [
          "Repeat modes, time add/remove, day presets, interval, monthly position, zone, date bounds",
        ],
        requiredFeedback: {
          duplicate: "Repeated times",
          weekdays: "Empty weekly selection",
          dates: "End before start",
          expired: "No future occurrences",
          shortMonth: "Monthly day 29–31",
          preview: "Changed schedule inputs update the next occurrence dates",
        },
      },
      null,
      2,
    ),
  });
});

test("all repeat editors fit both languages and widths, with a retained ended record", async ({
  profile,
  desktop,
}, info) => {
  test.setTimeout(120_000);
  await saveJson(profile, "advisors.json", {
    version: 1,
    enabled: ["x-grok-zh"],
  });
  await saveJson(profile, "focus-search.json", {
    version: 1,
    reports: [],
    follows: [
      {
        followId: crypto.randomUUID(),
        name: "Archived briefing",
        question: "A finished demo message",
        platforms: ["x"],
        advisorIds: ["x-grok-zh"],
        period: "all",
        paused: false,
        revision: 1,
        createdAt: "2000-01-01T00:00:00.000Z",
        updatedAt: "2000-01-01T00:00:00.000Z",
        nextRunAt: null,
        schedule: {
          version: 2,
          cadence: "once",
          timeZone: "Asia/Shanghai",
          startDate: "2000-01-01",
          times: ["09:00"],
        },
      },
    ],
  });
  const { page } = await desktop();

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const measurements: unknown[] = [];
  for (const language of ["zh-CN", "en"] as const) {
    await switchLanguage(page, language);
    const en = language === "en";
    await button(page, en ? "Scheduled sends" : "定时发送").click();
    await expect(
      page.locator(".schedule-card").getByRole("switch"),
    ).toBeDisabled();
    await expect(page.locator(".schedule-card")).toContainText(
      en ? "Ended" : "已结束",
    );
    await button(page, en ? "New scheduled message" : "新建定时消息").click();
    const editor = page.locator(".schedule-editor");
    for (const cadence of ["once", "daily", "weekly", "monthly", "interval"]) {
      await field(editor, en ? "Repeat" : "重复").selectOption(cadence);
      if (cadence === "once")
        await field(editor, en ? "Date" : "日期").fill("2096-01-01");
      if (cadence === "monthly") {
        await field(editor, en ? "By" : "按").selectOption("weekday");
        await field(
          editor,
          en ? "Weekday position" : "第几个星期",
        ).selectOption("-1");
      }
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await editor.locator(".schedule-rules").scrollIntoViewIfNeeded();
        const bounds = await editor.evaluate((node) => ({
          dialogOverflow: node.scrollWidth - node.clientWidth,
          columnsOverflow:
            node.querySelector(".schedule-editor-columns")!.scrollWidth -
            node.querySelector(".schedule-editor-columns")!.clientWidth,
          controls: [
            ...node.querySelectorAll("input,select,button,textarea"),
          ].map((control) => {
            const r = control.getBoundingClientRect();
            return { left: r.left, right: r.right };
          }),
          viewportWidth: innerWidth,
        }));
        expect(bounds.dialogOverflow).toBeLessThanOrEqual(1);
        expect(bounds.columnsOverflow).toBeLessThanOrEqual(1);
        for (const control of bounds.controls) {
          expect(control.left).toBeGreaterThanOrEqual(0);
          expect(control.right).toBeLessThanOrEqual(bounds.viewportWidth);
        }
        await expect(
          button(editor, en ? "Save schedule" : "保存定时消息"),
        ).toBeInViewport();
        await expect(editor).toHaveCSS("opacity", "1");
        await screenshot(page, `${language}-${cadence}-${width}.png`);
        measurements.push({ language, cadence, width, ...bounds });
      }
    }
    await button(editor, en ? "Cancel" : "取消").click();
  }
  expect(errors).toEqual([]);
  await info.attach("schedule-layout", {
    body: JSON.stringify(measurements),
    contentType: "application/json",
  });
});
