import { capturedText } from "../../platforms/browser/dom";
import { type BrowserContext, type Page } from "playwright-core";
import { join } from "node:path";
import { access, readFile } from "node:fs/promises";
import { z } from "zod";
import { writePrivateJson } from "../storage/json-store";
import type { Platform } from "../../platforms/types";
import type { XhsAuth } from "./xhs-auth";
import { ChromeProfiles, chromeExecutable } from "./chrome-profiles";
import { BrowserTaskQueue } from "./browser-task-queue";
import {
  accountFromPage,
  accountFromSession,
  accountSites,
  loginSites,
  signedIn,
  accountSession,
  savedAccountsSchema,
  type PlatformAccount,
  type LoginSite,
} from "./platform-account";
type BrowserSite = Platform | LoginSite;
const sessionCookieSchema = z.array(
  z.object({
    name: z.string(),
    domain: z.string().optional(),
    expires: z.number(),
  }),
);
type SessionCookies = z.infer<typeof sessionCookieSchema>;
export function isPlatformAiEntry(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port)
      return false;
    return (
      (["x.com", "www.x.com", "grok.com"].includes(u.hostname) &&
        /^\/(?:i\/)?grok(?:\/|$)/.test(u.pathname)) ||
      (["xiaohongshu.com", "www.xiaohongshu.com"].includes(u.hostname) &&
        /^\/ai_chat(?:\/|$)/.test(u.pathname)) ||
      (u.hostname === "gemini.google.com" &&
        /^\/(?:u\/\d+\/)?app(?:\/|$)/.test(u.pathname)) ||
      (["reddit.com", "www.reddit.com"].includes(u.hostname) &&
        /^\/(?:answers|ask)(?:\/|$)/.test(u.pathname))
    );
  } catch {
    return false;
  }
}
const operationSchema = z
  .object({
    action: z.enum([
      "snapshot",
      "navigate",
      "click",
      "fill",
      "press",
      "scroll",
      "wait",
      "capture",
    ]),
    ref: z.string().optional(),
    frame: z.number().int().nonnegative().optional(),
    value: z.string().max(30000).optional(),
  })
  .strict();
