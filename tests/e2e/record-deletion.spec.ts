import { test, expect, button, saveJson } from "../support/desktop";
import { cp } from "node:fs/promises";
import { createServer } from "node:http";

// Failure cases: deletion removes a linked result or follow, undo loses identity,
// restart resurrects a hidden record, active deletion skips Stop confirmation,
// a repeated candidate reuses a deleted output, or invalid IPC changes history.
test("record deletion preserves independent results and persists undo and visibility", async ({
  profile,
  desktop,
  serve,
}, info) => {
  test.setTimeout(120_000);
  await saveJson(profile, "model-connection.json", {
    method: "generic_api",
    baseUrl: "http://127.0.0.1:1",
    api: "openai-completions",
    modelId: "fixture",
    apiKey: "fictional",
  });
  let activeSearch = false;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw);
    // Leave the response pending until Stop aborts the actual request.
    if (req.url === "/search" && input.prompt?.includes("Active deletion")) {
      activeSearch = true;
      res.once("close", () => {
        activeSearch = false;
      });
      return;
    }
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/search")
      res.end(
        JSON.stringify({
          rawReply: "Preserved platform answer.",
          citationExtraction: { state: "completed" },
          candidates: [
            {
              candidateId: crypto.randomUUID(),
              postKey: "x:123456789",
              url: "https://x.com/fixture/status/123456789",
              title: "Deletion source",
              description: "Fictional source",
            },
          ],
        }),
      );
    else if (req.url === "/collect")
      res.end(
        JSON.stringify([
          {
            id: "main",
            role: "main",
            url: input.url,
            title: "Deletion source",
            chunks: [],
            summary: "",
            state: "pending",
            source: {
              platform: "x",
              sourceUrl: input.url,
              sourceIdentity: "Fixture",
              title: "Deletion source",
              fetchedAt: new Date().toISOString(),
              markdown: "Source body.",
              contentBlocks: [{ type: "text", text: "Source body." }],
              images: [],
              completeness: "complete",
              completenessNote: "",
            },
          },
        ]),
      );
    else if (req.url === "/translate")
      res.end(JSON.stringify({ text: "已保存的来源正文。", truncated: false }));
    else if (req.url === "/summary") res.end(JSON.stringify("保存的摘要。"));
    else res.end("{}");
  });
  const endpoint = await serve(server);
  const launch = () => desktop({ mode: "test", endpoint, workers: "default" });
  let { app, page } = await launch();
  try {
    await page.evaluate(() =>
      window.postrove.saveAdvisorSettings({ enabled: ["x-grok-en"] }),
    );
    const started = await page.evaluate(() =>
      window.postrove.startFocusSearch({
        question: "Deletion review question",
        platforms: ["x"],
        period: "all",
      }),
    );
    expect(started.ok).toBe(true);
    const reports = async () => {
      const reply = await page.evaluate(() =>
        window.postrove.focusSearchReports(),
      );
      if (!reply.ok) throw new Error("Missing topics");
      return reply.value;
    };
    await expect
      .poll(async () => (await reports())[0]?.status)
      .toBe("completed");
    const report = (await reports())[0];
    const collect = async () =>
      page.evaluate((input) => window.postrove.addSearchCandidates(input), {
        reportId: report.reportId,
        candidateIds: report.sections[0].candidates.map(
          (item) => item.candidateId,
        ),
      });
    expect((await collect()).ok).toBe(true);
    const tasks = async () => {
      const reply = await page.evaluate(() =>
        window.postrove.forwardingTasks(),
      );
      if (!reply.ok) throw new Error("Missing reading");
      return reply.value;
    };
    await expect.poll(async () => (await tasks())[0]?.state).toBe("completed");
    const parsed = (await tasks())[0];
    await button(
      page.getByRole("navigation", { name: "主导航" }),
      "阅读",
    ).click();
    // Main commits completion before the debounced workspace snapshot reaches React.
    await expect(button(page, "Deletion source")).toBeVisible();
    await expect(page.locator(".reading-card-footer > span")).toHaveCount(0);
    await button(page, "删除内容").click();
    await expect(button(page, "Deletion source")).toHaveCount(0);
    await button(page, "撤销").click();
    await expect(button(page, "Deletion source")).toBeVisible();
    expect((await tasks())[0].materialId).toBe(parsed.materialId);
    await page.evaluate(
      (id) => window.postrove.deleteRecord({ kind: "task", id }),
      parsed.taskId,
    );
    await expect(button(page, "Deletion source")).toBeVisible();
    await button(page, "删除内容").click();
    await expect(button(page, "Deletion source")).toHaveCount(0);
    expect((await collect()).ok).toBe(true);
    await expect.poll(async () => (await tasks())[0]?.state).toBe("completed");
    expect((await tasks())[0].taskId).not.toBe(parsed.taskId);
    await button(
      page.getByRole("navigation", { name: "主导航" }),
      "话题",
    ).click();
    await page
      .getByRole("button", { name: /^Deletion review question/ })
      .click();
    let thread = page.getByRole("dialog", { name: "话题详情" });
    await thread.locator(".thread-toolbar .more-menu > button").click();
    await button(thread, "删除话题").click();
    await expect(
      page.getByRole("button", { name: /^Deletion review question/ }),
    ).toHaveCount(0);
    await app.close();
    ({ app, page } = await launch());
    await page.clock.install();
    await expect(
      page.getByRole("button", { name: /^Deletion review question/ }),
    ).toHaveCount(0);
    expect((await tasks())[0].state).toBe("completed");
    const invalid = await page.evaluate(() =>
      window.postrove.deleteRecord({ kind: "invalid", id: "bad" } as never),
    );
    expect(invalid.ok).toBe(false);
    await page.evaluate(() =>
      window.postrove.startFocusSearch({
        question: "Active deletion",
        platforms: ["x"],
        period: "all",
      }),
    );
    await expect.poll(() => activeSearch).toBe(true);
    await page.getByRole("button", { name: /^Active deletion/ }).click();
    thread = page.getByRole("dialog", { name: "话题详情" });
    await thread.locator(".thread-toolbar .more-menu > button").click();
    await button(thread, "删除话题").click();
    const confirmation = page.getByRole("dialog", {
      name: "停止并删除",
      exact: true,
    });
    await expect(confirmation).toBeVisible();
    await button(confirmation, "保留记录").click();
    await thread.locator(".thread-toolbar .more-menu > button").click();
    await button(thread, "删除话题").click();
    await button(confirmation, "停止并删除").click();
    await expect(confirmation).toBeHidden();
    await expect.poll(() => activeSearch).toBe(false);
    const journal = await page.evaluate(() =>
      window.postrove.recordDeletions(),
    );
    if (!journal.ok) throw new Error("Missing undo");
    const last = journal.value.at(-1)!;
    await page.evaluate(
      (id) => window.postrove.undoDeletion(id),
      last.operationId,
    );
    await expect
      .poll(
        async () =>
          (await reports()).find((item) => item.question === "Active deletion")
            ?.status,
      )
      .toBe("stopped");
    const startedAt = Date.now();
    const deleted = await page.evaluate(
      (ref) => window.postrove.deleteRecord(ref),
      last.records[0],
    );
    if (!deleted.ok || !deleted.value) throw new Error("Missing deletion");
    // Verify the eight-second window, then advance only this isolated app
    // to its exact expiry. The renderer owns the independent toast timer.
    const expires = Date.parse(deleted.value.expiresAt);
    expect(expires).toBeGreaterThanOrEqual(startedAt + 8000);
    expect(expires).toBeLessThanOrEqual(Date.now() + 8000);
    const restore = await app.evaluateHandle((_, boundary) => {
      const now = Date.now;
      Date.now = () => boundary;
      return () => {
        Date.now = now;
      };
    }, expires);
    try {
      await page.clock.fastForward(8100);
      const undo = await page.evaluate(
        (id) => window.postrove.undoDeletion(id),
        deleted.value.operationId,
      );
      expect(undo.ok).toBe(false);
      await expect(button(page, "撤销")).toHaveCount(0);
    } finally {
      await restore.evaluate((reset) => reset());
      await restore.dispose();
    }
    await page.screenshot({
      path: info.outputPath("retained-reading-after-topic-deletion.png"),
    });
  } finally {
    await app.close();
    if (process.env.POSTROVE_REVIEW_OUTPUT) {
      await cp(profile, process.env.POSTROVE_REVIEW_OUTPUT, {
        recursive: true,
      });
    }
  }
});
