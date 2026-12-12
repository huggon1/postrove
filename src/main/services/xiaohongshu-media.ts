import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  VideoDownloader,
  videoProcess,
  type TranscriptRun,
} from "./video-runtime";

export type XhsMediaIssue =
  | "runtime_unavailable"
  | "extraction_failed"
  | "identity_changed"
  | "media_unavailable"
  | "login_required"
  | "verification_required"
  | "access_parameters_invalid"
  | "source_unavailable"
  | "output_budget"
  | "timeout";
export class XhsMediaError extends Error {
  constructor(readonly code: XhsMediaIssue) {
    super(code);
  }
}
export interface XhsCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  secure: boolean;
  httpOnly?: boolean;
}
export interface XhsNoteIdentity {
  id: string;
  url: string;
  /** The full source address retains the source's access parameters. */
  requestUrl: string;
}
export interface XhsVideoMetadata {
  id: string;
  title: string;
  description: string;
  uploader: string;
  images: { url: string; alt: string }[];
  duration?: number;
}
export interface XhsMedia {
  url: string;
  allowedHosts: string[];
  headers: Record<string, string>;
}
export interface XhsMediaResult {
  note: XhsNoteIdentity;
  metadata?: XhsVideoMetadata;
  media?: XhsMedia;
  issue?: XhsMediaIssue;
  /** Cookie presence is transport evidence, independently of detected website login. */
  cookies: "absent" | "guest" | "account_session_present";
}
/** Keep the complete matching page fields when extractor fields are empty or abbreviated. */
export function mergeXhsVideoMetadata(
  primary: XhsVideoMetadata | undefined,
  fallback: XhsVideoMetadata | undefined,
): XhsVideoMetadata | undefined {
  if (!primary) return fallback;
  if (!fallback) return primary;
  if (primary.id !== fallback.id) throw new XhsMediaError("identity_changed");
  const text = (value: string, previous: string) => {
    if (!value.trim()) return previous;
    return previous.trim().startsWith(value.trim()) ? previous : value;
  };
  return {
    ...primary,
    title: text(primary.title, fallback.title),
    description: text(primary.description, fallback.description),
    uploader: text(primary.uploader, fallback.uploader),
    images: [...primary.images, ...fallback.images]
      .filter(
        (image, index, all) =>
          all.findIndex((item) => item.url === image.url) === index,
      )
      .slice(0, 30),
    duration: primary.duration ?? fallback.duration,
  };
}
export type XhsProcessRunner = TranscriptRun;
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const string = (value: unknown, max = 300_000) =>
  typeof value === "string" ? value.slice(0, max) : "";
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
const siteHosts = new Set(["xiaohongshu.com", "www.xiaohongshu.com"]);
const shortHosts = new Set([
  "xhslink.com",
  "www.xhslink.com",
  "xhslink.cn",
  "www.xhslink.cn",
]);
function safeUrl(raw: string, upgradeCdn = false) {
  try {
    const url = new URL(raw);
    if (upgradeCdn) {
      const authority = raw.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i)?.[1];
      if (/:\d+$/.test(authority ?? "")) return undefined;
      if (url.protocol === "http:" && url.hostname.endsWith(".xhscdn.com"))
        url.protocol = "https:";
    }
    return url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}
