import {
  ReadingFailure,
  readingDiagnostic,
} from "../../shared/reading-diagnostics";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { loopbackPort } from "./loopback-port";
import type { Cookie } from "playwright-core";
import { createWorkerEnvironment } from "./worker-environment";
import { accountSites } from "./platform-account";
import { writePrivateJson } from "../storage/json-store";
import { join } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import type { XhsSession } from "../../shared/platform-contracts";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export class XhsAuth {
  private process?: ChildProcess;
  private connection?: XhsSession;
  private starting?: Promise<XhsSession>;
  private cookieHash?: string;
  private cookieWriteFailed = false;
  constructor(
    private dataDir: string,
    private runtimeRoot: string,
    private changed: () => void,
  ) {}
  private executable() {
    return join(
      this.runtimeRoot,
      process.platform === "win32" ? "xiaohongshu-mcp.exe" : "xiaohongshu-mcp",
    );
  }
  installed() {
    return existsSync(this.executable());
  }
  async connect(): Promise<XhsSession> {
    if (this.cookieWriteFailed)
      throw new ReadingFailure(
        readingDiagnostic("component_unavailable", "readiness"),
        "小红书组件不可用",
      );
    if (this.connection && this.process?.exitCode === null)
      return this.connection;
    if (this.starting) return this.starting;
    this.starting = this.start().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }
  private async start(): Promise<XhsSession> {
    if (!this.installed())
      throw new ReadingFailure(
        readingDiagnostic("component_missing", "readiness"),
        "小红书组件不可用",
      );
    await mkdir(this.dataDir, { recursive: true, mode: 0o700 });
    const port = await loopbackPort();
    const connection = {
      url: `http://127.0.0.1:${port}`,
      token: randomBytes(32).toString("hex"),
    };
    const browser =
      process.platform === "darwin"
        ? join(this.runtimeRoot, "browser/Chromium.app/Contents/MacOS/Chromium")
        : undefined;
    const child = spawn(this.executable(), ["-port", `127.0.0.1:${port}`], {
      cwd: this.dataDir,
      env: {
        ...createWorkerEnvironment(),
        AUTH_TOKEN: connection.token,
        COOKIES_PATH: join(this.dataDir, "cookies.json"),
        ...(browser && existsSync(browser) ? { ROD_BROWSER_BIN: browser } : {}),
        NO_PROXY: "localhost,127.0.0.1",
      },
      stdio: "ignore",
      windowsHide: true,
    });
    this.process = child;
    const stopped = () => {
      if (this.process !== child) return;
      this.connection = undefined;
      this.process = undefined;
      this.changed();
    };
    child.once("error", stopped);
    child.once("exit", stopped);
    for (let attempt = 0; attempt < 120; attempt++) {
      if (this.process !== child || child.exitCode !== null || child.killed)
        break;
      try {
        const response = await fetch(`${connection.url}/health`, {
          signal: AbortSignal.timeout(1000),
        });
        if (response.ok && this.process === child && !child.killed) {
          this.connection = connection;
          this.changed();
          return connection;
        }
      } catch {
        /* component may still be starting or downloading its browser */
      }
      await delay(1000);
    }
    child.kill();
    throw new ReadingFailure(
      readingDiagnostic("component_unavailable", "readiness"),
      "小红书组件启动失败或超时",
    );
  }
  async importBrowserCookies(cookies: Cookie[]) {
    const relevant = cookies.filter((c) =>
      accountSites.xiaohongshu.domain.test(c.domain),
    );
    const file = join(this.dataDir, "cookies.json");
    if (!relevant.length && !existsSync(file)) {
      this.cookieHash = undefined;
      this.cookieWriteFailed = false;
      return;
    }
    const hash = createHash("sha256")
      .update(JSON.stringify(relevant))
      .digest("hex");
    if (!this.cookieWriteFailed && this.cookieHash === hash && existsSync(file))
      return;
    try {
      await writePrivateJson(file, relevant);
      this.cookieHash = hash;
      this.cookieWriteFailed = false;
    } catch (error) {
      // Never continue a new collection with cookies from the previous login.
      this.cookieWriteFailed = true;
      this.shutdown();
      throw error;
    }
  }
  async logout() {
    this.shutdown();
    this.cookieHash = undefined;
    await rm(join(this.dataDir, "cookies.json"), { force: true });
    this.changed();
  }
  shutdown() {
    this.process?.kill();
    this.process = undefined;
    this.connection = undefined;
  }
}
