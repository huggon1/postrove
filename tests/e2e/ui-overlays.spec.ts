import {
  test,
  expect,
  button,
  field,
  saveJson,
  screenshot,
} from "../support/desktop";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { seedModelSettings } from "../support/model-settings";

for (const language of ["zh-CN", "en"] as const) {
  test(`session drafts, popover dismissal, and form submission in ${language}`, async ({
    profile,
    desktop,
  }, info) => {
    test.setTimeout(180_000);
    await saveJson(profile, "preferences.json", { language });
    await saveJson(profile, "advisors.json", {
      version: 1,
      enabled: [
        "x-grok-zh",
        "x-grok-en",
        "xiaohongshu-diandian-zh",
        "youtube-gemini-zh",
        "youtube-gemini-en",
        "reddit-ai-en",
      ],
    });
    const [connection] = await seedModelSettings(join(profile, "pi"));
    const { page } = await desktop();
    const english = language === "en";
    const copy = (zh: string, en: string) => (english ? en : zh);

    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1100, height: 760 });
    const action = (zh: string, en: string) => button(page, copy(zh, en));
    const message = page.getByRole("textbox", {
      name: copy("话题内容", "Topic message"),
      exact: true,
    });
    await message.fill("Retained topic draft");
    await action("阅读", "Reading").click();
    await action("话题", "Topics").click();
    await expect(message).toHaveValue("Retained topic draft");
    const recipientTrigger = action("选择接收成员", "Choose recipients");
    await recipientTrigger.click();
    const menu = page.locator(".recipient-menu");
    await expect(menu.getByRole("checkbox").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(recipientTrigger).toBeFocused();
    await recipientTrigger.click();
    await message.click();
    await expect(menu).toHaveCount(0);
    await recipientTrigger.click();
    await action("发送", "Send").focus();
    await expect(menu).toHaveCount(0);
    await recipientTrigger.click();
    for (const checkbox of await menu.getByRole("checkbox").all())
      await checkbox.uncheck();
    await page.keyboard.press("Escape");
    await expect(
      recipientTrigger.getByText(copy("选择接收成员", "Choose recipients"), {
        exact: true,
      }),
    ).toBeVisible();
    await recipientTrigger.click();
    await menu.getByRole("checkbox").first().check();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 640, height: 480 });
    await recipientTrigger.click();
    const bounds = await menu.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: innerWidth,
        height: innerHeight,
      };
    });
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(bounds.height);
    expect(bounds.right).toBeLessThanOrEqual(bounds.width);
    await screenshot(page, "recipient-menu-bounds.png");
    // Supply enough surrounding content to move the anchor fully out of view.
    await page.evaluate(() => {
      document.body.style.minHeight = "2000px";
      window.scrollTo(0, 1000);
    });
    expect(
      await recipientTrigger.evaluate(
        (el) => el.getBoundingClientRect().bottom,
      ),
    ).toBeLessThanOrEqual(0);
    await expect(menu).toHaveCount(0);
    await page.evaluate(() => {
      document.body.style.minHeight = "";
      window.scrollTo(0, 0);
    });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1100, height: 760 });

    await action("定时发送", "Scheduled sends").click();
    await action("新建定时消息", "New scheduled message").click();
    let schedule = page.locator(".schedule-editor");
    await expect(field(schedule, copy("名称", "Name"))).toBeFocused();
    await field(schedule, copy("消息内容", "Message")).fill(
      "Retained schedule draft",
    );
    const textBounds = (await field(
      schedule,
      copy("消息内容", "Message"),
    ).boundingBox())!;
    await page.mouse.move(textBounds.x + 20, textBounds.y + 20);
    await page.mouse.down();
    await page.mouse.move(5, 100, { steps: 5 });
    await page.mouse.up();
    await expect(schedule).toBeVisible();
    await page.mouse.move(5, 100);
    await page.mouse.down();
    await page.mouse.move(textBounds.x + 20, textBounds.y + 20, { steps: 5 });
    await page.mouse.up();
    await expect(schedule).toBeVisible();
    await page.keyboard.press("Escape");
    await action("新建定时消息", "New scheduled message").click();
    await expect(field(schedule, copy("消息内容", "Message"))).toHaveValue(
      "Retained schedule draft",
    );
    await button(schedule, copy("取消", "Cancel")).click();
    await action("新建定时消息", "New scheduled message").click();
    await expect(field(schedule, copy("消息内容", "Message"))).toHaveValue("");
    await page.mouse.click(5, 100);
    await expect(schedule).toHaveCount(0);

    await action("设置", "Settings").click();
    // A dismissed credential draft must survive navigating to another settings section.
    for (const setup of [
      {
        card: ".telegram-settings",
        title: copy("Telegram 接入", "Telegram setup"),
        values: [["Bot Token", "fictional-memory-only-token"]],
      },
      {
        card: ".bot-settings",
        title: copy("飞书接入", "Feishu setup"),
        existing: true,
        values: [
          ["App ID", "fictional-app-id"],
          ["App Secret", "fictional-memory-only-secret"],
        ],
      },
    ]) {
      const card = page.locator(`${setup.card} .inbox-card`);
      const dialog = page.getByRole("dialog", {
        name: setup.title,
        exact: true,
      });
      await card.click();
      if (setup.existing)
        await action("使用已有应用", "Use existing app").click();
      for (const [label, value] of setup.values)
        await field(dialog, label).fill(value);
      await page.keyboard.press("Escape");
      await action("偏好设置", "Preferences").click();
      await action("收件连接", "Inbox connections").click();
      await card.click();
      for (const [label, value] of setup.values)
        await expect(field(dialog, label)).toHaveValue(value);
      await page.keyboard.press("Escape");
    }

    await action("后台模型", "Background models").click();
    const edit = async () => {
      await button(
        page.locator(".model-connection-card").first(),
        copy("连接操作", "Connection actions"),
      ).click();
      await page
        .getByRole("menuitem", {
          name: copy("编辑配置", "Edit configuration"),
          exact: true,
        })
        .click();
      return page.getByRole("dialog", {
        name: copy("编辑配置", "Edit configuration"),
        exact: true,
      });
    };
    let editor = await edit();
    const name = () => field(editor, copy("连接名称", "Connection name"));
    await expect(name()).toBeFocused();
    await name().fill("Retained connection draft");
    await page.keyboard.press("Escape");
    editor = await edit();
    await expect(name()).toHaveValue("Retained connection draft");
    await editor
      .getByText(copy("更多任务参数", "More options"), { exact: true })
      .click();
    const temperature = field(editor, "Temperature");
    await temperature.fill("3");
    await button(editor, copy("保存连接", "Save connection")).click();
    await expect(temperature).toHaveAttribute("aria-invalid", "true");
    await expect(temperature).toBeFocused();
    await expect(editor.getByRole("alert")).toHaveText(
      copy("请输入 0 到 2 之间的数值", "Enter a number from 0 to 2"),
    );
    await screenshot(page, "temperature-error.png");
    await temperature.fill("0.5");
    const maxTokens = field(
      editor,
      copy("最大输出 token", "Output token limit"),
    );
    await maxTokens.fill("0");
    await name().press("Enter");
    await expect(maxTokens).toHaveAttribute("aria-invalid", "true");
    await expect(maxTokens).toBeFocused();
    await expect(editor.getByRole("alert")).toHaveText(
      copy(
        "请输入 1 到 2000000 之间的整数",
        "Enter a whole number from 1 to 2000000",
      ),
    );
    await screenshot(page, "token-count-error.png");
    await maxTokens.fill("1024");
    await editor
      .getByText(copy("高级 API 参数", "Advanced API options"), {
        exact: true,
      })
      .click();
    const apiJson = field(editor, "Pi API options JSON");
    await apiJson.fill("{");
    await name().press("Enter");
    await expect(apiJson).toBeFocused();
    await expect(apiJson).toHaveAttribute("aria-invalid", "true");
    await expect(editor.getByRole("alert")).toHaveText(
      copy("请填写有效的 JSON 对象", "Enter a valid JSON object"),
    );
    await apiJson.fill("{}");
    await screenshot(page, "model-fields.png");
    await name().press("Enter");
    await expect(editor).toHaveCount(0);
    const saved = JSON.parse(
      await readFile(join(profile, "pi/connections.json"), "utf8"),
    );
    expect(
      saved.connections.find((value: any) => value.id === connection.id),
    ).toMatchObject({
      name: "Retained connection draft",
      options: { temperature: 0.5, maxTokens: 1024 },
    });
    // An unsaved candidate draft keeps its fields when another connection is
    // inspected. Reopening it returns to setup instead of saving over that connection.
    await action("新建连接", "New connection").click();
    const newEditor = page.getByRole("dialog", {
      name: copy("模型连接配置", "Model connection"),
      exact: true,
    });
    await button(newEditor, copy("自定义服务", "Custom service")).click();
    await field(newEditor, copy("供应商 ID", "Provider ID")).fill(
      connection.providerId,
    );
    await field(newEditor, "Pi models.json").fill(
      await readFile(
        join(profile, "pi/connections", connection.id, "models.json"),
        "utf8",
      ),
    );
    await button(newEditor, copy("继续", "Continue")).click();
    const state = await page.evaluate(() => window.postrove.modelView());
    if (!state.ok) throw new Error(state.message);
    const method = state.value.providers.find(
      (provider) => provider.id === connection.providerId,
    )!.authMethods[0];
    await button(newEditor, method.name).click();
    await newEditor
      .locator('input[type="password"]')
      .fill("fictional-candidate-key");
    await button(
      newEditor,
      copy("继续认证", "Continue authentication"),
    ).click();
    await button(newEditor, copy("继续", "Continue")).click();
    await field(newEditor, copy("连接名称", "Connection name")).fill(
      "Unsaved candidate A",
    );
    await page.keyboard.press("Escape");
    editor = await edit();
    await expect(name()).toHaveValue("Retained connection draft");
    await page.keyboard.press("Escape");
    await action("新建连接", "New connection").click();
    await expect(
      field(newEditor, copy("供应商 ID", "Provider ID")),
    ).toHaveValue(connection.providerId);
    await expect(
      button(newEditor, copy("保存并使用", "Save and use")),
    ).toHaveCount(0);
    await button(newEditor, copy("取消", "Cancel")).click();
    const retained = JSON.parse(
      await readFile(join(profile, "pi/connections.json"), "utf8"),
    );
    expect(retained.connections).toHaveLength(2);
    expect(
      retained.connections.find((value: any) => value.id === connection.id)
        .name,
    ).toBe("Retained connection draft");
    await info.attach("copy-admission", {
      body: JSON.stringify({
        messages: [
          "请输入 0 到 2 之间的数值",
          "请输入 1 到 2000000 之间的整数",
        ],
        source: "Required operation",
        trigger:
          "An attempted model save contains an out-of-range temperature or a non-integer/out-of-range token count",
        placement: "Associated model field",
        language,
        menuBounds: bounds,
      }),
      contentType: "application/json",
    });
    expect(errors).toEqual([]);
  });
}

