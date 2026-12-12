import { execFile, spawn, type ChildProcess } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";

export const youtubeRuntimeVersion = {
  downloader: "2026.08.19",
  javascript: "2.5.6",
} as const;

export type TranscriptRun = (
  executable: string,
  args: string[],
  directory: string,
  signal: AbortSignal,
) => Promise<string>;

async function stopTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    const system = process.env.SystemRoot ?? "C:\\Windows";
    await new Promise<void>((resolve) =>
      execFile(
        join(system, "System32", "taskkill.exe"),
        ["/pid", String(child.pid), "/T", "/F"],
        { windowsHide: true, timeout: 5_000, env: { SystemRoot: system } },
        () => resolve(),
      ),
    );
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
      return;
    } catch {
      /* The group may already have exited. */
    }
  }
  child.kill("SIGKILL");
}

type Failure =
  "runtime_unavailable" | "extraction_failed" | "output_budget" | "timeout";

/** Always drain diagnostics in memory and wait for exit before removing transport files. */
export function videoProcess(
  limitMiB: number,
  failure: (code: Failure, diagnostics: string) => Error,
): TranscriptRun {
  return (executable, args, directory, signal) =>
    new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new Error("Cancelled"));
      const env: NodeJS.ProcessEnv = {
        DENO_NO_UPDATE_CHECK: "1",
        DENO_DIR: join(directory, "js-cache"),
      };
      for (const name of [
        "PATH",
        "HOME",
        "TMPDIR",
        "TEMP",
        "TMP",
        "SYSTEMROOT",
        "WINDIR",
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
        "NO_PROXY",
        "http_proxy",
        "https_proxy",
        "all_proxy",
        "no_proxy",
      ])
        if (process.env[name]) env[name] = process.env[name];
      const child = spawn(executable, args, {
        cwd: directory,
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
      });
      const output: Buffer[] = [];
      let bytes = 0,
        diagnostics = "",
        error: Error | undefined,
        stopped: Promise<void> | undefined;
      const stop = (reason: Error) => {
        if (error) return;
        error = reason;
        stopped = stopTree(child);
      };
      const abort = () => stop(new Error("Cancelled"));
      const timeout = setTimeout(() => stop(failure("timeout", "")), 75_000);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      child.stdout.on("data", (part: Buffer) => {
        if (error) return;
        bytes += part.length;
        if (bytes > limitMiB * 1024 * 1024) stop(failure("output_budget", ""));
        else output.push(part);
      });
      child.stderr.on("data", (part: Buffer) => {
        diagnostics = (diagnostics + part.toString("utf8")).slice(-32_768);
      });
      child.once("error", () => {
        error ??= failure("runtime_unavailable", "");
      });
      child.once("close", async (code) => {
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        await stopped;
        if (error) reject(error);
        else if (code !== 0) reject(failure("extraction_failed", diagnostics));
        else resolve(Buffer.concat(output).toString("utf8"));
      });
    });
}

export const runTranscriptProcess = videoProcess(
  24,
  (code) =>
    new Error(
      "transcript_" + (code === "output_budget" ? "output_limit" : code),
    ),
);

/** Only metadata/caption reads skip media. All paths share a pinned, plugin-free runtime. */
export class VideoDownloader {
  private executable: string;
  private deno?: string;
  constructor(
    private root: string,
    private run: TranscriptRun = runTranscriptProcess,
    javascript = false,
  ) {
    const path = (name: string) =>
      join(
        root,
        "youtube",
        name + (process.platform === "win32" ? ".exe" : ""),
      );
    this.executable = path("yt-dlp");
    if (javascript) this.deno = path("deno");
  }
  async available() {
    try {
      const manifest = JSON.parse(
        await readFile(join(this.root, "youtube", "runtime.json"), "utf8"),
      );
      if (
        manifest.downloader !== youtubeRuntimeVersion.downloader ||
        (this.deno && manifest.javascript !== youtubeRuntimeVersion.javascript)
      )
        return false;
      await access(this.executable, constants.X_OK);
      if (this.deno) await access(this.deno, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }
  execute(
    url: string,
    directory: string,
    signal: AbortSignal,
    args: string[],
    mode: "metadata" | "media" = "metadata",
  ) {
    return this.run(
      this.executable,
      [
        "--ignore-config",
        "--no-plugin-dirs",
        "--no-remote-components",
        "--no-cache-dir",
        "--no-playlist",
        "--no-progress",
        "--no-warnings",
        "--socket-timeout",
        "20",
        "--retries",
        "1",
        ...(mode === "metadata" ? ["--skip-download"] : []),
        ...(this.deno ? ["--js-runtimes", "deno:" + this.deno] : []),
        ...args,
        "--",
        url,
      ],
      directory,
      signal,
    );
  }
}
