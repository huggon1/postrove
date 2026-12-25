import {
  parseVideoArtifactKey,
  videoPlatforms,
} from "../../shared/video-contracts";
import { sameText, withoutRepeatedTitle } from "../../shared/reading-text";
import type { TranscriptEvidence } from "../../shared/transcript-contracts";
import { advisorById, legacyAdvisor } from "../../shared/advisor-contracts";
import {
  mkdir,
  readFile,
  rm,
  writeFile,
  copyFile,
  chmod,
  readdir,
} from "node:fs/promises";
import { join } from "node:path";
import { constants, existsSync } from "node:fs";
import { writePrivateFile, writePrivateJson } from "../storage/json-store";
import { renameWithRetry } from "../storage/rename-with-retry";
import { randomUUID, createHash } from "node:crypto";
import type { FocusSearchReport } from "../../shared/focus-search-contracts";
import type { ForwardingTaskDetail } from "../../shared/forwarding-view-contracts";

export type ResultKind = "search" | "reading";
type Package = {
  admittedAt: string;
  input: unknown;
  markdown: string;
  sources: { name: string; markdown: string }[];
  status: string;
  evidence?: TranscriptEvidence[];
  assets?: { url: string; cachedUrl?: string }[];
};

function rebaseLinks(markdown: string, prefix: string) {
  return markdown.replace(/(\]\(\s*<?)(assets|sources)\//g, `$1${prefix}$2/`);
}

type Stamp = {
  runId: string;
  admittedAt: string;
  publishedAt?: string;
  sha256?: string;
  resultPath?: string;
};
const order = ({ runId, admittedAt, publishedAt }: Stamp) =>
  `${admittedAt}/${publishedAt ?? ""}/${runId}`;
const digest = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");
const sectionInput = [
  "sectionId",
  "advisorId",
  "connectionId",
  "routeId",
  "sourceProfileRevision",
  "promptLanguage",
  "prompt",
  "skillRevision",
  "promptRevision",
  "checkpoint",
] as const;
const imageTypes: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

function allowMissing(error: unknown) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  return undefined;
}

/** Missing packages may be built. An unreadable historical receipt must never be replaced. */
async function stamp(path: string): Promise<Stamp | null | undefined> {
  const raw = await readFile(path, "utf8").catch(allowMissing);
  if (raw === undefined) return;
  try {
    const item = JSON.parse(raw);
    return typeof item?.admittedAt === "string" &&
      typeof item.runId === "string"
      ? item
      : null;
  } catch {
    return null;
  }
}

/** Terminal packages are immutable; latest follows admission order, including after restart. */
export class ResultPublisher {
  private queue: Promise<unknown> = Promise.resolve();
  private repairs: { admittedAt: string; run: () => Promise<unknown> }[] = [];