test("a pending schedule save keeps its draft locked until the response", async ({
  profile,
  desktop,
}) => {
  await saveJson(profile, "advisors.json", {
    version: 1,
    enabled: ["reddit-ai-en"],
  });
  const { app, page } = await desktop();

  await button(page, "定时发送").click();
  await button(page, "新建定时消息").click();
  const editor = page.locator(".schedule-editor");
  const message = field(editor, "消息内容");
  await message.fill("Fictional retained commit draft");
  await app.evaluate(({ ipcMain }) => {
    (ipcMain as any)._invokeHandlers.set(
      "search:save-follow",
      async () =>
        new Promise((resolve) => {
          (globalThis as any).releaseOverlaySave = resolve;
        }),
    );
  });
  await button(editor, "保存定时消息").click();
  await expect(message).toBeDisabled();
  await expect(field(editor, "重复")).toBeDisabled();
  await expect(button(editor, "关闭")).toBeDisabled();
  await expect(editor.locator(".schedule-editor-actions .spin")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await app.evaluate(() =>
    (globalThis as any).releaseOverlaySave({
      ok: false,
      message: "操作未完成，请重试",
    }),
  );
  await expect(message).toBeEnabled();
  await expect(message).toHaveValue("Fictional retained commit draft");
  await expect(editor.getByRole("alert")).toBeVisible();
});
