import { test, expect, button, field, saveJson } from "../support/desktop";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";

test("development shows the version and packaged-update boundary", async ({
  desktop,
}, info) => {
  const { page } = await desktop({ mode: "test" });

  await button(page, "设置").click();
  await button(page, "关于").click();
  const updates = page.getByRole("region", { name: "应用更新", exact: true });
  await expect(updates).toBeVisible({ timeout: 5000 });
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  await expect(updates).toContainText(version);
  await expect(updates).toContainText("安装版");
  await page.screenshot({ path: info.outputPath("development-updates.png") });
});

test("update shutdown resumes queued searches on the next launch", async ({
  profile,
  desktop,
  serve,
}, info) => {
  const server = createServer((req, res) =>
    res.end(
      JSON.stringify(
        req.url === "/search"
          ? {
              rawReply: "Answer after restart",
              candidates: [],
              citationExtraction: { state: "empty" },
            }
          : {},
      ),
    ),
  );
  const endpoint = await serve(server);
  const launch = () => desktop({ mode: "test", endpoint, updates: true });
  let { app: application, page } = await launch();

  await application.evaluate(() =>
    (globalThis as any).fixtureServices.executionGate.pause(),
  );
  await page.evaluate(async () => {
    await window.postrove.saveAdvisorSettings({ enabled: ["x-grok-en"] });
    return window.postrove.startFocusSearch({
      question: "Resume saved search",
      platforms: ["x"],
      period: "all",
    });
  });
  await application.evaluate(async () => {
    (globalThis as any).fixtureUpdates.close();
    await (globalThis as any).fixtureServices.shutdown();
  });
  await application.close();
  expect(
    JSON.parse(await readFile(join(profile, "focus-search.json"), "utf8"))
      .reports[0].status,
  ).toBe("queued");
  ({ app: application, page } = await launch());
  await expect
    .poll(
      async () =>
        JSON.parse(await readFile(join(profile, "focus-search.json"), "utf8"))
          .reports[0].status,
    )
    .toBe("partial");
  await expect
    .poll(async () => {
      const tasks = JSON.parse(
        await readFile(join(profile, "tasks.json"), "utf8"),
      );
      return tasks.tasks[0].state;
    })
    .toBe("completed");
  const tasks = JSON.parse(await readFile(join(profile, "tasks.json"), "utf8"));
  expect(tasks.tasks[0].state).toBe("completed");
  await info.attach("queued-search-restart", {
    body: JSON.stringify(tasks),
    contentType: "application/json",
  });
});

