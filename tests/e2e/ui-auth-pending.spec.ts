import { test, expect, button } from "../support/desktop";
import { join } from "node:path";
import { seedModelSettings } from "../support/model-settings";

test("native authentication keeps its answer while submission is pending or fails", async ({
  profile,
  desktop,
}) => {
  const [connection] = await seedModelSettings(join(profile, "pi"));
  const { app, page } = await desktop();

  await button(page, "设置").click();
  await button(page, "后台模型").click();
  await button(
    page.getByRole("article", { name: connection.name, exact: true }),
    "连接操作",
  ).click();
  await page.getByRole("menuitem", { name: "编辑配置", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑配置", exact: true });
  await button(editor, "上一步").click();
  const reply = await page.evaluate(() => window.postrove.modelView());
  if (!reply.ok) throw new Error(reply.message);
  const method = reply.value.providers
    .find((item) => item.id === connection.providerId)!
    .authMethods.find((item) => item.type === "api_key")!;
  await button(editor, method.name).click();
  const answer = editor.locator(".model-auth-prompt input");
  await answer.fill("fictional-retained-answer");
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("model:respond");
    ipcMain.handle(
      "model:respond",
      () =>
        new Promise((resolve) => {
          (globalThis as any).finishAuthSubmission = resolve;
        }),
    );
  });
  await button(editor, "继续认证").click();
  await expect(answer).toBeDisabled();
  await expect(answer).toHaveValue("fictional-retained-answer");
  await expect(button(editor, "关闭")).toBeDisabled();
  await expect(editor.locator(".model-auth-prompt .spin")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await app.evaluate(() =>
    (globalThis as any).finishAuthSubmission({
      ok: false,
      message: "操作未完成，请重试",
    }),
  );
  await expect(answer).toBeEnabled();
  await expect(answer).toHaveValue("fictional-retained-answer");
  await expect(editor.getByRole("alert")).toBeVisible();
  await page.evaluate(() => window.postrove.cancelModelLogin());
});