  // Startup reconciles task state first. Queue only one old export at a time so
  // a live completion or an explicit "show in folder" always gets the next turn.
  private defer(admittedAt: string, run: () => Promise<unknown>) {
    this.repairs.push({ admittedAt, run });
    return Promise.resolve(undefined);
  }
  async repairHistory() {
    this.repairs.sort((a, b) => a.admittedAt.localeCompare(b.admittedAt));
    let failures = 0;
    while (this.repairs.length) {
      const next = this.repairs.pop()!;
      try {
        await next.run();
      } catch {
        failures++;
      }
    }
    if (failures)
      console.warn("Postrove could not restore historical exports", {
        failures,
      });
  }
  drain() {
    this.repairs.length = 0;
    return this.queue;
  }
  constructor(
    private root: string,
    private imageRoot?: string,
    private evidenceRoot?: string,
  ) {}
  path(kind: ResultKind, runId: string) {
    return join(this.root, kind, runId, "result.md");
  }
  publishSearch(
    report: FocusSearchReport,
    history?: "restore",
  ): Promise<string | undefined> {
    if (history)
      return this.defer(report.createdAt, () => this.publishSearch(report));
    if (!report.finishedAt) return Promise.resolve(undefined);
    return this.publish("search", report.taskId, () => {
      const sources = report.sections.flatMap((section) =>
        section.candidates.map((source) => ({
          name: source.candidateId,
          markdown: `# ${source.title}\n\n${source.url}\n\n${source.description}\n`,
        })),
      );
      const markdown =
        `# ${report.question}\n\n${report.createdAt} · ${report.status}\n\n` +
        report.sections
          .map((section) => {
            const name = advisorById(
              section.advisorId ??
                legacyAdvisor(section.platform, section.promptLanguage),
            ).name;
            return (
              `## ${name} · ${section.promptLanguage}\n\n${section.readingReply || section.rawReply || section.error || section.state}\n\n` +
              (section.processingIssue
                ? `Processing: ${section.processingIssue}\n\n`
                : "") +
              (section.readingReply
                ? `<details><summary>Original reply</summary>\n\n${section.rawReply}\n\n</details>\n\n`
                : "") +
              (section.candidates.length
                ? `### Sources\n\n` +
                  section.candidates
                    .map(
                      (source) =>
                        `- [${source.title.replaceAll("[", "\\[").replaceAll("]", "\\]")}](${source.url}) — [saved reference](sources/${source.candidateId}.md)`,
                    )
                    .join("\n") +
                  "\n\n"
                : "") +
              `Receipt: ${section.state}; citations: ${section.citationExtraction?.state ?? "unknown"}${section.failureStage ? `; stage: ${section.failureStage}` : ""}\n`
            );
          })
          .join("\n");
      return {
        admittedAt: report.createdAt,
        input: {
          question: report.question,
          outputLanguage: report.outputLanguage,
          sections: report.sections.map((section) =>
            Object.fromEntries(sectionInput.map((key) => [key, section[key]])),
          ),
        },
        markdown,
        sources,
        status: report.status ?? "failed",
      };
    });
  }
  publishReading(
    detail: ForwardingTaskDetail,
    history?: "restore",
  ): Promise<string | undefined> {
    const task = detail.task;
    if (history)
      return this.defer(task.attemptStartedAt ?? task.createdAt, () =>
        this.publishReading(detail),
      );
    if (!task.finishedAt) return Promise.resolve(undefined);
    return this.publish("reading", task.attemptId ?? task.resultId, () => {
      const materials =
        task.report?.materials ?? detail.partial.materials ?? [];
      const sources = materials.map((material, index) => ({
        name: `material-${index + 1}`,
        markdown: `# ${material.title}\n\n${material.url}\n\n${material.source?.markdown ?? material.chunks.map((chunk) => chunk.original).join("\n\n")}\n`,
      }));
      const markdown =
        `# ${materials[0]?.title || task.target.sourceUrl}\n\n${task.target.sourceUrl}\n\n${task.createdAt} · ${task.state}\n\n` +
        materials
          .map((material, index) => {
            const body = withoutRepeatedTitle(
              material.chunks
                .map((chunk) => chunk.translated || chunk.original)
                .join("\n\n") ||
                material.source?.markdown ||
                "",
              material.title,
            );
            const heading = index ? `## ${material.title}\n\n` : "";
            const intro =
              material.summary && !sameText(body, material.summary)
                ? material.summary + "\n\n"
                : "";
            return `${heading}${intro}${body}\n\n[Original](sources/material-${index + 1}.md) · ${material.state}\n${material.issue ? `\n${material.issue}\n` : ""}`;
          })
          .join("\n") +
        (task.message ? `\nReceipt: ${task.message}\n` : "");
      return {
        admittedAt: task.attemptStartedAt ?? task.createdAt,
        input: {
          url: task.target.sourceUrl,
          outputLanguage: task.outputLanguage,
          taskId: task.taskId,
        },
        markdown,
        sources,
        status: task.state,
        evidence: materials.flatMap((material) =>
          material.source?.evidence ? [material.source.evidence] : [],
        ),
        assets: materials.flatMap((material) => material.source?.images ?? []),
      };
    });
  }
  private localizer(staging: string, input: Package) {
    const copied = new Map<string, string>();
    return async (markdown: string) => {
      if (!this.imageRoot) return markdown;
      for (const asset of input.assets ?? [])
        if (asset.cachedUrl)
          markdown = markdown.split(asset.url).join(asset.cachedUrl);
      for (const marker of new Set(
        markdown.match(/postrove-image:\/\/\/?[a-f0-9]{64}\b/g),
      )) {
        const name = marker.slice(-64);
        if (!copied.has(name)) {
          const source = join(this.imageRoot, name);
          const mime = await readFile(source + ".type", "utf8").catch(
            allowMissing,
          );
          const relative = "assets/" + name + (imageTypes[mime ?? ""] ?? "");
          await mkdir(join(staging, "assets"), {
            recursive: true,
            mode: 0o700,
          });
          try {
            await copyFile(source, join(staging, relative));
            copied.set(name, relative);
          } catch (error) {
            allowMissing(error);
            continue;
          }
        }
        markdown = markdown.split(marker).join(copied.get(name)!);
      }
      return markdown;
    };
  }
  private async evidence(staging: string, runId: string, input: Package) {
    const readerAttempts: {
      videoId: string;
      platform: string;
      path: string;
    }[] = [];
    const evidenceFiles: { path: string; sha256: string }[] = [];
    const evidenceKeys = new Set(
      (input.evidence ?? []).map((evidence) => evidence.artifactKey),
    );
    if (this.evidenceRoot && /^[a-f0-9-]{36}$/.test(runId)) {
      for (const platform of videoPlatforms) {
        const names = await readdir(
          join(this.evidenceRoot, runId, platform),
        ).catch(allowMissing);
        for (const resource of names ?? []) {
          const key = `${runId}/${platform}/${resource}`;
          if (parseVideoArtifactKey(key)) evidenceKeys.add(key);
        }
      }
    }
    for (const key of evidenceKeys) {
      const parsed = parseVideoArtifactKey(key);
      if (!this.evidenceRoot || !parsed || parsed.attemptId !== runId) continue;
      const source = join(this.evidenceRoot, key);
      const target = join(staging, parsed.path);
      await mkdir(target, { recursive: true, mode: 0o700 });
      for (const file of [
        "metadata.json",
        "source-metadata.json",
        "captions.json3",
        "captions.srt",
        "captions.json",
        "segments.json",
        "references.json",
        "source.json",
        "reader-attempt.json",
        "transcription.json",
      ]) {
        try {
          await copyFile(join(source, file), join(target, file));
          await chmod(join(target, file), 0o600);
          evidenceFiles.push({
            path: `${parsed.path}/${file}`,
            sha256: digest(await readFile(join(target, file))),
          });
        } catch (error) {
          allowMissing(error);
        }
      }
      readerAttempts.push({
        videoId: parsed.resource,
        platform: parsed.platform,
        path: parsed.path,
      });
    }

    return {
      ...(readerAttempts.length ? { readerAttempts } : {}),
      ...(evidenceFiles.length ? { evidenceFiles } : {}),
      ...(input.evidence?.length
        ? {
            evidence: input.evidence.map(
              ({ segments, artifactKey, ...evidence }) => ({
                ...evidence,
                path: parseVideoArtifactKey(artifactKey)?.path,
              }),
            ),
          }
        : {}),
    };
  }