export function xhsNoteIdentity(raw: string): XhsNoteIdentity | undefined {
  const url = safeUrl(raw);
  const id = url?.pathname.match(
    /^\/(?:explore|discovery\/item|search_result)\/([a-f0-9]{24})\/?$/,
  )?.[1];
  if (!url || !siteHosts.has(url.hostname) || !id) return undefined;
  const canonical = `https://www.xiaohongshu.com/explore/${id}`;
  return { id, url: canonical, requestUrl: `${canonical}${url.search}` };
}
/** Redirect resolution keeps the source on known note/share hosts. */
export async function resolveXhsNote(
  raw: string,
  signal: AbortSignal,
  fetcher = globalThis.fetch,
) {
  let url = safeUrl(raw);
  for (let count = 0; count < 5; count++) {
    if (signal.aborted) throw new Error("Cancelled");
    const note = url && xhsNoteIdentity(url.href);
    if (note) return note;
    if (!url || !shortHosts.has(url.hostname))
      throw new XhsMediaError("identity_changed");
    const response = await fetcher(url, {
      redirect: "manual",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location)
      throw new XhsMediaError("source_unavailable");
    url = safeUrl(new URL(location, url).href);
  }
  throw new XhsMediaError("source_unavailable");
}
function siteCookie(cookie: XhsCookie) {
  const domain = cookie.domain.replace(/^\./, "");
  return (
    (domain === "xiaohongshu.com" || domain.endsWith(".xiaohongshu.com")) &&
    cookie.value.length > 0 &&
    (cookie.expires <= 0 || cookie.expires > Date.now() / 1000) &&
    [cookie.name, cookie.value, cookie.domain, cookie.path].every(
      (value) => !/[\r\n\t\0]/.test(value),
    )
  );
}
export function xhsCookieFile(cookies: XhsCookie[]) {
  return (
    "# Netscape HTTP Cookie File\n" +
    cookies
      .filter(siteCookie)
      .map((cookie) =>
        [
          cookie.httpOnly ? `#HttpOnly_${cookie.domain}` : cookie.domain,
          cookie.domain.startsWith(".") ? "TRUE" : "FALSE",
          cookie.path || "/",
          cookie.secure ? "TRUE" : "FALSE",
          String(Math.max(0, Math.floor(cookie.expires))),
          cookie.name,
          cookie.value,
        ].join("\t"),
      )
      .join("\n") +
    "\n"
  );
}
export function classifyXhsFailure(text: string): XhsMediaIssue {
  if (
    /captcha|verify (?:your|you)|verification required|安全验证|验证码|验证后/i.test(
      text,
    )
  )
    return "verification_required";
  if (
    /login required|log in (?:to|first)|sign in (?:to|first)|请先登录|登录后(?:查看|观看)/i.test(
      text,
    )
  )
    return "login_required";
  if (
    /xsec_token.*(?:invalid|expired)|(?:invalid|expired).*xsec_token|访问参数.*失效/i.test(
      text,
    )
  )
    return "access_parameters_invalid";
  if (/300031|当前笔记暂时无法浏览|HTTP Error (?:404|410)/i.test(text))
    return "source_unavailable";
  return "extraction_failed";
}
export const runXhsProcess = videoProcess(
  8,
  (code, diagnostics) =>
    new XhsMediaError(
      code === "extraction_failed" ? classifyXhsFailure(diagnostics) : code,
    ),
);
export function normalizeXhsVideoMetadata(raw: unknown, note: XhsNoteIdentity) {
  const input = object(raw);
  if (input.id !== note.id) throw new XhsMediaError("identity_changed");
  const images: XhsVideoMetadata["images"] = [];
  const thumbnails = Array.isArray(input.thumbnails)
    ? input.thumbnails
    : [{ url: input.thumbnail }];
  for (const item of thumbnails) {
    const url = safeUrl(string(object(item).url, 4096), true);
    if (url && !images.some((image) => image.url === url.href))
      images.push({ url: url.href, alt: "Video cover" });
    if (images.length === 30) break;
  }
  const formats = (Array.isArray(input.formats) ? input.formats : [input]).map(
    object,
  );
  const candidates = formats
    .flatMap((format) => {
      const url = safeUrl(string(format.url, 8192), true);
      const channels = number(format.audio_channels);
      const codec = string(format.acodec, 80).trim().toLowerCase();
      if (
        !url ||
        !url.hostname.endsWith(".xhscdn.com") ||
        channels === 0 ||
        codec === "none" ||
        !(
          (channels !== undefined && channels > 0) ||
          (codec && codec !== "unknown")
        )
      )
        return [];
      const headers = object(format.http_headers ?? input.http_headers);
      const allowedHeaders: Record<string, string> = {
        Referer: note.requestUrl,
      };
      for (const key of ["User-Agent", "Accept", "Accept-Language"])
        if (
          typeof headers[key] === "string" &&
          !/[\r\n]/.test(headers[key] as string)
        )
          allowedHeaders[key] = string(headers[key], 2000);
      return [
        {
          format,
          media: {
            url: url.href,
            allowedHosts: [url.hostname],
            headers: allowedHeaders,
          },
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.format.vcodec === "none") -
          Number(a.format.vcodec === "none") ||
        (number(a.format.filesize) ?? Infinity) -
          (number(b.format.filesize) ?? Infinity),
    );
  const selected = candidates[0];
  return {
    metadata: {
      id: note.id,
      title: string(input.title, 500),
      description: string(input.description),
      uploader: string(input.uploader || input.uploader_id, 300),
      images,
      duration: number(input.duration) ?? number(selected?.format.duration),
    } satisfies XhsVideoMetadata,
    media: selected?.media,
  };
}
/** Removes request credentials before metadata enters the source-evidence directory. */
export function xhsMetadataEvidence(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.map(xhsMetadataEvidence);
  if (raw && typeof raw === "object")
    return Object.fromEntries(
      Object.entries(raw)
        .filter(
          ([key]) =>
            !/^(?:http_headers|cookies|cookie|authorization|proxy|_filename|filepath)$/i.test(
              key,
            ),
        )
        .map(([key, value]) => [key, xhsMetadataEvidence(value)]),
    );
  return raw;
}
export class XiaohongshuMediaReader {
  private downloader: VideoDownloader;
  constructor(runtimeRoot: string, run: XhsProcessRunner = runXhsProcess) {
    this.downloader = new VideoDownloader(runtimeRoot, run);
  }
  available() {
    return this.downloader.available();
  }
  async read(options: {
    url: string;
    directory: string;
    signal: AbortSignal;
    cookies?: XhsCookie[];
    fallback?: XhsVideoMetadata;
  }): Promise<XhsMediaResult> {
    const note = xhsNoteIdentity(options.url);
    if (!note) throw new XhsMediaError("identity_changed");
    if (options.fallback && options.fallback.id !== note.id)
      throw new XhsMediaError("identity_changed");
    const cookies = (options.cookies ?? []).filter(siteCookie);
    const result: XhsMediaResult = {
      note,
      metadata: options.fallback,
      cookies: !cookies.length
        ? "absent"
        : cookies.some((cookie) => cookie.name === "web_session")
          ? "account_session_present"
          : "guest",
    };
    await mkdir(options.directory, { recursive: true, mode: 0o700 });
    const temporary = await mkdtemp(join(options.directory, ".transport-"));
    try {
      if (options.signal.aborted) throw new Error("Cancelled");
      if (!(await this.available()))
        throw new XhsMediaError("runtime_unavailable");
      const cookiePath = join(temporary, "cookies.txt");
      if (cookies.length)
        await writeFile(cookiePath, xhsCookieFile(cookies), { mode: 0o600 });
      const raw = await this.downloader.execute(
        note.requestUrl,
        temporary,
        options.signal,
        [
          "--ignore-no-formats-error",
          ...(cookies.length ? ["--cookies", cookiePath] : []),
          "--dump-single-json",
        ],
      );
      if (Buffer.byteLength(raw) > 8 * 1024 * 1024)
        throw new XhsMediaError("output_budget");
      const parsed: unknown = JSON.parse(raw);
      const normalized = normalizeXhsVideoMetadata(parsed, note);
      if (options.signal.aborted) throw new Error("Cancelled");
      await writeFile(
        join(options.directory, "metadata.json"),
        JSON.stringify(xhsMetadataEvidence(parsed)),
        { mode: 0o600 },
      );
      result.metadata = mergeXhsVideoMetadata(
        normalized.metadata,
        options.fallback,
      );
      result.media = normalized.media;
      if (!result.media) result.issue = "media_unavailable";
    } catch (error) {
      if (options.signal.aborted) throw new Error("Cancelled");
      result.issue =
        error instanceof XhsMediaError ? error.code : "extraction_failed";
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
    return result;
  }
}