export type BrowserOperation = z.infer<typeof operationSchema>;
export class PlatformBrowser {
  private current?: BrowserContext;
  private contextHeadless?: boolean;
  private contextQueue: Promise<unknown> = Promise.resolve();
  private closing = false;
  private statusQueue: Promise<unknown> = Promise.resolve();
  private savedStatus?: string;
  private publishedStatus?: string;
  private jobs = new BrowserTaskQueue();
  private chrome = new ChromeProfiles();
  private taskPages = new WeakSet<Page>();
  private activeTasks = 0;
  private activeHeadless?: boolean;
  private loginPages = new Map<BrowserSite, Page>();
  private accounts: Record<
    string,
    { session: string; account: PlatformAccount }
  > = {};
  private accountMetadata?: Promise<void>;
  private accountAttempts = new Map<string, Promise<void>>();
  private observedSessions = new Map<LoginSite, string | undefined>();
  private pendingLogins = new Set<LoginSite>();
  private searchLoginBlocked = new Set<LoginSite>();
  private lastSessionCookies?: SessionCookies;
  private async readSessionCookies(profile: string) {
    const saved = JSON.parse(
      await readFile(
        join(this.root, profile, "postrove-session-status.json"),
        "utf8",
      ),
    );
    return sessionCookieSchema.parse(saved.cookies);
  }
  private async savedSessionCookies(platform: LoginSite) {
    for (const profile of ["shared", platform]) {
      try {
        return await this.readSessionCookies(profile);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
  async searchSignInRequired(site: LoginSite) {
    if (this.searchLoginBlocked.has(site)) return true;
    const cookies =
      this.lastSessionCookies ??
      (await this.savedSessionCookies(site).catch(() => undefined));
    if (!cookies) return !!this.options.isolated;
    if (signedIn(site, cookies, !this.lastSessionCookies)) return false;
    if (!this.lastSessionCookies && (site === "x" || site === "xiaohongshu")) {
      // A previous profile may still be waiting to import into shared Chrome.
      const migrated = await access(
        join(this.root, "shared", `migrated-${site}.json`),
      ).then(
        () => true,
        () => false,
      );
      if (!migrated) {
        const previous = await this.readSessionCookies(site).catch(
          () => undefined,
        );
        if (previous && signedIn(site, previous, true)) return false;
      }
    }
    return true;
  }
  observeSearchLoginRequired(site: LoginSite) {
    if (this.searchLoginBlocked.has(site)) return;
    this.searchLoginBlocked.add(site);
    this.changed();
  }
  private forgetSearchLoginBlock(site: LoginSite) {
    if (this.searchLoginBlocked.delete(site)) this.changed();
  }
  constructor(
    private root: string,
    private changed: () => void,
    private xhs?: XhsAuth,
    private options: {
      headless?: boolean | (() => boolean);
      isolated?: boolean;
    } = {},
  ) {}
  private taskHeadless() {
    return typeof this.options.headless === "function"
      ? this.options.headless()
      : (this.options.headless ?? true);
  }
  userAgent(context: BrowserContext) {
    return this.chrome.userAgent(context);
  }
  context(platform: BrowserSite, headless?: boolean) {
    if (this.closing)
      return Promise.reject(new Error("Browser is shutting down"));
    if (headless !== undefined || !this.activeTasks)
      return this.jobs.run(() => this.openQueuedContext(platform, headless));
    return this.openQueuedContext(platform);
  }
  private openQueuedContext(_platform: BrowserSite, headless?: boolean) {
    const operation = this.contextQueue
      .catch(() => {})
      .then(async () => {
        const desired = headless ?? this.activeHeadless ?? this.taskHeadless();
        if (this.current?.browser()?.isConnected()) {
          if (this.contextHeadless === desired) return this.current;
          await this.saveStatus(this.current);
        }
        // ChromeProfiles transfers session cookies on a visibility change.
        this.current = undefined;
        this.loginPages.clear();
        return this.openContext(desired);
      });
    this.contextQueue = operation;
    return operation;
  }
  private async openContext(headless: boolean) {
    const directory = join(this.root, "shared");
    const browser = await this.chrome.connect(directory, headless);
    try {
      const context = browser.contexts()[0];
      if (!context) throw new Error("Platform browser context unavailable");
      context.setDefaultTimeout(12000);
      await this.migrateSessions(context, headless);
      this.current = context;
      this.contextHeadless = headless;
      const timer = setInterval(
        () => void this.saveStatus(context).catch(() => {}),
        3000,
      );
      timer.unref();
      browser.once("disconnected", () => {
        clearInterval(timer);
        if (this.current === context) {
          this.current = undefined;
          this.loginPages.clear();
          this.changed();
        }
      });
      await this.saveStatus(context);
      return context;
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  }
  private async migrateSessions(context: BrowserContext, headless: boolean) {
    for (const platform of ["github", "x", "xiaohongshu"] as const) {
      const marker = join(this.root, "shared", `migrated-${platform}.json`);
      try {
        await access(marker);
        continue;
      } catch {}
      const old = join(this.root, platform);
      try {
        await access(join(old, "postrove-session-status.json"));
      } catch {
        continue;
      }
      const previous = await this.chrome.connect(old, headless);
      try {
        const cookies = await previous.contexts()[0].cookies();
        const current = await context.cookies();
        const fresh = cookies.filter(
          (c) =>
            !current.some(
              (n) =>
                n.name === c.name && n.domain === c.domain && n.path === c.path,
            ),
        );
        if (fresh.length) await context.addCookies(fresh);
        await writePrivateJson(marker, {
          migratedAt: new Date().toISOString(),
        });
      } finally {
        await this.chrome.close(old, previous);
      }
    }
  }
  allowed(_platform: Platform, raw: string) {
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }
  async status(platform: LoginSite) {
    await this.loadAccounts();
    // Query existing profiles without launching a browser just to paint settings.
    const context = this.current;
    const live = await context?.cookies();
    if (live) this.updateAccounts(live);
    const cookies =
      live ??
      this.lastSessionCookies ??
      (await this.savedSessionCookies(platform)) ??
      [];
    const connected =
      !this.searchLoginBlocked.has(platform) &&
      signedIn(platform, cookies, !live && !this.lastSessionCookies);
    return {
      signedIn: connected,
      installed: !!chromeExecutable(),
      ...(connected && this.accounts[platform]
        ? { account: this.accounts[platform].account }
        : {}),
    };
  }
  private saveStatus(context: BrowserContext) {
    const operation = this.statusQueue
      .catch(() => {})
      .then(() => this.commitStatus(context));
    this.statusQueue = operation;
    return operation;
  }
  private async commitStatus(context: BrowserContext) {
    if (context !== this.current) return;
    await this.loadAccounts();
    const cookies = await context.cookies();
    this.lastSessionCookies = cookies.map(({ name, domain, expires }) => ({
      name,
      domain,
      expires,
    }));
    this.updateAccounts(cookies);
    const data = { accounts: this.accounts, cookies: this.lastSessionCookies };
    const serialized = JSON.stringify(data);
    if (serialized !== this.savedStatus) {
      await writePrivateJson(
        join(this.root, "shared", "postrove-session-status.json"),
        data,
      );
      this.savedStatus = serialized;
    }
    // The optional note reader retries on the next tick. Its file must never
    // block a search or a login on another platform.
    if (this.xhs?.installed())
      await this.xhs.importBrowserCookies(cookies).catch(() => {});
    const published = JSON.stringify(
      loginSites.map((site) => [
        signedIn(site, cookies),
        this.accounts[site]?.account,
      ]),
    );
    if (this.publishedStatus !== published) {
      this.publishedStatus = published;
      this.changed();
    }
  }

  private loadAccounts() {
    return (this.accountMetadata ??= (async () => {
      try {
        const saved = JSON.parse(
          await readFile(
            join(this.root, "shared", "postrove-session-status.json"),
            "utf8",
          ),
        );
        this.accounts = savedAccountsSchema
          .catch({})
          .parse(saved.accounts ?? {});
      } catch {}
    })());
  }
  private updateAccounts(
    cookies: Awaited<ReturnType<BrowserContext["cookies"]>>,
  ) {
    for (const site of loginSites) {
      const session = signedIn(site, cookies)
        ? accountSession(site, cookies)
        : undefined;
      const seen = this.observedSessions.has(site);
      const previous = this.observedSessions.get(site);
      this.observedSessions.set(site, session);
      if (seen && previous !== session) this.forgetSearchLoginBlock(site);
      if (!session || this.accounts[site]?.session !== session)
        delete this.accounts[site];
      // Cookie rotation invalidates the old identity but must not launch a
      // network lookup or hold the shared browser for an unrelated platform.
      if (session && this.pendingLogins.delete(site)) {
        void this.refreshAccount(site).catch(() => {});
      }
    }
  }
  refreshAccount(site: LoginSite) {
    const key = `${site}:${this.observedSessions.get(site) ?? ""}`;
    const pending = this.accountAttempts.get(key);
    if (pending) return pending;
    const attempt = this.jobs
      .run(async () => {
        const context = await this.openQueuedContext(
          site,
          this.contextHeadless ?? this.taskHeadless(),
        );
        const cookies = await context.cookies();
        if (!signedIn(site, cookies)) throw new Error("Account login required");
        await this.captureAccount(site, context, accountSession(site, cookies));
      })
      .finally(() => this.accountAttempts.delete(key));
    this.accountAttempts.set(key, attempt);
    return attempt;
  }
  private async captureAccount(
    site: LoginSite,
    context: BrowserContext,
    session: string,
  ) {
    let account = await accountFromSession(
      site,
      context,
      this.userAgent(context),
    ).catch(() => undefined);
    if (!account) {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: 1280, height: 900 });
        if (this.contextHeadless) await this.chrome.useChromeIdentity(page);
        await page.goto(accountSites[site].home, {
          waitUntil: "commit",
          timeout: 20000,
        });
        const deadline = Date.now() + 15000;
        do {
          account = await accountFromPage(site, page).catch(() => undefined);
          if (account) break;
          await new Promise((resolve) => setTimeout(resolve, 250));
        } while (Date.now() < deadline && !page.isClosed());
      } finally {
        await page.close().catch(() => {});
      }
    }
    const current = await context.cookies();
    if (!signedIn(site, current) || accountSession(site, current) !== session)
      throw new Error("Account changed during refresh");
    if (!account) throw new Error("Account name unavailable");
    this.accounts[site] = { session, account };
    await this.saveStatus(context);
  }
  openHome(platform: LoginSite) {
    return this.openVisiblePage(platform, accountSites[platform].home);
  }

  openAccountAction(platform: Exclude<LoginSite, "bilibili">) {
    return this.openVisiblePage(platform, accountSites[platform].action);
  }

  login(platform: LoginSite) {
    return this.openVisiblePage(platform, accountSites[platform].login, true);
  }

  private openVisiblePage(platform: LoginSite, url: string, login = false) {
    return this.jobs.run(async () => {
      const context = await this.openQueuedContext(platform, false);
      const existing = login && this.loginPages.get(platform);
      if (existing && !existing.isClosed()) return existing.bringToFront();
      const page = await context.newPage();
      if (login) {
        this.loginPages.set(platform, page);
        this.pendingLogins.add(platform);
        page.once("close", () => {
          if (this.loginPages.get(platform) !== page) return;
          this.loginPages.delete(platform);
          void this.saveStatus(context)
            .then(() => this.forgetSearchLoginBlock(platform))
            .catch(() => {});
        });
      }
      try {
        await page.bringToFront();
        await page.goto(url, {
          waitUntil: login ? "domcontentloaded" : "commit",
          timeout: 30_000,
        });
        await page.bringToFront();
        await this.saveStatus(context);
      } catch (error) {
        if (login) {
          this.pendingLogins.delete(platform);
          this.loginPages.delete(platform);
        }
        await page.close().catch(() => {});
        throw error;
      }
    });
  }
  logout(platform: LoginSite) {
    return this.jobs.run(() => this.clearLogin(platform));
  }
  private async clearLogin(platform: LoginSite) {
    const context = await this.openQueuedContext(platform);
    await context.clearCookies({
      domain: accountSites[platform].domain,
    });
    await this.chrome.clearPreviousSession(join(this.root, platform));
    this.pendingLogins.delete(platform);
    const login = this.loginPages.get(platform);
    await login?.close().catch(() => {});
    await this.saveStatus(context);
    if (platform === "xiaohongshu") await this.xhs?.logout();
  }
  async exclusive<T>(
    platform: Platform,
    signal: AbortSignal,
    run: (page: Page) => Promise<T>,
    options: { connectionId?: string } = {},
  ) {
    return this.jobs.run(
      async () => {
        if (signal.aborted) throw new Error("Cancelled");
        if (this.activeTasks++ === 0) this.activeHeadless = this.taskHeadless();
        let context: BrowserContext | undefined;
        let page: Page | undefined;
        const abort = () => void page?.close().catch(() => {});
        try {
          context = await this.openQueuedContext(platform, this.activeHeadless);
          page = await context.newPage();
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) throw new Error("Cancelled");
          if (this.contextHeadless) await this.chrome.useChromeIdentity(page);
          await this.guardTaskPage(platform, page);
          return await run(page);
        } finally {
          signal.removeEventListener("abort", abort);
          await page?.close().catch(() => {});
          if (context) await this.saveStatus(context).catch(() => {});
          if (--this.activeTasks === 0) this.activeHeadless = undefined;
        }
      },
      signal,
      options.connectionId,
    );
  }
  private async guardTaskPage(platform: Platform, page: Page) {
    if (this.taskPages.has(page)) return;
    this.taskPages.add(page);
    await page.route("**/*", async (route) => {
      if (
        route.request().isNavigationRequest() &&
        !this.allowed(platform, route.request().url())
      )
        await route.abort();
      else await route.fallback();
    });
    page.on("download", (download) => void download.cancel());
    page.on("popup", (popup) => {
      const check = () => {
        if (
          popup.url() !== "about:blank" &&
          !this.allowed(platform, popup.url())
        )
          void popup.close().catch(() => {});
      };
      check();
      popup.on("framenavigated", check);
      void this.guardTaskPage(platform, popup).catch(() => {});
    });
  }
  async operation(
    platform: Platform,
    page: Page,
    raw: unknown,
    purpose: "search" | "collect" = "search",
  ) {
    const op = operationSchema.parse(raw);
    let clickedUrl: string | undefined;
    await this.guardTaskPage(platform, page);
    const frameMatch = op.ref?.match(/^f(\d+):(b\d+)$/);
    const frameIndex = frameMatch ? Number(frameMatch[1]) : op.frame;
    const frame =
      frameIndex === undefined ? page.mainFrame() : page.frames()[frameIndex];
    if (
      !frame ||
      (!this.allowed(platform, frame.url()) && frame !== page.mainFrame())
    )
      throw new Error("Refresh frame snapshot");
    if (frameMatch) op.ref = frameMatch[2];
    if (
      op.action !== "navigate" &&
      page.url() !== "about:blank" &&
      !this.allowed(platform, page.url())
    )
      throw new Error("Page is outside HTTPS browsing");
    if (op.action === "press") {
      const keys: Record<string, string> = {
        enter: "Enter",
        return: "Enter",
        escape: "Escape",
        tab: "Tab",
        arrowdown: "ArrowDown",
        arrowup: "ArrowUp",
      };
      op.value = keys[(op.value ?? "").trim().toLowerCase()] ?? op.value;
    }
    if (op.action === "navigate") {
      if (!op.value || !this.allowed(platform, op.value))
        throw new Error("Navigation is outside HTTPS browsing");
      await page.goto(op.value, { waitUntil: "domcontentloaded" });
    } else if (op.action === "wait") {
      const seconds = Number(op.value ?? "1.5");
      await page.waitForTimeout(
        Number.isFinite(seconds)
          ? Math.min(10, Math.max(0.25, seconds)) * 1000
          : 1500,
      );
    } else if (op.action === "scroll")
      await page.mouse.wheel(0, Number(op.value) || 600);
    else if (op.action !== "snapshot") {
      if (!op.ref || !/^b\d+$/.test(op.ref))
        throw new Error("Use a reference from the current snapshot");
      const target = frame.locator(`[data-postrove-ref="${op.ref}"]`);
      const label =
        (await target.innerText().catch(() => "")) ||
        (await target.getAttribute("aria-label")) ||
        "";
      if (
        op.action === "click" &&
        /^(like|unlike|follow|unfollow|repost|retweet|post|publish|reply|delete|点赞|关注|取消关注|转发|发布|回复|删除)(?:\s|$)/i.test(
          label.trim(),
        )
      )
        throw new Error("This action changes platform content");
      if (op.action === "click") {
        const href = await target.getAttribute("href");
        if (href) clickedUrl = new URL(href, frame.url()).href;
        if (href && !this.allowed(platform, new URL(href, page.url()).href))
          throw new Error("Navigation is outside HTTPS browsing");
        await target.click();
      }
      if (
        (op.action === "fill" ||
          (op.action === "press" && op.value === "Enter")) &&
        !isPlatformAiEntry(page.url())
      )
        throw new Error("Text submission is restricted to platform AI search");
      if (op.action === "fill") {
        if ((await target.getAttribute("type")) === "password")
          throw new Error("User login required");
        const value = op.value ?? "";
        await target.fill(value);
        const actual = await target.inputValue().catch(() => undefined);
        if (actual !== undefined && actual !== value) {
          await target.press("ControlOrMeta+A");
          await target.pressSequentially(value, { delay: 2 });
          if ((await target.inputValue()) !== value)
            throw new Error(
              "Input did not retain the question; refresh snapshot",
            );
        }
      }
      if (op.action === "press") {
        if (
          !["Enter", "Escape", "Tab", "ArrowDown", "ArrowUp"].includes(
            op.value ?? "",
          )
        )
          throw new Error("Unsupported key");
        await target.press(op.value!);
      }
      if (op.action === "capture") {
        if (
          purpose === "collect" &&
          (platform === "x" ||
            platform === "xiaohongshu" ||
            platform === "reddit" ||
            platform === "youtube") &&
          (await target.evaluate((element) =>
            ["BODY", "HTML"].includes(element.tagName),
          ))
        )
          throw new Error(
            "source_scope: Take a fresh snapshot and capture the post's own content container",
          );
        if (
          purpose === "collect" &&
          platform === "youtube" &&
          (await target.evaluate((element) => {
            const playback =
              "ytd-player,#player,#movie_player,ytd-ad-slot-renderer,ytd-action-companion-ad-renderer";
            return !!(
              element.closest(playback) || element.querySelector(playback)
            );
          }))
        )
          throw new Error(
            "source_scope: The selected container includes playback or advertisements. Capture the video's author metadata, expanded description or transcript container from a fresh snapshot.",
          );
        const structured = await target.evaluate((element) => {
          const links: { url: string; title: string }[] = [];
          const images: { url: string; alt: string }[] = [];
          const escape = (s: string) => s.replace(/[\\[\]]/g, "\\$&");
          const walk = (node: Node): string => {
            if (node.nodeType === Node.TEXT_NODE) {
              const text = node.textContent ?? "";
              const preserve =
                node.parentElement &&
                /pre/.test(getComputedStyle(node.parentElement).whiteSpace);
              return (preserve ? text : text.replace(/\s+/g, " ")).replace(
                /[\\`*_[\]<>]/g,
                "\\$&",
              );
            }
            if (!(node instanceof HTMLElement)) return "";
            const style = getComputedStyle(node);
            if (style.display === "none" || style.visibility === "hidden")
              return "";
            const tag = node.tagName;
            if (
              [
                "SCRIPT",
                "STYLE",
                "NAV",
                "BUTTON",
                "INPUT",
                "TEXTAREA",
                "SVG",
              ].includes(tag)
            )
              return "";
            if (tag === "IMG") {
              const img = node as HTMLImageElement;
              const rect = img.getBoundingClientRect();
              if (rect.width < 48 || rect.height < 48 || !img.currentSrc)
                return "";
              const imageUrl = new URL(img.currentSrc);
              if (
                imageUrl.protocol !== "https:" ||
                imageUrl.username ||
                imageUrl.password
              )
                return "";
              const item = { url: img.currentSrc, alt: img.alt };
              images.push(item);
              return `\n\n![${escape(item.alt)}](<${item.url}>)\n\n`;
            }
            if (tag === "PRE") {
              const code = node.querySelector("code");
              const classes = `${node.className} ${code?.className ?? ""} ${node.parentElement?.className ?? ""}`;
              const observed =
                code?.getAttribute("data-lang") ??
                node.getAttribute("data-lang") ??
                classes.match(
                  /(?:language-|lang-|highlight-(?:source|text)-)([\w+-]+)/,
                )?.[1] ??
                "";
              const language = /^[\w+-]{0,40}$/.test(observed) ? observed : "";
              const text = node.innerText;
              const fence = "`".repeat(
                Math.max(
                  3,
                  ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1),
                ),
              );
              return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
            }
            if (tag === "CODE") {
              const text = node.textContent ?? "";
              const fence = "`".repeat(
                Math.max(
                  1,
                  ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1),
                ),
              );
              const padding =
                text.startsWith("`") || text.endsWith("`") ? " " : "";
              return `${fence}${padding}${text}${padding}${fence}`;
            }
            if (tag === "BR") return "\n";
            if (tag === "TABLE") {
              const rows = [...node.querySelectorAll("tr")].map((row) =>
                [...row.children].map((cell) =>
                  [...cell.childNodes]
                    .map(walk)
                    .join("")
                    .trim()
                    .replace(/\|/g, "\\|")
                    .replace(/\n+/g, "<br>"),
                ),
              );
              if (!rows.length) return "";
              return (
                "\n\n" +
                rows
                  .map(
                    (row, i) =>
                      "| " +
                      row.join(" | ") +
                      " |" +
                      (i === 0
                        ? "\n| " + row.map(() => "---").join(" | ") + " |"
                        : ""),
                  )
                  .join("\n") +
                "\n\n"
              );
            }
            const assigned =
              node instanceof HTMLSlotElement
                ? node.assignedNodes({ flatten: true })
                : [];
            const inner = [
              ...(assigned.length
                ? assigned
                : (node.shadowRoot?.childNodes ?? node.childNodes)),
            ]
              .map(walk)
              .join("");
            if (tag === "A") {
              const a = node as HTMLAnchorElement;
              if (!/^https?:/.test(a.href)) return inner;
              links.push({ url: a.href, title: a.innerText });
              const label = inner.trim().replace(/\n+/g, " ");
              return label ? `[${label}](<${a.href}>)` : "";
            }
            if (/^H[1-6]$/.test(tag))
              return `\n\n${"#".repeat(Number(tag[1]))} ${inner.trim()}\n\n`;
            if (tag === "STRONG" || tag === "B") return `**${inner}**`;
            if (tag === "EM" || tag === "I") return `*${inner}*`;
            if (tag === "BLOCKQUOTE")
              return `\n\n${inner
                .trim()
                .split("\n")
                .map((l) => "> " + l)
                .join("\n")}\n\n`;
            if (tag === "LI")
              return `\n${node.parentElement?.tagName === "OL" ? "1." : "-"} ${inner.trim()}\n`;
            if (["P", "DIV", "SECTION", "ARTICLE", "UL", "OL"].includes(tag))
              return `\n\n${inner.trim()}\n\n`;
            return inner;
          };
          return {
            markdown: walk(element)
              .replace(/\n[ \t]+\n/g, "\n\n")
              .replace(/\n{3,}/g, "\n\n")
              .trim(),
            links,
            images,
          };
        });
        return {
          capture: await target.evaluate(capturedText),
          url: frame.url(),
          ...structured,
        };
      }
    }
    const snapshot = await frame.evaluate(() => {
      const linkedReply =
        ["x.com", "www.x.com", "grok.com"].includes(location.hostname) &&
        /^\/(?:i\/)?grok(?:\/|$)/.test(location.pathname);
      const roots: (Document | ShadowRoot)[] = [document];
      for (let index = 0; index < roots.length; index++)
        for (const node of roots[index].querySelectorAll("*"))
          if (node.shadowRoot) roots.push(node.shadowRoot);
      const query = (selector: string) =>
        roots.flatMap((root) => [...root.querySelectorAll(selector)]);
      const controls = Array.from(
        query(
          'body,main,article,section,[role="main"],[role="article"],model-response-content,message-content,.guides-response-ssr,.rendererd-rtjson,ytd-watch-metadata,button,a,img,input,textarea,[contenteditable="true"],[role="button"]',
        ),
      );
      const pointerControls = Array.from(query("div,span,[onclick],[tabindex]"))
        .filter((element) => {
          const label =
            element.getAttribute("aria-label") || element.textContent || "";
          return (
            label.trim().length > 0 &&
            label.length <= 350 &&
            getComputedStyle(element).cursor === "pointer" &&
            !element.querySelector('input,textarea,[contenteditable="true"]')
          );
        })
        .slice(0, 150);
      const reading = Array.from(query("div,p,table,blockquote"))
        .filter((element) => {
          const body = (element as HTMLElement).innerText?.trim() ?? "";
          return (
            body.length >= 40 &&
            !element.querySelector('input,textarea,[contenteditable="true"]') &&
            // Grok's inline citations are reply content, separate from actions.
            element.querySelectorAll(
              linkedReply
                ? 'button,[role="button"]'
                : 'button,a,[role="button"]',
            ).length <= 12 &&
            (element.tagName !== "DIV" ||
              !!element.querySelector("p,table,ul,ol,blockquote") ||
              Array.from(element.childNodes).some(
                (node) =>
                  node.nodeType === Node.TEXT_NODE &&
                  !!node.textContent?.trim(),
              ))
          );
        })
        .slice(0, 80);
      const elements = [
        ...new Set([...controls, ...pointerControls, ...reading]),
      ].filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      let nextRef = Number(
        document.documentElement.getAttribute("data-postrove-next-ref") ?? 0,
      );
      const mapped = elements.slice(0, 500).map((element) => {
        let ref = element.getAttribute("data-postrove-ref");
        if (!ref) {
          ref = `b${nextRef++}`;
          element.setAttribute("data-postrove-ref", ref);
        }
        const rect = element.getBoundingClientRect();
        let hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        while (hit?.shadowRoot) {
          const child = hit.shadowRoot.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          if (!child || child === hit) break;
          hit = child;
        }
        const root = element.getRootNode();
        const active =
          root instanceof ShadowRoot
            ? root.activeElement
            : document.activeElement;
        return {
          ref,
          tag: element.tagName,
          readingContainer: reading.includes(element),
          textLength: ((element as HTMLElement).innerText ?? "").length,
          receivesPointerEvents:
            !!hit && (element === hit || element.contains(hit)),
          label: (
            element.getAttribute("aria-label") ||
            element.textContent ||
            element.getAttribute("placeholder") ||
            ""
          ).slice(0, 350),
          href: element instanceof HTMLAnchorElement ? element.href : undefined,
          type: element.getAttribute("type"),
          role: element.getAttribute("role"),
          readOnly:
            element instanceof HTMLInputElement ||
            element instanceof HTMLTextAreaElement
              ? element.readOnly
              : undefined,
          focused: element === active,
          title: element.getAttribute("title"),
          disabled:
            element.matches(":disabled") ||
            element.getAttribute("aria-disabled") === "true",
          value:
            element instanceof HTMLTextAreaElement ||
            (element instanceof HTMLInputElement &&
              element.type !== "password" &&
              !/^(email|tel)$/i.test(element.type))
              ? element.value
              : undefined,
        };
      });
      document.documentElement.setAttribute(
        "data-postrove-next-ref",
        String(nextRef),
      );
      return {
        text: [
          document.body.innerText,
          ...roots.slice(1).map((root) =>
            [...root.children]
              .filter((node) => !["STYLE", "SCRIPT"].includes(node.tagName))
              .map((node) => (node as HTMLElement).innerText)
              .join("\n"),
          ),
        ]
          .join("\n")
          .slice(0, 45000),
        elements: mapped,
        links: Array.from(query("a[href]")).map((a) => ({
          url: (a as HTMLAnchorElement).href,
          title: (a.textContent || "").trim(),
        })),
      };
    });
    if (frameIndex !== undefined) {
      snapshot.elements = snapshot.elements.map((element) => ({
        ...element,
        ref: `f${frameIndex}:${element.ref}`,
      }));
    }
    return {
      url: frame.url(),
      ...(clickedUrl ? { clickedUrl } : {}),
      ...snapshot,
      frames: page.frames().map((child, index) => ({
        index,
        url: child.url(),
        readable: this.allowed(platform, child.url()),
      })),
    };
  }
  async shutdown() {
    this.closing = true;
    await this.jobs.close();
    await this.contextQueue.catch(() => {});
    const context = this.current;
    if (context) {
      await this.saveStatus(context).catch(() => {});
      const browser = context.browser();
      if (browser)
        await this.chrome
          .close(join(this.root, "shared"), browser)
          .catch(() => {});
    }
    await this.chrome.shutdown();
    this.current = undefined;
  }
}