test("updates preserve work through cancellation, signature failure, and installation waiting", async ({
  profile,
  desktop,
  serve,
}, info) => {
  let checkFails = true,
    downloadFails = true,
    stageFails = true;
  let slowDownload = false;
  let checks = 0,
    downloads = 0;
  const pending: Array<() => void> = [];
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/update") {
      checks++;
      if (checkFails) {
        res.writeHead(503);
        res.end();
        return;
      }
      res.end(
        JSON.stringify({
          version: "0.1.1",
          size: 4096,
          notes:
            "## Changes\n\nSaved data is retained. <script>window.injected=true</script>",
        }),
      );
    } else if (req.url === "/download") {
      downloads++;
      if (downloadFails) {
        res.writeHead(503);
        res.end();
        return;
      }
      res.write(Buffer.alloc(1024));
      if (slowDownload) pending.push(() => res.end(Buffer.alloc(3072)));
      else res.end(Buffer.alloc(3072));
    } else if (req.url === "/stage") {
      res.writeHead(stageFails ? 500 : 200);
      res.end("{}");
    } else if (req.url === "/search") {
      pending.push(() =>
        res.end(
          JSON.stringify({
            rawReply: "Original platform answer",
            candidates: [],
          }),
        ),
      );
    } else if (req.url === "/collect") {
      pending.push(() => res.end(JSON.stringify([])));
    } else {
      res.end(JSON.stringify("Fixture result"));
    }
  });
  const endpoint = await serve(server);
  await saveJson(profile, "model-connection.json", {
    method: "generic_api",
    baseUrl: "http://127.0.0.1:1",
    api: "openai-completions",
    modelId: "fixture",
    apiKey: "fictional",
  });
  const { app: application, page } = await desktop({
    mode: "test",
    endpoint,
    workers: "default",
    updates: true,
  });
  try {
    await page.setViewportSize({ width: 1024, height: 760 });
    await button(page, "设置").click();
    await button(page, "关于").click();
    const updates = page.getByRole("region", { name: "应用更新", exact: true });
    await button(updates, "检查更新").click();
    await expect(updates).toContainText("检查更新失败");
    checkFails = false;
    await button(updates, "重试").click();
    await expect(updates).toContainText("0.1.1");
    expect(downloads).toBe(0);
    await button(page, "稍后").click();
    await expect(
      page.getByText("Postrove 0.1.1 已发布", { exact: true }),
    ).toHaveCount(0);
    await button(page, "话题").first().click();
    await button(page, "设置").click();
    await button(page, "关于").click();
    await expect(updates).toBeVisible();
    await button(updates, "更新说明").click();
    expect(await page.evaluate(() => (window as any).injected)).toBeUndefined();
    await button(updates, "下载更新").click();
    await expect(updates).toContainText("下载失败");
    downloadFails = false;
    slowDownload = true;
    await button(updates, "重试").click();
    await expect(updates.getByRole("progressbar")).toBeVisible();
    await button(updates, "取消下载").click();
    await expect(button(updates, "下载更新")).toBeVisible();
    pending.splice(0).forEach((finish) => finish());
    slowDownload = false;
    await button(updates, "下载更新").click();
    await expect(button(updates, "安装并重启")).toBeVisible();
    await button(updates, "安装并重启").click();
    await expect(updates).toContainText("安装包验证失败");
    expect(
      await application.evaluate(
        () => (globalThis as any).fixtureServices.executionGate.paused,
      ),
    ).toBe(false);
    stageFails = false;
    const startSearch = () =>
      page.evaluate(async () => {
        await window.postrove.saveAdvisorSettings({ enabled: ["x-grok-en"] });
        return window.postrove.startFocusSearch({
          question: "Hold running search",
          platforms: ["x"],
          period: "week",
        });
      });
    const first = await startSearch();
    expect(first.ok).toBe(true);
    await expect
      .poll(() =>
        application.evaluate(
          () => (globalThis as any).fixtureServices.executionGate.jobs.length,
        ),
      )
      .toBe(1);
    await page.evaluate(() =>
      window.postrove.addLink("https://github.com/fixture/held"),
    );
    await expect
      .poll(() =>
        application.evaluate(
          () => (globalThis as any).fixtureServices.executionGate.jobs.length,
        ),
      )
      .toBe(2);
    await button(updates, "重试").click();
    const confirmation = page.getByRole("dialog");
    await expect(confirmation).toContainText("任务正在运行");
    await button(confirmation, "任务完成后安装").click();
    await expect(updates).toContainText("等待当前任务完成");
    await startSearch();
    await page.evaluate(() =>
      window.postrove.addLink("https://github.com/fixture/queued"),
    );
    expect(
      await application.evaluate(
        () => (globalThis as any).fixtureServices.executionGate.jobs.length,
      ),
    ).toBe(2);
    await page.screenshot({ path: info.outputPath("waiting-for-tasks.png") });
    await button(updates, "取消等待").click();
    await expect
      .poll(() =>
        application.evaluate(
          () => (globalThis as any).fixtureServices.executionGate.jobs.length,
        ),
      )
      .toBe(3);
    await button(updates, "安装并重启").click();
    await button(page.getByRole("dialog"), "任务完成后安装").click();
    for (let attempt = 0; attempt < 8; attempt++) {
      pending.splice(0).forEach((finish) => finish());
      if (
        await readFile(join(profile, "install-request.json"), "utf8").catch(
          () => "",
        )
      )
        break;
      await new Promise((done) => setTimeout(done, 150));
    }
    await expect
      .poll(async () => {
        pending.splice(0).forEach((finish) => finish());
        return JSON.parse(
          await readFile(join(profile, "install-request.json"), "utf8").catch(
            () => "{}",
          ),
        );
      })
      .toEqual({ version: "0.1.1" });
    const saved = JSON.parse(
      await readFile(join(profile, "focus-search.json"), "utf8"),
    );
    expect(saved.reports[0].sections[0].rawReply).toBe(
      "Original platform answer",
    );
    expect(saved.reports.some((r: any) => r.status === "queued")).toBe(true);
    await info.attach("update-acceptance", {
      body: JSON.stringify({
        checks,
        downloads,
        boundary:
          "Production UI, IPC, update service, search and parsing queues; controlled transport and native staging; installation callback recorded",
      }),
      contentType: "application/json",
    });
    await page.screenshot({
      path: info.outputPath("installation-requested.png"),
    });
    await button(page, "偏好设置").click();
    await field(page, "界面语言").selectOption("en");
    await button(page, "About").click();
    await expect(
      page.getByRole("region", { name: "Application updates", exact: true }),
    ).toBeVisible();
  } finally {
    pending.splice(0).forEach((finish) => finish());
    await application
      .evaluate(async () => {
        (globalThis as any).fixtureUpdates.close();
        await (globalThis as any).fixtureServices.shutdown();
      })
      .catch(() => {});
  }
});
