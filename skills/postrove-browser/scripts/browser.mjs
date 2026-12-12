import { readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { sessionDirectory } from "./session.mjs";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

class BrowserError extends Error {}

const openVisible =
  "In Postrove, open Members, manage the platform, and choose Open or Open sign-in window.";

function profileDirectory() {
  const appData =
    process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : process.platform === "win32"
        ? process.env.APPDATA
        : undefined;
  if (!appData || !isAbsolute(appData)) {
    throw new BrowserError(
      "The installed Postrove profile is supported on macOS and Windows.",
    );
  }
  return sessionDirectory(
    join(appData, "Postrove", "profiles", "default", "platform-browser"),
  );
}

async function browserEndpoint(directory) {
  let endpoint;
  try {
    endpoint = JSON.parse(
      await readFile(join(directory, "postrove-cdp-endpoint.json"), "utf8"),
    );
  } catch {
    throw new BrowserError(`Postrove Chrome is unavailable. ${openVisible}`);
  }
  const { port, path } = endpoint ?? {};
  if (
    (typeof port !== "string" && typeof port !== "number") ||
    !/^\d{1,5}$/.test(String(port)) ||
    Number(port) < 1 ||
    Number(port) > 65535 ||
    typeof path !== "string" ||
    !/^\/devtools\/browser\/[a-f0-9-]+$/i.test(path)
  ) {
    throw new BrowserError(
      `Postrove's browser connection record is invalid. ${openVisible}`,
    );
  }
  return `ws://127.0.0.1:${Number(port)}${path}`;
}

async function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  const pending = new Map();
  let lastId = 0;

  socket.addEventListener("message", ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    clearTimeout(request.timer);
    if (error) request.reject(new Error("Chrome rejected the browser command"));
    else request.resolve(result);
  });
  socket.addEventListener("close", () => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(new Error("Chrome closed the connection"));
    }
    pending.clear();
  });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(reject, 3_000);
      socket.addEventListener(
        "open",
        () => {
          clearTimeout(timeout);
          resolve();
        },
        { once: true },
      );
      socket.addEventListener(
        "error",
        () => {
          clearTimeout(timeout);
          reject();
        },
        { once: true },
      );
    });
  } catch {
    socket.close();
    throw new BrowserError(`Postrove Chrome is unavailable. ${openVisible}`);
  }

  return {
    close: () => socket.close(),
    send(method, params = {}, sessionId, timeoutMs = 5_000) {
      if (socket.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error("Chrome closed the connection"));
      }
      return new Promise((resolve, reject) => {
        const id = ++lastId;
        const payload = JSON.stringify({ id, method, params, sessionId });
        socket.send(payload);
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error("Chrome command timed out"));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
      });
    },
  };
}

async function attachTab(browser, targetId) {
  const { sessionId } = await browser.send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  return sessionId;
}

async function evaluate(browser, sessionId, expression) {
  const { result, exceptionDetails } = await browser.send(
    "Runtime.evaluate",
    { expression, returnByValue: true },
    sessionId,
  );
  if (exceptionDetails) throw new Error("Chrome could not inspect the page");
  return result.value;
}

