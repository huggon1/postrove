import {
  test,
  expect,
  button,
  saveJson,
  screenshot,
  switchLanguage,
} from "../support/desktop";
import { type Page } from "@playwright/test";
import type { TopicView } from "../../src/shared/focus-search-contracts";
import { demoTopic } from "../support/demo";

// Production controls and IPC use a fresh fictional profile. Controlled failures
// hold only the named operation, preserve successful account observations, and
// exercise the initiating dialog's feedback rather than a background banner.
test.beforeEach(async ({ profile }) => {
  await saveJson(profile, "advisors.json", {
    version: 1,
    enabled: ["reddit-ai-en"],
  });
});
async function seedSchedules(page: Page) {
  return page.evaluate(async () => {
    const ids: string[] = [];
    for (const name of ["Fixture A", "Fixture B"]) {
      const reply = await window.postrove.saveFollow({
        name,
        question: name,
        advisorIds: ["reddit-ai-en"],
        platforms: ["reddit"],
        period: "all",
        schedule: {
          version: 2,
          cadence: "weekly",
          interval: 1,
          timeZone: "Asia/Shanghai",
          startDate: "2096-01-01",
          times: ["08:30"],
          weekdays: [1, 2, 3, 4, 5],
        },
      });
      if (!reply.ok) throw Error(reply.message);
      ids.push(reply.value.followId);
    }
    return ids;
  });
}

test("pending schedule actions remain local and retry repeats the failed mutation", async ({
  desktop,
}) => {
  const { app, page } = await desktop();
  await expect(page.locator(".composer")).toBeVisible();
  const [firstId] = await seedSchedules(page);
  await app.evaluate(({ ipcMain }, firstId) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<
      string,
      (...args: any[]) => any
    >;
    const original = handlers.get("search:pause-follow")!;
    const state: any = ((globalThis as any).operationFixture = { calls: 0 });
    handlers.set("search:pause-follow", (event, input) => {
      if (input.followId === firstId && ++state.calls === 1)
        return new Promise((resolve) => {
          state.release = resolve;
        });
      return original(event, input);
    });
  }, firstId);
  await button(page, "定时发送").click();
  const first = page.locator(".schedule-card").filter({ hasText: "Fixture A" });
  const second = page
    .locator(".schedule-card")
    .filter({ hasText: "Fixture B" });
  await first.getByRole("switch").click();
  await expect(first.getByRole("switch")).toBeDisabled();
  await expect(second.getByRole("switch")).toBeEnabled();
  await second.getByRole("switch").click();
  await expect(second).toContainText("已暂停");
  await button(page, "话题").click();
  await page
    .getByRole("textbox", { name: "话题内容", exact: true })
    .fill("A separate action remains available");
  await expect(button(page, "发送")).toBeEnabled();
  await app.evaluate(() =>
    (globalThis as any).operationFixture.release({
      ok: false,
      message: "操作未完成，请重试",
    }),
  );
  await button(page, "定时发送").click();
  await expect(first.getByRole("alert")).toContainText("操作未完成");
  await button(first, "重试").click();
  await expect(first).toContainText("已暂停");
  expect(
    await app.evaluate(() => (globalThis as any).operationFixture.calls),
  ).toBe(2);
  await expect(first.getByRole("alert")).toHaveCount(0);
  await screenshot(page, "scoped-actions.png");
});

