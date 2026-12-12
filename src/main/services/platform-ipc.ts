import { platformConnections } from "../../shared/advisor-contracts";
import {
  platformConnectionChannels,
  readingSiteChannels,
  xChannels,
  xhsChannels,
} from "../../shared/ipc-contracts";
import { handle } from "../ipc";
import type { PlatformBrowser } from "./platform-browser";

/** Current site IDs and the original X/XHS calls share the same validated operations. */
export function registerPlatformIpc(
  browser: PlatformBrowser,
  expected: string,
  xhsInstalled: () => boolean,
) {
  const invalid = { ok: false, message: "无效的请求" };
  for (const group of [
    platformConnectionChannels,
    readingSiteChannels,
    xChannels,
    xhsChannels,
  ]) {
    const legacy =
      group === xChannels
        ? "x"
        : group === xhsChannels
          ? "xiaohongshu"
          : undefined;
    for (const [action, channel] of Object.entries(group)) {
      handle(channel, async (event, ...args: unknown[]) => {
        if (
          event.senderFrame !== event.sender.mainFrame ||
          event.senderFrame?.url !== expected ||
          args.length !== (legacy ? 0 : 1)
        )
          return invalid;
        const site =
          legacy ??
          (group === readingSiteChannels
            ? args[0] === "bilibili"
              ? "bilibili"
              : undefined
            : platformConnections.find((item) => item.id === args[0])?.site);
        if (!site) return invalid;
        try {
          switch (action) {
            case "status":
              return { ok: true, value: await browser.status(site) };
            case "login":
              await browser.login(site);
              break;
            case "logout":
              await browser.logout(site);
              break;
            case "home":
              await browser.openHome(site);
              break;
            case "refreshAccount":
              await browser.refreshAccount(site);
              break;
            case "openAccountAction":
              if (site === "bilibili") return invalid;
              await browser.openAccountAction(site);
              break;
            default:
              return invalid;
          }
          return { ok: true, value: undefined };
        } catch {
          if (legacy === "x")
            return { ok: false, message: "X 登录状态操作未完成，请稍后重试" };
          if (legacy === "xiaohongshu")
            return {
              ok: false,
              message: xhsInstalled()
                ? "小红书连接未完成，请检查网络或稍后重试"
                : "小红书组件不可用，请重新安装应用",
            };
          return {
            ok: false,
            message:
              action === "refreshAccount"
                ? "账号名称刷新失败，请稍后重试"
                : "平台登录操作未完成，请稍后重试",
          };
        }
      });
    }
  }
}