async function verifyProfile(browser, directory) {
  const { userAgent } = await browser.send("Browser.getVersion");
  if (userAgent.includes("HeadlessChrome")) {
    throw new BrowserError(`Postrove Chrome is headless. ${openVisible}`);
  }
  const { targetId } = await browser.send("Target.createTarget", {
    url: "about:blank",
    background: true,
  });
  try {
    const sessionId = await attachTab(browser, targetId);
    await browser.send(
      "Page.navigate",
      { url: "chrome://version/" },
      sessionId,
    );
    let profile;
    for (let attempt = 0; attempt < 20 && !profile; attempt++) {
      profile = await evaluate(
        browser,
        sessionId,
        `(() => {
        if (location.href !== "chrome://version/") return;
        const path = document.querySelector("#profile_path")?.innerText;
        const command = document.querySelector("#command_line")?.innerText;
        if (path && command) return { path, command };
      })()`,
      ).catch(() => undefined);
      if (!profile) await delay(100);
    }
    const expected = await realpath(join(directory, "Default")).catch(
      () => undefined,
    );
    const observed =
      profile?.path && (await realpath(profile.path).catch(() => undefined));
    if (!expected || observed !== expected) {
      throw new BrowserError(
        "Chrome did not report the installed Postrove profile.",
      );
    }
    if (/(?:^|\s)--headless(?:=\S+)?(?:\s|$)/.test(profile.command)) {
      throw new BrowserError(`Postrove Chrome is headless. ${openVisible}`);
    }
  } finally {
    await browser.send("Target.closeTarget", { targetId }).catch(() => {});
  }
}

function httpsUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new BrowserError("Provide an absolute HTTPS URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new BrowserError(
      "Provide an HTTPS URL without embedded credentials.",
    );
  }
  return url.href;
}

async function openTab(browser, url) {
  const { targetId } = await browser.send("Target.createTarget", {
    url: "about:blank",
  });
  try {
    const sessionId = await attachTab(browser, targetId);
    const { errorText, isDownload } = await browser.send(
      "Page.navigate",
      { url },
      sessionId,
      30_000,
    );
    if (errorText || isDownload)
      throw new BrowserError("Chrome could not open the URL as a web page.");
    await browser.send("Page.bringToFront", {}, sessionId);
    return { tabId: targetId, visible: true };
  } catch (error) {
    await browser.send("Target.closeTarget", { targetId }).catch(() => {});
    throw error;
  }
}

async function readTab(browser, targetId) {
  const { targetInfo } = await browser.send("Target.getTargetInfo", {
    targetId,
  });
  if (targetInfo.type !== "page")
    throw new BrowserError("The tab is not a web page.");
  const sessionId = await attachTab(browser, targetId);
  const snapshot = await evaluate(
    browser,
    sessionId,
    `(() => {
    if (location.protocol !== "https:") return null;
    const links = [];
    const seen = new Set();
    for (const anchor of document.links) {
      if (links.length === 60) break;
      if (!anchor.href.startsWith("https:") || !anchor.getClientRects().length) continue;
      const url = new URL(anchor.href);
      if (url.username || url.password || seen.has(url.href)) continue;
      seen.add(url.href);
      links.push({ text: anchor.innerText.trim().slice(0, 200), url: url.href });
    }
    return {
      url: location.href,
      title: document.title,
      readyState: document.readyState,
      text: document.body?.innerText.slice(0, 12000) ?? "",
      links,
    };
  })()`,
  );
  if (!snapshot) throw new BrowserError("The tab has no readable HTTPS page.");
  return snapshot;
}

async function main([action, arg, ...extra]) {
  if (
    extra.length ||
    (action === "status"
      ? arg !== undefined
      : !arg || !["open", "read"].includes(action))
  ) {
    throw new BrowserError(
      "Usage: node browser.mjs status | open <https-url> | read <tab-id>",
    );
  }
  const url = action === "open" ? httpsUrl(arg) : undefined;
  if (action === "read" && !/^[a-f0-9]{32}$/i.test(arg)) {
    throw new BrowserError("Provide the tabId returned by open.");
  }
  const directory = await profileDirectory();
  const browser = await connect(await browserEndpoint(directory));
  try {
    await verifyProfile(browser, directory);
    if (action === "open") return await openTab(browser, url);
    if (action === "read") return await readTab(browser, arg);
    return { profile: "Postrove default", visible: true };
  } finally {
    browser.close();
  }
}

try {
  console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(
    error instanceof BrowserError
      ? error.message
      : `Postrove Chrome could not complete the command. ${openVisible}`,
  );
  process.exitCode = 1;
}
