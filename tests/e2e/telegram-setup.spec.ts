import { test, expect, button, field, screenshot } from "../support/desktop";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Failure cases: initial settings exposes all setup fields, invalid verification
// advances setup, authorized chats or bot identity disappear after restart,
// maintenance skips confirmation, narrow drawer clips, or Token enters status.
test("collapsed Telegram settings guide connection and authorization", async ({
  profile,
  desktop,
  serve,
}, info) => {
  test.setTimeout(90_000);
  let discover = false,
    delivered = false,
    rejectBot = false,
    forward = false,
    forwarded = false;
  const sent: string[] = [];
  const server = createServer(async (req, res) => {
    let result: unknown = true;
    if (req.url === "/telegram/getMe") {
      if (rejectBot) {
        res.end(JSON.stringify({ ok: false, description: "Fixture rejected" }));
        return;
      }
      result = {
        id: 123456,
        is_bot: true,
        username: "review_setup_bot",
        first_name: "Review",
      };
    }
    if (req.url === "/telegram/getUpdates") {
      await new Promise((done) => setTimeout(done, 200));
      result =
        discover && !delivered
          ? [
              {
                update_id: 1,
                message: {
                  message_id: 1,
                  text: "/start",
                  chat: { id: 12345, first_name: "Review chat" },
                },
              },
            ]
          : [];
      if (discover) delivered = true;
      if (forward && !forwarded) {
        const update = {
          update_id: 2,
          message: {
            message_id: 2,
            text: "https://example.com/telegram",
            chat: { id: 12345, first_name: "Review chat" },
          },
        };
        result = [update, update];
        forwarded = true;
      }
    }
    if (req.url === "/telegram/sendMessage") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      sent.push(JSON.parse(raw).text);
      result = { message_id: 9 };
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true, result }));
  });
  const endpoint = await serve(server);
  const launch = () => desktop({ mode: "test", endpoint, workers: "default" });
  let { app, page } = await launch();

  const capture = (name: string) => screenshot(page, name + ".png");
  await button(page, "设置").click();
  const summary = page.locator(".telegram-settings .telegram-summary");
  await expect(summary).toHaveAttribute("aria-expanded", "false");
  await expect(field(page, "Bot Token")).toHaveCount(0);
  await summary.click();
  let guide = page.getByRole("dialog", {
    name: "Telegram 接入",
    exact: true,
  });
  await capture("telegram-credentials");
  await field(guide, "Bot Token").fill("invalid");
  await button(guide, "保存并验证").click();
  await expect(guide.getByRole("alert")).toBeVisible();
  await capture("telegram-validation");
  await field(guide, "Bot Token").fill(`123456:${"A".repeat(24)}`);
  rejectBot = true;
  await button(guide, "保存并验证").click();
  await expect(guide.getByRole("alert")).toBeVisible();
  await capture("telegram-verification-error");
  rejectBot = false;
  await button(guide, "保存并验证").click();
  await expect(
    guide.getByRole("heading", { name: "授权聊天", exact: true }),
  ).toBeVisible();
  await capture("telegram-awaiting-chat");
  discover = true;
  await expect(guide.getByText("Review chat", { exact: true })).toBeVisible();
  await capture("telegram-pending-chat");
  await button(guide, "授权 Review chat").click();
  await expect(guide.locator(".chat-option.authorized")).toBeVisible();
  await capture("telegram-authorized-chat");
  await guide.locator(".chat-option.authorized button").click();
  const revoke = page.getByRole("dialog", {
    name: "撤销聊天授权",
    exact: true,
  });
  await expect(revoke).toContainText("Review chat");
  await capture("telegram-revoke-confirmation");
  await button(revoke, "保留配置").click();
  await button(guide, "继续").click();
  await expect(
    guide.getByRole("heading", { name: "接入已配置", exact: true }),
  ).toBeVisible();
  await screenshot(page, "telegram-configured-drawer.png");
  await button(guide, "完成").click();
  await expect(summary).toContainText("@review_setup_bot");
  forward = true;
  const tasks = async () =>
    JSON.parse(await readFile(join(profile, "forwarding.json"), "utf8")).tasks;
  await expect.poll(async () => (await tasks()).length).toBe(1);
  await expect.poll(() => sent.length).toBe(1);
  expect((await tasks())[0].target.entry).toBe("telegram");
  const telegramReceipts = JSON.parse(
    await readFile(join(profile, "telegram.json"), "utf8"),
  );
  expect(
    telegramReceipts.inbound.filter((r: any) => r.inboundKey === "12345:2"),
  ).toHaveLength(1);
  await info.attach("shared-inbox-telegram", {
    body: JSON.stringify(telegramReceipts),
    contentType: "application/json",
  });
  const status = await page.evaluate(() => window.postrove.telegramStatus());
  expect(JSON.stringify(status)).not.toContain("A".repeat(24));
  rejectBot = true;
  const rejectedReplacement = await page.evaluate(() =>
    window.postrove.saveTelegramBotToken(`654321:${"B".repeat(24)}`),
  );
  expect(rejectedReplacement.ok).toBe(false);
  const retained = await page.evaluate(() => window.postrove.telegramStatus());
  expect(retained.ok && retained.value.botUsername).toBe("review_setup_bot");
  expect(
    JSON.parse(await readFile(join(profile, "telegram-bot-token.json"), "utf8"))
      .botToken,
  ).toBe(`123456:${"A".repeat(24)}`);
  rejectBot = false;
  await app.close();
  ({ app, page } = await launch());
  await button(page, "设置").click();
  await expect(
    page.locator(".telegram-settings .telegram-summary"),
  ).toContainText("@review_setup_bot");
  await expect(
    page.locator(".telegram-settings .telegram-summary"),
  ).toHaveAttribute("aria-expanded", "false");
  await page.locator(".telegram-settings .telegram-summary").click();
  await expect(page.getByText("Review chat", { exact: true })).toBeVisible();
  await capture("telegram-management");
  await page.getByText("维护", { exact: true }).click();
  await button(page, "清除 Token").click();
  await capture("telegram-clear-confirmation");
  await button(page.getByRole("dialog"), "保留配置").click();
  await expect(
    page.locator(".telegram-settings .telegram-summary"),
  ).toContainText("@review_setup_bot");
  await button(page, "查看接入步骤").click();
  await page.setViewportSize({ width: 390, height: 844 });
  guide = page.getByRole("dialog", { name: "Telegram 接入", exact: true });
  await expect(guide).toBeVisible();
  expect(
    await guide.evaluate((e) => e.getBoundingClientRect().right),
  ).toBeLessThanOrEqual(390);
  await screenshot(page, "telegram-guide-narrow.png");
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.locator(".telegram-settings .telegram-summary").click();
  await expect(field(page, "Bot Token")).toBeVisible();
  await button(page, "管理连接").click();
  await page.getByText("维护", { exact: true }).click();
  await button(page, "清除 Token").click();
  await button(page.getByRole("dialog"), "确认").click();
  await expect(
    page.locator(".telegram-settings .telegram-summary"),
  ).toContainText("未连接");
  const cleared = await page.evaluate(() => window.postrove.telegramStatus());
  expect(cleared.ok && cleared.value.configured).toBe(false);
  expect(cleared.ok && cleared.value.authorizedChatIds).toEqual(["12345"]);
  await info.attach("saved-telegram-state", {
    body: await readFile(join(profile, "telegram.json")),
    contentType: "application/json",
  });
});
