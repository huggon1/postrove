import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { loopbackPort } from "./loopback-port";
import {
  nativeChromeAllowed,
  nativeChromeProfile,
} from "../runtime/platform-profile";
import { writePrivateJson } from "../storage/json-store";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Cookie,
  type Page,
} from "playwright-core";

type ChromeClientHints = {
  brands?: { brand: string; version: string }[];
  fullVersionList?: { brand: string; version: string }[];
  platform: string;
  platformVersion: string;
  architecture: string;
  model: string;
  mobile: boolean;
  bitness?: string;
  wow64?: boolean;
};
type ChromeIdentity = {
  userAgent: string;
  platform: string;
  metadata?: ChromeClientHints;
};

export function chromeExecutable() {
  const candidates =
    process.platform === "darwin"
      ? [
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          join(
            homedir(),
            "Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          ),
        ]
      : process.platform === "win32"
        ? [
            process.env.PROGRAMFILES,
            process.env["PROGRAMFILES(X86)"],
            process.env.LOCALAPPDATA,
          ]
            .filter((path): path is string => !!path)
            .map((path) => join(path, "Google/Chrome/Application/chrome.exe"))
        : [
            "/usr/bin/google-chrome",
            "/usr/bin/google-chrome-stable",
            "/opt/google/chrome/chrome",
          ];
  return candidates.find(existsSync);
}

// Reattachment verifies profile path and launch mode. Mode changes restart
// that verified profile and retain its website session.
export class ChromeProfiles {
  private children = new Map<string, ChildProcess>();
  private identities = new WeakMap<Browser, ChromeIdentity>();

  private async finish(marker: string, browser: Browser, cookies?: Cookie[]) {
    try {
      if (cookies?.length) await browser.contexts()[0].addCookies(cookies);
      if (!existsSync(marker)) await writePrivateJson(marker, { version: 1 });
      return browser;
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  }

  private async attach(
    directory: string,
  ): Promise<{ browser: Browser; headless: boolean } | undefined> {
    let browser: Browser | undefined;
    try {
      let port: string, path: string;
      try {
        ({ port, path } = JSON.parse(
          await readFile(join(directory, "postrove-cdp-endpoint.json"), "utf8"),
        ));
      } catch {
        [port, path] = (
          await readFile(join(directory, "DevToolsActivePort"), "utf8")
        )
          .trim()
          .split(/\r?\n/);
      }
      if (
        !/^\d+$/.test(port) ||
        Number(port) < 1 ||
        Number(port) > 65535 ||
        !/^\/devtools\/browser\/[a-f0-9-]+$/i.test(path)
      )
        return;
      browser = await chromium.connectOverCDP(`ws://127.0.0.1:${port}${path}`, {
        timeout: 1000,
        noDefaults: true,
      });
      const probe = await browser.contexts()[0].newPage();
      probe.setDefaultTimeout(3000);
      let headless: boolean;
      try {
        await probe.goto("chrome://version");
        const actual = await probe.locator("#profile_path").innerText();
        if (
          (await realpath(actual)) !==
          (await realpath(join(directory, "Default")))
        ) {
          await browser.close();
          return;
        }
        const command = await probe.locator("#command_line").innerText();
        headless = /--headless(?:=\S+)?(?:\s|$)/.test(command);
        const identity = await probe.evaluate(async () => {
          const hints = (
            navigator as Navigator & {
              userAgentData?: {
                getHighEntropyValues(
                  keys: string[],
                ): Promise<ChromeClientHints>;
              };
            }
          ).userAgentData;
          return {
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            metadata: await hints?.getHighEntropyValues([
              "architecture",
              "bitness",
              "model",
              "platformVersion",
              "fullVersionList",
              "wow64",
            ]),
          };
        });
        this.identities.set(browser, identity);
      } finally {
        await probe.close().catch(() => {});
      }
      return { browser, headless };
    } catch {
      await browser?.close().catch(() => {});
      return;
    }
  }

  private chromeIdentity(context: BrowserContext) {
    const browser = context.browser();
    const identity = browser && this.identities.get(browser);
    if (!identity) throw new Error("Platform browser identity unavailable");
    return {
      ...identity,
      userAgent: identity.userAgent.replaceAll("HeadlessChrome/", "Chrome/"),
    };
  }

  userAgent(context: BrowserContext) {
    return this.chromeIdentity(context).userAgent;
  }

  async useChromeIdentity(page: Page) {
    const identity = this.chromeIdentity(page.context());
    // Keep Chrome's actual platform, version and Client Hints together. The
    // task page owns this CDP session and releases it when the page closes.
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setUserAgentOverride", {
      userAgent: identity.userAgent,
      platform: identity.platform,
      ...(identity.metadata
        ? {
            userAgentMetadata: identity.metadata,
          }
        : {}),
    });
  }

  async connect(directory: string, headless = true): Promise<Browser> {
    directory = resolve(directory);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    // Keep the storage backend of existing native profiles. Fresh macOS profiles
    // and the old Playwright launcher share Chrome's local credential backend.
    const native = join(directory, "native-chrome-profile.json");
    const local =
      process.platform === "darwin" && !nativeChromeProfile(directory);
    if (process.platform === "darwin" && !local && !nativeChromeAllowed())
      throw new Error("Native browser session was not selected");
    const marker = local
      ? join(directory, "local-chrome-profile.json")
      : native;
    const existing = await this.attach(directory);
    let cookies: Cookie[] | undefined;
    if (existing) {
      if (existing.headless === headless)
        return this.finish(marker, existing.browser);
      cookies = await existing.browser.contexts()[0].cookies();
      await this.close(directory, existing.browser);
    }
    const executable = chromeExecutable();
    if (!executable) throw new Error("Google Chrome is unavailable");
    // Complete an interrupted migration without exporting another cookie copy.
    const backup = join(directory, "previous-browser-session.json");
    if (!cookies && !existsSync(marker) && existsSync(backup))
      cookies = JSON.parse(await readFile(backup, "utf8"));
    // A crash between recording the endpoint and attaching must retain local mode.
    if (local && !existsSync(marker))
      await writePrivateJson(marker, { version: 1 });
    const port = await loopbackPort();
    const child = spawn(
      executable,
      [
        `--user-data-dir=${directory}`,
        "--remote-debugging-address=127.0.0.1",
        `--remote-debugging-port=${port}`,
        "--no-first-run",
        "--no-default-browser-check",
        ...(local ? ["--use-mock-keychain"] : []),
        ...(headless ? ["--headless=new"] : []),
        ...(process.platform === "win32"
          ? ["about:blank"]
          : ["--no-startup-window"]),
      ],
      { stdio: ["ignore", "ignore", "pipe"], windowsHide: headless },
    );
    let output = "";
    let endpointSaved: Promise<void> | undefined;
    child.stderr?.on("data", (chunk) => {
      if (endpointSaved) return;
      output = (output + chunk.toString()).slice(-4096);
      const endpoint = output.match(
        /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)(\/devtools\/browser\/[a-f0-9-]+)\s/i,
      );
      if (!endpoint || Number(endpoint[1]) !== port) return;
      output = "";
      endpointSaved = writePrivateJson(
        join(directory, "postrove-cdp-endpoint.json"),
        { port: endpoint[1], path: endpoint[2] },
      );
      void endpointSaved.catch(() => {});
    });
    this.children.set(directory, child);
    let failed = false;
    child.once("error", () => {
      failed = true;
    });
    child.once("exit", () => {
      if (this.children.get(directory) === child)
        this.children.delete(directory);
    });
    try {
      const deadline = Date.now() + 20_000;
      while (
        !failed &&
        child.exitCode === null &&
        child.signalCode === null &&
        Date.now() < deadline
      ) {
        if (endpointSaved) {
          await endpointSaved;
          const attached = await this.attach(directory);
          if (attached) {
            if (attached.headless !== headless) {
              await attached.browser.close();
              throw new Error("Platform browser opened in an unexpected mode");
            }
            return await this.finish(marker, attached.browser, cookies);
          }
        }
        await delay(100);
      }
      throw new Error(
        "Platform browser could not start; close its window and try again",
      );
    } catch (error) {
      await this.stop(child);
      throw error;
    }
  }

  async close(directory: string, browser: Browser) {
    const disconnected = new Promise<void>((resolve) => {
      if (!browser.isConnected()) resolve();
      else browser.once("disconnected", () => resolve());
    });
    // CDP Browser.close stops this verified profile, including a process
    // retained from a previous application instance.
    const session = await browser.newBrowserCDPSession();
    await Promise.race([
      session.send("Browser.close").catch(() => {}),
      delay(5000, undefined, { ref: false }),
    ]);
    await Promise.race([disconnected, delay(5000, undefined, { ref: false })]);
    const child = this.children.get(resolve(directory));
    if (child) await this.stop(child, true);
    if (browser.isConnected())
      throw new Error("Platform browser is still closing; try again shortly");
  }

  private async stop(child: ChildProcess, graceful = false) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid)
      return;
    const exited = new Promise<void>((resolve) =>
      child.once("exit", () => resolve()),
    );
    // Browser.close disconnects CDP before Chrome finishes writing its profile.
    // Windows SIGTERM terminates immediately, so allow that write to finish.
    if (graceful)
      await Promise.race([exited, delay(5000, undefined, { ref: false })]);
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([exited, delay(5000, undefined, { ref: false })]);
  }

  async shutdown() {
    await Promise.all(
      [...this.children.values()].map((child) => this.stop(child)),
    );
    this.children.clear();
  }

  async clearPreviousSession(directory: string) {
    await rm(join(directory, "previous-browser-session.json"), { force: true });
  }
}