test("account and speech read failures retain recovery controls and expert disable shows schedule impact", async ({
  desktop,
}, info) => {
  const { app, page } = await desktop();
  await expect(page.locator(".composer")).toBeVisible();
  await seedSchedules(page);
  await app.evaluate(({ ipcMain }) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<
      string,
      (...args: any[]) => any
    >;
    const originalSpeech = handlers.get("speech-install:view")!;
    const state = ((globalThis as any).readFixture = {
      failAccounts: false,
      failSpeech: true,
      failBilibili: false,
      speechCalls: 0,
    });
    for (const [channel, failure, name] of [
      ["platform-connection:status", "failAccounts", "Fictional account"],
      ["reading-site:status", "failBilibili", "Fictional Bilibili account"],
    ] as const) {
      handlers.set(channel, async () =>
        state[failure]
          ? { ok: false, message: "状态读取失败" }
          : {
              ok: true,
              value: { signedIn: true, installed: true, account: { name } },
            },
      );
    }
    handlers.set("speech-install:view", (...args) => {
      state.speechCalls++;
      if (state.failSpeech) throw Error("Fixture read failed");
      return originalSpeech(...args);
    });
  });
  const setFailure = (
    key: "failAccounts" | "failBilibili" | "failSpeech",
    fail: boolean,
    refresh = false,
  ) =>
    app.evaluate(
      ({ BrowserWindow }, { key, fail, refresh }) => {
        (globalThis as any).readFixture[key] = fail;
        if (refresh)
          BrowserWindow.getAllWindows()[0].webContents.send("postrove:changed");
      },
      { key, fail, refresh },
    );
  for (const language of ["zh-CN", "en"] as const) {
    await switchLanguage(page, language);
    const english = language === "en";
    await button(page, english ? "Manage members" : "管理成员").click();
    const members = page.locator(".member-modal");
    const card = members.locator(".shared-adapter-card").first();
    await expect(card.locator(".platform-account-name")).toHaveText(
      "Fictional account",
    );
    if (english) {
      await setFailure("failAccounts", true, true);
    } else {
      await button(card, "管理配置").click();
      await setFailure("failAccounts", true);
      await button(members, "检查登录状态").click();
      await expect(members.locator(".identity-status")).toHaveText("读取失败");
      await button(members, "返回成员列表").click();
    }
    await expect(card.locator(".connection-pill")).toHaveText(
      english ? "Read failed" : "读取失败",
    );
    await expect(card.locator(".platform-account-name")).toHaveText(
      "Fictional account",
    );
    await expect(card.locator(".connection-pill")).not.toHaveClass(/connected/);
    await expect(card.getByRole("alert")).toBeVisible();
    await setFailure("failAccounts", false);
    await button(card, english ? "Reload" : "重新加载").click();
    await expect(card.locator(".connection-pill")).toHaveText(
      english ? "Connected" : "已连接",
    );
    await members
      .getByRole("switch", {
        name: english ? "Reddit AI · English" : "Reddit AI · 英文",
        exact: true,
      })
      .click();
    const impact = page.getByRole("dialog", {
      name: english ? "Disable expert" : "停用专家",
      exact: true,
    });
    await expect(impact).toContainText(
      english
        ? "Affects 2 scheduled messages; 2 will be paused."
        : "影响 2 条定时消息，其中 2 条将暂停",
    );
    await screenshot(page, `disable-impact-${language}.png`);
    await button(impact, english ? "Cancel" : "取消").click();
    await button(members, english ? "Close" : "关闭").click();
    await button(page, english ? "Settings" : "设置").click();
    if (!english) {
      await setFailure("failAccounts", true);
      await button(page, "管理成员").click();
      const unknownMember = page.locator(".member-modal");
      const unknownCard = unknownMember.locator(".shared-adapter-card").first();
      await expect(unknownCard.locator(".connection-pill")).toHaveText(
        "读取失败",
      );
      await button(unknownCard, "管理配置").click();
      await expect(unknownMember.locator(".setup-state")).not.toContainText(
        "Google Chrome",
      );
      await page.keyboard.press("Escape");
      await button(page, "能力地图").click();
      await page.locator(".capability-platform").first().click();
      await page.locator(".capability-setup-status").first().click();
      const requirements = page.getByRole("dialog").last();
      await expect(requirements.getByRole("alert")).toHaveText("状态读取失败");
      await setFailure("failAccounts", false);
      await button(requirements, "重新加载").click();
      await expect(requirements.getByRole("alert")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await button(page, "Bilibili").click();
      await page.locator(".capability-setup-status").last().click();
      const biliRequirements = page.getByRole("dialog").last();
      await expect(biliRequirements).toContainText(
        "Fictional Bilibili account",
      );
      await setFailure("failBilibili", true, true);
      await expect(biliRequirements.getByRole("alert")).toHaveText(
        "状态读取失败",
      );
      await expect(biliRequirements).toContainText(
        "Fictional Bilibili account",
      );
      await page.keyboard.press("Escape");
      const biliPlatform = page.getByRole("dialog").last();
      await expect(biliPlatform.getByRole("alert")).toHaveText("状态读取失败");
      await setFailure("failBilibili", false);
      await button(biliPlatform, "重新加载").click();
      await expect(biliPlatform.getByRole("alert")).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    await button(page, english ? "Speech to text" : "语音转文字").click();
    const speech = page.locator(".speech-install-card");
    await expect(speech.getByRole("status")).toHaveText(
      english ? "Read failed" : "读取失败",
    );
    await expect(speech).not.toContainText(english ? "Loading…" : "正在读取…");
    await screenshot(page, `read-failure-${language}.png`);
    await setFailure("failSpeech", false);
    await button(speech, english ? "Reload" : "重新加载").click();
    await expect(speech.getByRole("alert")).toHaveCount(0);
    await expect(button(speech, english ? "Reload" : "重新加载")).toHaveCount(
      0,
    );
    await setFailure("failSpeech", true);
  }
  await button(page, "Manage members").click();
  await page
    .getByRole("switch", { name: "Reddit AI · English", exact: true })
    .click();
  const confirmation = page.getByRole("dialog", {
    name: "Disable expert",
    exact: true,
  });
  await expect(confirmation).toContainText(
    "Affects 2 scheduled messages; 2 will be paused.",
  );
  await screenshot(page, "disable-impact-en.png");
  await button(confirmation, "Disable expert").click();
  await expect
    .poll(async () => {
      const reply = await page.evaluate(() => window.postrove.follows());
      return reply.ok && reply.value.every((follow) => follow.paused);
    })
    .toBe(true);
  await info.attach("copy-admission", {
    body: JSON.stringify([
      {
        message: "Reload / 重新加载",
        source: "Required operation",
        trigger:
          "A configuration or snapshot read failed; retry reloads that state",
      },
      {
        message: "Read failed / 读取失败",
        source: "Required operation",
        trigger: "Account or speech state retrieval failed",
      },
      {
        message: "Affects {0} scheduled messages; {1} will be paused.",
        source: "Required operation",
        trigger:
          "Confirm disabling an expert present in future schedule recipients",
      },
    ]),
    contentType: "application/json",
  });
});

test("delete and update errors remain in their active confirmation dialogs in both languages", async ({
  desktop,
}) => {
  const { app, page } = await desktop();
  await expect(page.locator(".composer")).toBeVisible();
  const report = demoTopic("zh-CN");
  report.question = "UI feedback topic";
  report.status = "running";
  await app.evaluate(({ ipcMain, BrowserWindow }, report) => {
    const handlers = (ipcMain as any)._invokeHandlers as Map<
      string,
      (...args: any[]) => any
    >;
    const { submissions, ...content } = report;
    const row: TopicView = { reportId: report.reportId, submissions, content };
    if (!handlers.has("search:topics")) throw Error("Missing topic list IPC");
    handlers.set("search:topics", async () => ({ ok: true, value: [row] }));
    handlers.set("records:delete", async () => ({
      ok: false,
      message: "操作未完成，请重试",
    }));
    handlers.set("updates:view", async () => ({
      ok: true,
      value: {
        version: "0.1.0",
        state: "downloaded",
        release: { version: "0.1.1", notes: "" },
        jobs: [{ id: report.taskId, kind: "search", label: report.question }],
      },
    }));
    handlers.set("updates:install", async (_event, wait) =>
      wait
        ? { ok: false, message: "更新操作失败，请重试" }
        : { ok: true, value: { requiresWait: true } },
    );
    BrowserWindow.getAllWindows()[0].webContents.send("postrove:changed");
    BrowserWindow.getAllWindows()[0].webContents.send("updates:changed");
  }, report);
  for (const language of ["zh-CN", "en"] as const) {
    await switchLanguage(page, language);
    const english = language === "en";
    await page
      .locator(".topic-content")
      .filter({ hasText: "UI feedback topic" })
      .click();
    await page.locator(".thread-toolbar .more-menu > button").click();
    await button(page, english ? "Delete topic" : "删除话题").click();
    const deletion = page.getByRole("dialog", {
      name: english ? "Stop and delete" : "停止并删除",
      exact: true,
    });
    await button(deletion, english ? "Stop and delete" : "停止并删除").click();
    await expect(deletion.getByRole("alert")).toBeVisible();
    await expect(
      button(deletion, english ? "Stop and delete" : "停止并删除"),
    ).toBeEnabled();
    await screenshot(page, `delete-error-${language}.png`);
    await page.keyboard.press("Escape");
    await expect(page.locator(".workspace-error")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await button(page, english ? "Settings" : "设置").click();
    await button(page, english ? "About" : "关于").click();
    await button(page, english ? "Install and restart" : "安装并重启").click();
    const update = page.getByRole("dialog").last();
    await button(
      update,
      english ? "Install when tasks finish" : "任务完成后安装",
    ).click();
    await expect(update.getByRole("alert")).toBeVisible();
    await screenshot(page, `update-error-${language}.png`);
    await page.keyboard.press("Escape");
    await expect(
      page.locator(".application-updates").getByRole("alert"),
    ).toHaveCount(0);
  }
});
