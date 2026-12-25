import {
  test,
  expect,
  button,
  field,
  saveJson,
  screenshot,
} from "../support/desktop";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// Real Electron, persisted stores, IPC and controlled platform boundary.
// Checks role identity, shared connection, frozen languages, progressive settings,
// partial receipts, source collection, schedules, immutable files and restart.
test("topic workspace connects experts, sends independently, reads and schedules", async ({
  profile,
  desktop,
  serve,
}) => {
  test.setTimeout(120000);
  await mkdir(join(profile, "platform-browser/shared"), { recursive: true });
  await saveJson(profile, "advisors.json", { version: 1, enabled: [] });
  await saveJson(profile, "model-connection.json", {
    method: "generic_api",
    baseUrl: "http://127.0.0.1:1",
    api: "openai-completions",
    modelId: "fixture",
    apiKey: "fictional",
  });
  const submitted: any[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw);
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/search") {
      submitted.push(input);
      if (input.platform === "xiaohongshu") {
        res.writeHead(403);
        res.end("{}");
        return;
      }
      res.end(
        JSON.stringify({
          rawReply:
            input.promptLanguage === "en"
              ? "# Reading habits\n\nUse small queues and keep source links."
              : "# 阅读习惯\n\n保持小队列，保留原帖链接。",
          candidates: [
            {
              candidateId: crypto.randomUUID(),
              postKey: "x:123456789",
              url: "https://x.com/fictional/status/123456789",
              title: "A reader’s workflow",
              description: "Keep a small queue and revisit useful sources.",
            },
          ],
          citationExtraction: { state: "completed" },
        }),
      );
    } else if (req.url === "/collect")
      res.end(
        JSON.stringify([
          {
            id: "main",
            role: "main",
            url: input.url,
            title: "A reader’s workflow",
            chunks: [],
            summary: "",
            state: "pending",
            source: {
              platform: "x",
              sourceUrl: input.url,
              sourceIdentity: "Reader",
              title: "A reader’s workflow",
              fetchedAt: new Date().toISOString(),
              markdown: "# Reading\n\nKeep a small queue.",
              contentBlocks: [
                { type: "text", text: "# Reading\n\nKeep a small queue." },
              ],
              images: [],
              completeness: "complete",
              completenessNote: "",
            },
          },
        ]),
      );
    else if (req.url === "/translate")
      res.end(
        JSON.stringify({
          text: "# 阅读\n\n保持一个小队列。",
          truncated: false,
        }),
      );
    else if (req.url === "/summary")
      res.end(JSON.stringify("作者分享了管理阅读队列的方法。"));
    else {
      res.writeHead(404);
      res.end("{}");
    }
  });
  const endpoint = await serve(server);
  const launch = () => desktop({ mode: "test", endpoint, workers: "default" });
  let { app, page } = await launch();

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await expect(
    page.getByRole("heading", { name: "话题", exact: true }),
  ).toBeVisible();
  await button(page, "管理成员").click();
  const members = page.getByRole("dialog", { name: "我的成员", exact: true });
  await expect(
    members.getByRole("switch", { name: "Grok · 中文" }),
  ).toBeDisabled();
  await members
    .getByRole("button", { name: "连接平台", exact: false })
    .first()
    .click();
  await expect(button(members, "打开登录窗口")).toBeVisible();
  await screenshot(page, "member-sign-in.png");
  await button(members, "关闭").click();
  // A platform session is observed through its real status boundary.
  await saveJson(
    profile,
    "platform-browser/shared/postrove-session-status.json",
    {
      cookies: [
        { name: "auth_token", domain: ".x.com", expires: -1 },
        { name: "ct0", domain: ".x.com", expires: -1 },
        { name: "web_session", domain: ".xiaohongshu.com", expires: -1 },
      ],
    },
  );
  await button(page, "管理成员").click();
  for (const name of ["Grok · 中文", "Grok · 英文", "点点 · 中文"])
    await members.getByRole("switch", { name }).click();
  await expect(
    members.getByRole("switch", { name: "Grok · 中文" }),
  ).toBeChecked();
  await screenshot(page, "shared-language-experts.png");
  await members.getByRole("switch", { name: "Grok · 英文" }).click();
  const disable = page.getByRole("dialog", { name: "停用专家", exact: true });
  await expect(disable).toHaveCSS("opacity", "1");
  await screenshot(page, "member-disable-confirmation.png");
  await button(disable, "停用专家").click();
  await expect(
    members.getByRole("switch", { name: "Grok · 英文" }),
  ).not.toBeChecked();
  await members.getByRole("switch", { name: "Grok · 英文" }).click();
  await button(members, "管理配置").first().click();
  await screenshot(page, "member-shared-connection.png");
  await button(members, "退出登录").click();
  const logout = page.getByRole("dialog", { name: "退出登录", exact: true });
  await screenshot(page, "member-logout-confirmation.png");
  await button(logout, "取消").click();
  await expect(members).toBeVisible();
  await button(members, "关闭").click();
  // Recipient selection is deliberate after membership changes.
  await button(page, "选择接收成员").click();
  for (const name of ["Grok · 中文", "Grok · 英文", "点点 · 中文"])
    await page
      .getByRole("region", { name: "发起话题" })
      .getByRole("checkbox", { name, exact: true })
      .check();
  await button(page, "完成").click();
  await page
    .getByRole("textbox", { name: "话题内容" })
    .fill("大家怎样保存有用的阅读内容？");
  await button(page, "发送").click();
  const thread = page.getByRole("dialog", { name: "话题详情" });
  await expect(thread).toBeVisible();
  await expect.poll(() => submitted.length).toBe(3);
  await expect(
    thread.getByText("# Reading habits", { exact: false }),
  ).not.toBeVisible();
  await expect(
    thread.getByRole("heading", { name: "Reading habits" }),
  ).toBeVisible();
  await expect(thread.getByRole("heading", { name: "阅读习惯" })).toBeVisible();
  await button(thread, "成员回执").click();
  await expect(thread.getByRole("region", { name: "成员回执" })).toContainText(
    "失败",
  );
  await screenshot(page, "topic-with-receipts.png");
  await expect
    .poll(
      async () =>
        JSON.parse(await readFile(join(profile, "focus-search.json"), "utf8"))
          .reports[0]?.status,
    )
    .toBe("partial");
  const stored = JSON.parse(
    await readFile(join(profile, "focus-search.json"), "utf8"),
  ).reports[0];
  expect(
    new Set(stored.sections.map((section: any) => section.runId)).size,
  ).toBe(3);
  expect(stored.sections[0].connectionId).toBe(stored.sections[1].connectionId);
  const result = await readFile(
    join(profile, "results/search", stored.taskId, "result.md"),
    "utf8",
  );
  expect(result).toContain("Reading habits");
  expect(result).toContain("阅读习惯");
  await thread.locator(".thread-toolbar .more-menu > button").click();
  await button(thread, "收取全部").click();
  await expect
    .poll(
      async () =>
        JSON.parse(await readFile(join(profile, "forwarding.json"), "utf8"))
          .tasks[0]?.state,
    )
    .toBe("completed");
  expect(
    JSON.parse(await readFile(join(profile, "forwarding.json"), "utf8")).tasks,
  ).toHaveLength(1);
  await button(thread, "关闭").click();
  await button(
    page.getByRole("navigation", { name: "主导航" }),
    "阅读",
  ).click();
  await button(page, "A reader’s workflow").click();
  const reader = page.getByRole("dialog", { name: "阅读内容" });
  await expect(reader).toContainText("保持一个小队列");
  await button(reader, "原文").click();
  await expect(reader).toContainText("Keep a small queue");
  await screenshot(page, "reading-original.png");
  await button(reader, "关闭").click();
  await button(page, "设置").click();
  await button(page, "偏好设置").click();
  await page
    .getByRole("combobox", { name: "阅读语言", exact: true })
    .selectOption("en");
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.postrove.preferences()))
          .readingLanguage,
    )
    .toBe("en");
  await button(
    page.getByRole("navigation", { name: "主导航" }),
    "定时发送",
  ).click();
  await button(page, "新建定时消息").click();
  const editor = page.getByRole("dialog", { name: "新建定时消息" });
  await field(editor, "消息内容").fill("每周有哪些值得读的长文章？");
  await field(editor, "重复").selectOption("weekly");
  await field(editor, "发送时间").fill("08:30");
  await screenshot(page, "schedule-weekly-form.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot(page, "schedule-weekly-narrow.png");
  await page.setViewportSize({ width: 1100, height: 760 });
  await editor.getByRole("button", { name: "保存定时消息" }).click();
  await expect(
    page.getByRole("heading", { name: "每周有哪些值得读的长文章？" }),
  ).toBeVisible();
  await screenshot(page, "scheduled-message.png");
  await button(
    page.getByRole("navigation", { name: "主导航" }),
    "话题",
  ).click();
  await expect(
    button(page.getByRole("navigation", { name: "主导航" }), "话题"),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "话题", exact: true }),
  ).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await screenshot(page, "topic-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot(page, "topic-compact.png");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
  await app.close();
  ({ app, page } = await launch());
  await expect(
    page.getByRole("button", { name: /^大家怎样保存有用/ }),
  ).toBeVisible();
  expect(
    (await page.evaluate(() => window.postrove.advisorSettings())).ok,
  ).toBe(true);
  expect(
    await readFile(
      join(profile, "results/search", stored.taskId, "result.md"),
      "utf8",
    ),
  ).toBe(result);
});
