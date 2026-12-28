import { test, expect, button, field, screenshot } from "../support/desktop";

// Layout acceptance: settings headers preserve their action hierarchy; bot setup
// opens directly, secrets keep their value while masked, failures stay in the
// current step, and nested member management preserves the scheduled message.
test("settings and nested forms retain the approved layout through real controls", async ({
  desktop,
}) => {
  test.setTimeout(90_000);
  const { page } = await desktop();

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const capture = async (name: string) => {
    const dialog = page.getByRole("dialog").last();
    if (await dialog.count()) await expect(dialog).toHaveCSS("opacity", "1");
    const gaps = await dialog
      .locator(".config-field + .full-width")
      .evaluateAll((buttons) =>
        buttons.map(
          (el) =>
            el.getBoundingClientRect().top -
            el.previousElementSibling!.getBoundingClientRect().bottom,
        ),
      );
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(12);
    return screenshot(page, name + ".png");
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await button(page, "设置").click();
  await capture("inbox-cards");
  await page.locator(".telegram-settings .inbox-card").click();
  const telegram = page.getByRole("dialog", {
    name: "Telegram 接入",
    exact: true,
  });
  const token = field(telegram, "Bot Token");
  await expect(token).toBeVisible();
  await token.fill("invalid-token");
  await button(telegram, "显示 Bot Token").click();
  await expect(token).toHaveAttribute("type", "text");
  await button(telegram, "隐藏 Bot Token").click();
  await expect(token).toHaveAttribute("type", "password");
  await expect(token).toHaveValue("invalid-token");
  await button(telegram, "保存并验证").click();
  await expect(telegram.getByRole("alert")).toContainText("Token");
  await expect(page.locator(".workspace-error")).toHaveCount(0);
  await capture("telegram-validation");
  await button(telegram, "关闭").click();
  await button(page, "AI 成员").click();
  await capture("members-settings-empty");
  await expect(page.locator(".settings-member-card")).toHaveCount(4);
  await button(page, "管理成员").click();
  const members = page.locator(".member-modal");
  await capture("members-catalog");
  await members
    .getByRole("button", { name: "连接平台", exact: false })
    .first()
    .click();
  await capture("member-login");
  await button(members, "返回成员列表").click();
  await button(members, "关闭").click();
  await button(page, "后台模型").click();
  const header = page.locator(".model-settings .settings-section-head");
  const heading = await header.getByRole("heading").boundingBox();
  const action = await button(header, "新建连接").boundingBox();
  expect(action!.x).toBeGreaterThan(heading!.x + heading!.width + 24);
  expect(
    Math.abs(action!.y + action!.height / 2 - heading!.y - heading!.height / 2),
  ).toBeLessThan(3);
  expect(action!.height).toBeLessThanOrEqual(42);
  await capture("model-settings-empty");
  await button(page, "新建连接").click();
  await expect(button(page, "继续")).toBeDisabled();
  await capture("model-provider");
  const modelDialog = page.getByRole("dialog", {
    name: "模型连接配置",
    exact: true,
  });
  const builtIn = button(modelDialog, "内置供应商");
  const custom = button(modelDialog, "自定义服务");
  const next = button(modelDialog, "继续");
  await expect(builtIn).toHaveAttribute("aria-pressed", "true");
  await expect(modelDialog.getByLabel("Pi models.json")).toHaveCount(0);
  await field(modelDialog, "供应商").selectOption("openai");
  await next.click();
  await expect(
    modelDialog.getByRole("heading", { name: "OpenAI", exact: true }),
  ).toBeVisible();
  await capture("model-builtin-auth");
  await button(modelDialog, "上一步").click();
  await custom.click();
  await expect(custom).toHaveAttribute("aria-pressed", "true");
  await expect(field(modelDialog, "供应商")).toHaveCount(0);
  await expect(next).toHaveCount(1);
  await field(modelDialog, "供应商 ID").fill("draft-provider");
  await field(modelDialog, "Pi models.json").fill("{");
  await next.click();
  await expect(modelDialog.getByRole("alert")).toHaveText(
    "请填写有效的 JSON 对象",
  );
  await capture("model-custom-validation");
  await builtIn.click();
  await expect(modelDialog.getByRole("alert")).toHaveCount(0);
  await expect(field(modelDialog, "供应商")).toHaveValue("openai");
  await custom.click();
  await expect(field(modelDialog, "供应商 ID")).toHaveValue("draft-provider");
  await expect(field(modelDialog, "Pi models.json")).toHaveValue("{");
  await button(page, "关闭").click();
  await button(page, "定时发送").click();
  await button(page, "新建定时消息").click();
  const schedule = page.locator(".schedule-editor");
  await field(schedule, "消息内容").fill("保留这条尚未保存的消息");
  await button(schedule, "管理成员").click();
  await expect(members).toBeVisible();
  await capture("schedule-nested-members");
  await button(members, "关闭").click();
  await expect(field(schedule, "消息内容")).toHaveValue(
    "保留这条尚未保存的消息",
  );
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    "hidden",
  );
  await button(schedule, "关闭").click();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  await button(
    page.getByRole("navigation", { name: "主导航" }),
    "阅读",
  ).click();
  await button(page, "添加链接").click();
  const link = page.getByRole("dialog", { name: "添加链接", exact: true });
  await capture("link-intake");
  await field(link, "链接").fill("http://example.com/article");
  await button(link, "加入阅读").click();
  await expect(link.getByRole("alert")).toHaveText("请输入 HTTPS 网页链接");
  await capture("link-validation");
  await button(link, "连接 Telegram 或飞书").click();
  await expect(link).toHaveCount(0);
  await expect(page.locator(".inbox-connections")).toBeVisible();
  await button(page, "设置").click();
  await button(page, "偏好设置").click();
  await field(page, "界面语言").selectOption("en");
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Inbox connections").click();
  await page.locator(".bot-settings .inbox-card").click();
  await button(page, "Use existing app").click();
  const feishu = page.getByRole("dialog", {
    name: "Feishu setup",
    exact: true,
  });
  await expect(button(feishu, "Use existing app")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(field(feishu, "App Secret")).toBeInViewport();
  expect(await feishu.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  expect(await feishu.innerText()).not.toMatch(/[\u4e00-\u9fff]/u);
  await capture("feishu-existing-en-narrow");
  await button(feishu, "Close").click();
  await button(page, "Background models").click();
  await button(page, "New connection").click();
  const englishModel = page.getByRole("dialog", {
    name: "Model connection",
    exact: true,
  });
  await expect(button(englishModel, "Built-in providers")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(field(englishModel, "Provider ID")).toHaveValue(
    "draft-provider",
  );
  await button(englishModel, "Built-in providers").click();
  await capture("model-builtin-en-narrow");
  await button(englishModel, "Custom service").press("Enter");
  await expect(button(englishModel, "Custom service")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await englishModel.innerText()).not.toMatch(/[\u4e00-\u9fff]/u);
  expect(
    await englishModel.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await capture("model-custom-en-narrow");
  expect(errors).toEqual([]);
});