  private publish(kind: ResultKind, runId: string, render: () => Package) {
    const operation = this.queue.then(async () => {
      const parent = join(this.root, kind);
      const destination = join(parent, runId);
      const path = this.path(kind, runId);
      let published = await stamp(join(destination, "manifest.json"));
      if (published === null || (published && published.runId !== runId))
        return existsSync(path) ? path : undefined;
      if (!published || !existsSync(path)) {
        const input = render();
        const staging = join(parent, `.publish-${randomUUID()}`);
        await mkdir(join(staging, "sources"), { recursive: true, mode: 0o700 });
        try {
          const localize = this.localizer(staging, input);
          const write = (file: string, value: unknown) =>
            writeFile(
              join(staging, file),
              typeof value === "string"
                ? value
                : JSON.stringify(value, null, 2),
              { mode: 0o600 },
            );
          const markdown = await localize(input.markdown);
          await write("result.md", markdown);
          if (published) {
            // A moved Markdown file can be restored only from the exact committed bytes.
            if (digest(markdown) !== published.sha256) return;
            await copyFile(
              join(staging, "result.md"),
              path,
              constants.COPYFILE_EXCL,
            );
          } else {
            await write("input.json", input.input);
            for (const source of input.sources)
              await write(
                `sources/${source.name}.md`,
                rebaseLinks(await localize(source.markdown), "../"),
              );
            published = {
              runId,
              admittedAt: input.admittedAt,
              publishedAt: new Date().toISOString(),
              resultPath: path,
              sha256: digest(markdown),
            };
            await write("manifest.json", {
              version: 1,
              kind,
              ...published,
              status: input.status,
              ...(kind === "reading"
                ? await this.evidence(staging, runId, input)
                : {}),
            });
            await renameWithRetry(staging, destination);
          }
        } finally {
          await rm(staging, { recursive: true, force: true });
        }
      }
      const index = join(parent, "latest.json");
      const current = join(parent, "latest.md");
      const latest = await stamp(index);
      if (
        latest === undefined ||
        (latest &&
          (order(published) > order(latest) ||
            (order(published) === order(latest) &&
              (published.resultPath !== path || !existsSync(current)))))
      ) {
        const body =
          `<!-- Canonical result: ${path} -->\n\n` +
          (await readFile(path, "utf8"));
        await writePrivateFile(current, rebaseLinks(body, `${runId}/`));
        await writePrivateJson(index, {
          admittedAt: published.admittedAt,
          publishedAt: published.publishedAt,
          runId,
        });
      }
      return path;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}
