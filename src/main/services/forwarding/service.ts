import { materialReadingSkill } from "../../../platforms/browser/reading-guides";
import { bodyVersion, projectContent } from "../list-body";
import {
  readingDiagnostic,
  diagnoseReadingError,
  materialDiagnostic,
  sourceReadingDiagnostic,
  type ReadingDiagnostic,
} from "../../../shared/reading-diagnostics";
import { readingDiagnosticMessage } from "../../../shared/reading-diagnostic-messages";
import { youtubeVideo, redditPost } from "../../../shared/source-profiles";
import type { BotForwardingSubmission } from "../../../shared/bot-contracts";
import type { ExecutionGate } from "../execution-gate";
import {
  readingMaterialsSchema,
  readingMaterialSchema,
  type ReadingMaterial,
} from "../../../shared/reading-contracts";
import type { Language } from "../../../shared/language";
import { localizedText } from "../../../shared/language";
import { randomUUID } from "node:crypto";
import {
  forwardingInputSchema,
  xhsNoteUrlSchema,
} from "../../../shared/source-contracts";
import type { ModelExecutionConfig } from "../../../shared/model-contracts";
import type {
  ReadingTaskView,
  ForwardingTaskSummary,
  ForwardingTaskDetail,
} from "../../../shared/forwarding-view-contracts";
export type {
  ForwardingTaskSummary,
  ForwardingTaskDetail,
} from "../../../shared/forwarding-view-contracts";
import { forwardingJobEventSchema } from "../../../worker/jobs/forwarding/contracts";
import {
  addForwardingActivity,
  ForwardingStore,
  type ForwardingTaskRecord,
} from "./store";

type Lease = {
  config: ModelExecutionConfig;
  generation?: number;
  release(): Promise<void>;
};

export interface ForwardingWorkerHandle {
  postMessage(value: unknown): void;
  on(event: "message", listener: (value: unknown) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  kill(): unknown;
}

export interface ForwardingServiceDependencies {
  executionGate?: ExecutionGate;
  traceRoot?: string;
  collectMaterials?: (
    taskId: string,
    url: string,
    config: ModelExecutionConfig,
    signal: AbortSignal,
    onProgress?: (
      materials: ReadingMaterial[],
      changedId?: string,
    ) => Promise<void>,
    includeReferences?: boolean,
    accessToken?: string,
    attemptId?: string,
  ) => Promise<ReadingMaterial[]>;
  language?: () => Language;
  publish?: (detail: ForwardingTaskDetail, history?: "restore") => Promise<unknown>;
  store: ForwardingStore;
  acquire(): Promise<Lease>;
  spawn(config?: ModelExecutionConfig): ForwardingWorkerHandle;
  changed(): void;
  protectSensitive(value: string): Promise<string>;
  revealSensitive(value: string): Promise<string>;
}

export interface ForwardingTelegramSubmission {
  taskId: string;
  resultId: string;
  sourceUrl: string;
  entry: "telegram";
  telegramMessageKey: string;
  xhsAccessToken?: string;
}

interface ActiveEntry {
  releaseExecution?: () => void;
  taskId: string;
  controller: AbortController;
  cleanup?: Promise<void>;
  worker?: ForwardingWorkerHandle;
  timer?: NodeJS.Timeout;
  lease?: Lease;
  chain: Promise<void>;
  preparing: Promise<void>;
}

const knownStage = (phase: ForwardingTaskRecord["phase"]) =>
  phase === "翻译材料"
    ? "translation"
    : phase === "生成摘要"
      ? "summary"
      : "source";

function now() {
  return new Date().toISOString();
}

function sameJson(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sourceContent(material: ReadingMaterial) {
  const source = material.source;
  return source && {
    title: material.title,
    readingSkill: materialReadingSkill(source),
    markdown: source.markdown,
    segments: source.evidence?.segments,
    contentBlocks: source.contentBlocks,
    images: source.images.map(({ imageId, url, alt, recognizedText }) => ({ imageId, url, alt, recognizedText })),
  };
}

function sourceRegressed(saved: ReadingMaterial, refreshed: ReadingMaterial) {
  if (!saved.source || !refreshed.source || !sourceReadingDiagnostic(refreshed)) return false;
  const before = saved.source, after = refreshed.source;
  const body = (source: typeof before) => source.markdown ?? source.contentBlocks
    .map((block) => block.type === "image" ? "" : block.text).join("\n\n");
  return (
    (before.evidence?.segments.length ?? 0) > (after.evidence?.segments.length ?? 0) ||
    before.images.some((image) => !after.images.some((next) => next.url === image.url || next.imageId === image.imageId)) ||
    body(before).length > body(after).length
  );
}

function withoutSecret(task: ForwardingTaskRecord) {
  const { xhsAccessTokenCiphertext: _secret, ...safe } = task;
  return safe;
}

function normalizeInput(rawUrl: string) {
  const parsed = forwardingInputSchema.parse(rawUrl);
  const note = xhsNoteUrlSchema.safeParse(parsed);
  if (note.success)
    return {
      sourceUrl: note.data,
      xhsAccessToken:
        new URL(parsed).searchParams.get("xsec_token") ?? undefined,
    };
  return {
    sourceUrl: youtubeVideo(parsed)?.url ?? redditPost(parsed)?.url ?? parsed,
    xhsAccessToken: undefined,
  };
}

function interrupt(task: ForwardingTaskRecord, message: string) {
  if (task.state !== "running") return;
  const stage = knownStage(task.phase);
  task.state = "failed";
  task.phase = "上次解析中断";
  task.finishedAt = now();
  task.failureStage = stage;
  task.diagnostic = readingDiagnostic(
    task.source ? "processing_failed" : "unknown",
    stage,
    undefined,
    !!task.source,
  );
  task.message = message;
  addForwardingActivity(task, {
    kind: "recovered",
    summary: message,
    occurredAt: task.finishedAt,
  });
}

export class ForwardingPipelineService {
  private readonly session = randomUUID();
  private drainedWorkers = new WeakSet<ForwardingWorkerHandle>();
  private active = new Map<string, ActiveEntry>();
  private closed = false;
  private pumping = false;
  private maxActive = 2;

  constructor(private readonly dependencies: ForwardingServiceDependencies) {
    dependencies.executionGate?.subscribe(() => {
      if (!dependencies.executionGate?.paused && !this.closed)
        queueMicrotask(() => this.schedulePump());
    });
  }

  async recover() {
    const needsCommit = this.dependencies.store.snapshot(({ tasks }) =>
      !tasks.length || tasks.some(task => task.state === "running" ||
        (task.state === "completed" && task.materials?.some(sourceReadingDiagnostic))),
    );
    if (needsCommit) await this.dependencies.store.update((state) => {
      for (const task of state.tasks) {
        interrupt(task, "应用关闭时任务中断，已保存内容可阅读");
        if (task.state === "completed") {
          const material = task.materials?.find(sourceReadingDiagnostic);
          if (!material) continue;
          for (const saved of task.materials ?? []) {
            const diagnostic = sourceReadingDiagnostic(saved);
            if (diagnostic) {
              saved.state = "partial";
              saved.issue ??= readingDiagnosticMessage(diagnostic, task.outputLanguage ?? "zh-CN");
            }
          }
          if (task.report) task.report.materials = structuredClone(task.materials!);
          task.state = "failed";
          task.phase = "解析失败";
          task.failureStage = "source";
          task.diagnostic = sourceReadingDiagnostic(material);
          task.message = (
            material.issue ??
            readingDiagnosticMessage(task.diagnostic!, task.outputLanguage ?? "zh-CN")
          ).slice(0, 500);
          task.attemptStartedAt ??= task.createdAt;
          task.attemptId = randomUUID();
          addForwardingActivity(task, { kind: "recovered", summary: task.message });
        }
      }
    });
    if (this.dependencies.publish) {
      for (const task of this.dependencies.store.snapshot(({ tasks }) =>
        tasks.filter((t) => t.finishedAt),
      ))
        await this.dependencies.publish(this.detail(task), "restore");
    }
    this.dependencies.changed();
    this.schedulePump();
  }

  submit(sourceUrl: string, identity?: { taskId: string; resultId: string }) {
    return this.enqueue({
      taskId: identity?.taskId ?? randomUUID(),
      resultId: identity?.resultId ?? randomUUID(),
      sourceUrl,
      entry: "app",
    });
  }

  submitBot(input: BotForwardingSubmission) {
    return this.enqueue({ ...input, entry: "bot" });
  }

  submitTelegram(input: ForwardingTelegramSubmission) {
    return this.enqueue(input);
  }

  private async enqueue(
    input: ForwardingTaskRecord["target"] & {
      taskId: string;
      resultId: string;
      xhsAccessToken?: string;
    },
  ) {
    if (this.closed) throw new Error("转发服务已关闭");
    const { taskId, resultId, entry, origin, telegramMessageKey } = input;
    const normalized = normalizeInput(input.sourceUrl);
    const sourceUrl = normalized.sourceUrl;
    const token = input.xhsAccessToken ?? normalized.xhsAccessToken;
    const needsToken = (task: ForwardingTaskRecord) => {
      const target = task.target;
      if (
        task.resultId !== resultId ||
        target.entry !== entry ||
        target.sourceUrl !== sourceUrl ||
        target.telegramMessageKey !== telegramMessageKey ||
        target.origin?.channel !== origin?.channel ||
        target.origin?.accountId !== origin?.accountId ||
        target.origin?.messageKey !== origin?.messageKey
      )
        throw new Error("转发任务身份冲突");
      return token && !task.xhsAccessTokenCiphertext && !task.source && task.state !== "completed";
    };
    const alreadySubmitted = this.dependencies.store.snapshot(({ tasks }) => {
      const existing = tasks.find((task) => task.taskId === taskId);
      return existing && !needsToken(existing);
    });
    if (alreadySubmitted) {
      this.schedulePump();
      return taskId;
    }
    const xhsAccessTokenCiphertext = token
      ? await this.dependencies.protectSensitive(token)
      : undefined;
    const createdAt = now();
    await this.dependencies.store.update((state) => {
      // Recheck in the commit queue. A concurrent delivery may have won the race.
      const previous = state.tasks.find((task) => task.taskId === taskId);
      if (previous) {
        if (needsToken(previous)) previous.xhsAccessTokenCiphertext = xhsAccessTokenCiphertext;
        return;
      }
      const task: ForwardingTaskRecord = {
        taskId,
        materialId: randomUUID(),
        resultId,
        target: {
          sourceUrl,
          entry,
          ...(origin ? { origin } : {}),
          ...(telegramMessageKey ? { telegramMessageKey } : {}),
        },
        state: "queued",
        phase: "等待处理",
        outputLanguage: this.dependencies.language?.() ?? "zh-CN",
        activities: [],
        ...(xhsAccessTokenCiphertext ? { xhsAccessTokenCiphertext } : {}),
        createdAt,
        updatedAt: createdAt,
      };
      addForwardingActivity(task, {
        kind: "received",
        summary:
          input.entry === "telegram"
            ? "Telegram 单链接已收取并加入转发队列"
            : input.entry === "bot"
              ? "机器人链接已收取并加入解析队列"
              : "应用内链接已加入转发队列",
        occurredAt: createdAt,
      });
      state.tasks.push(task);
    });
    this.dependencies.changed();
    this.schedulePump();
    return input.taskId;
  }

  async retry(taskId: string) {
    if (this.closed) throw new Error("转发服务已关闭");
    await this.dependencies.store.update((state) => {
      const task = state.tasks.find((item) => item.taskId === taskId);
      if (!task) throw new Error("转发任务不存在");
      if (
        task.state !== "failed" &&
        task.state !== "cancelled" &&
        !(
          task.state === "completed" &&
          task.materials?.some((m) => m.state !== "completed" || sourceReadingDiagnostic(m))
        )
      )
        throw new Error("当前任务已完成");
      task.attemptId = randomUUID();
      task.attemptStartedAt = now();
      task.report = undefined;
      task.state = "queued";
      task.phase = "等待处理";
      task.message = undefined;
      task.failureStage = undefined;
      task.diagnostic = undefined;
      task.finishedAt = undefined;
      addForwardingActivity(task, {
        kind: "phase",
        summary: "任务已重试，继续使用已保存的阶段结果",
      });
    });
    this.dependencies.changed();
    this.schedulePump();
  }

  async cancel(taskId: string) {
    const entry = this.active.get(taskId);
    entry?.controller.abort();
    let changed = false;
    try {
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((item) => item.taskId === taskId);
        if (task && ["queued", "running"].includes(task.state)) {
          task.state = "cancelled";
          task.phase = "已取消";
          task.finishedAt = now();
          addForwardingActivity(task, {
            kind: "cancelled",
            summary: "转发任务已取消",
            occurredAt: task.finishedAt,
          });
          task.message = undefined;
          changed = true;
        }
      });
    } finally {
      if (entry) await this.finish(entry, "cancel");
    }
    if (changed) {
      await this.dependencies.publish?.(this.read(taskId));
      this.dependencies.changed();
    }
    this.schedulePump();
  }

  readingTasks(known: Set<string>, hidden: (id: string) => boolean): ReadingTaskView[] {
    return this.dependencies.store.snapshot(({ tasks }) =>
      tasks
        .filter((task) => !hidden(task.materialId))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((task) => {
          const {
            taskId,
            materialId,
            state,
            phase,
            message,
            createdAt,
            finishedAt,
            target,
            report,
          } = task;
          const version =
            finishedAt && state !== "running" && state !== "queued"
              ? bodyVersion(
                  this.session,
                  taskId,
                  materialId,
                  task.attemptId ?? task.resultId,
                  state,
                  task.updatedAt,
                )
              : undefined;
          const source = report?.source ?? task.source;
          return {
            taskId,
            materialId,
            state,
            phase,
            message,
            createdAt,
            finishedAt,
            sourceUrl: target.sourceUrl,
            ...projectContent(known, version, {
              hasReport: !!report,
              outputLanguage: task.outputLanguage,
              materials: report?.materials ?? task.materials,
              title: source?.title,
              platform: source?.platform,
              sourceIdentity: source?.sourceIdentity,
            }),
          };
        }),
    );
  }

  list(): ForwardingTaskSummary[] {
    return this.dependencies.store.snapshot(({ tasks }) =>
      tasks
        .map((task) => ({
          taskId: task.taskId,
          materialId: task.materialId,
          resultId: task.resultId,
          target: task.target,
          state: task.state,
          phase: task.phase,
          progress: {
            evaluated:
              task.materials?.filter((m) => m.state === "completed" && !sourceReadingDiagnostic(m))
                .length ?? 0,
            total: task.materials?.length ?? 0,
          },
          hasSource: !!task.source,
          hasReport: !!task.report,
          reportTitle: task.report?.source.title,
          failureStage: task.failureStage,
          hasMaterials: Boolean(task.materials?.length),
          activities: task.activities.slice(-10),
          createdAt: task.createdAt,
          ...(task.finishedAt ? { finishedAt: task.finishedAt } : {}),
          updatedAt: task.updatedAt,
          ...(task.message ? { message: task.message } : {}),
          ...(task.diagnostic ? { diagnostic: task.diagnostic } : {}),
        }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );
  }

  read(taskId: string): ForwardingTaskDetail {
    const task = this.dependencies.store.task(taskId);
    if (!task) throw new Error("转发任务不存在");
    return this.detail(task);
  }

  private detail(task: ForwardingTaskRecord): ForwardingTaskDetail {
    return {
      task: withoutSecret(task),
      partial: {
        ...(task.materials ? { materials: task.materials } : {}),
        ...(task.source ? { source: task.source } : {}),
      },
    };
  }

  private schedulePump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (
        !this.closed &&
        !this.dependencies.executionGate?.paused &&
        this.active.size < this.maxActive
      ) {
        const task = this.dependencies.store.snapshot(({ tasks }) => {
          const item = tasks.find(
            (task) => task.state === "queued" && !this.active.has(task.taskId),
          );
          return item && { taskId: item.taskId, label: item.target.sourceUrl };
        });
        if (!task) break;
        const releaseExecution = this.dependencies.executionGate?.tryEnter({
          id: task.taskId,
          kind: "parsing",
          label: task.label,
        });
        if (this.dependencies.executionGate && !releaseExecution) break;
        const entry: ActiveEntry = {
          taskId: task.taskId,
          controller: new AbortController(),
          releaseExecution,
          chain: Promise.resolve(),
          preparing: Promise.resolve(),
        };
        this.active.set(task.taskId, entry);
        entry.preparing = this.prepare(task.taskId, entry);
        void entry.preparing.catch(() => {});
      }
    } finally {
      this.pumping = false;
    }
  }

  private current(entry: ActiveEntry) {
    return (
      !this.closed && !entry.controller.signal.aborted && this.active.get(entry.taskId) === entry
    );
  }

  private async prepare(taskId: string, entry: ActiveEntry) {
    let stage: "source" | "translation" | "summary" = "source";
    let browserReading = false;
    try {
      entry.lease = await this.dependencies.acquire();
      const task = this.dependencies.store.task(taskId);
      if (!this.current(entry)) return;
      if (!task || task.state !== "queued") return this.finish(entry, "error");
      const needsSource =
        !task.materials ||
        task.materials.some((material) => !material.source || sourceReadingDiagnostic(material));
      stage = needsSource ? "source" : "translation";
      let admitted = false;
      await this.dependencies.store.update((state) => {
        const current = state.tasks.find((item) => item.taskId === taskId);
        if (!current || current.state !== "queued") return;
        admitted = true;
        current.state = "running";
        current.phase = needsSource ? "读取来源" : "翻译材料";
        addForwardingActivity(current, {
          kind: "phase",
          summary: current.phase === "读取来源" ? "开始读取来源内容" : "开始翻译材料",
        });
      });
      if (!this.current(entry)) return;
      if (!admitted) return this.finish(entry, "error");
      if (this.dependencies.collectMaterials) {
        browserReading = true;
        if (!task.materials || (task.materials.length === 1 && !task.materials[0].source)) {
          const materials = await this.dependencies.collectMaterials(
            taskId,
            task.target.sourceUrl,
            entry.lease.config,
            entry.controller.signal,
            async (materials, changedId) => {
              if (!this.current(entry)) return;
              await this.receive(
                entry,
                changedId
                  ? {
                      type: "material",
                      taskId,
                      resultId: task.resultId,
                      material: materials.find((m) => m.id === changedId)!,
                    }
                  : {
                      type: "materials",
                      taskId,
                      resultId: task.resultId,
                      materials,
                    },
              );
            },
            true,
            task.xhsAccessTokenCiphertext
              ? await this.dependencies.revealSensitive(task.xhsAccessTokenCiphertext)
              : undefined,
            task.attemptId ?? task.resultId,
          );
          if (!this.current(entry)) return;
          if (!this.dependencies.store.task(taskId)?.materials)
            await this.receive(entry, {
              type: "materials",
              taskId,
              resultId: task.resultId,
              materials,
            });
          task.materials = materials;
          task.source = materials[0].source;
        } else {
          for (const material of task.materials.filter(
            (m) => !m.source || sourceReadingDiagnostic(m),
          )) {
            if (!this.current(entry)) return;
            try {
              const collected = readingMaterialsSchema.parse(
                await this.dependencies.collectMaterials(
                  taskId,
                  material.url,
                  entry.lease.config,
                  entry.controller.signal,
                  undefined,
                  false,
                  material.role === "main" && task.xhsAccessTokenCiphertext
                    ? await this.dependencies.revealSensitive(task.xhsAccessTokenCiphertext)
                    : undefined,
                  task.attemptId ?? task.resultId,
                ),
              );
              if (!this.current(entry)) return;
              const refreshed = collected[0];
              if (refreshed.url !== material.url)
                throw new Error("Collected source identity mismatch");
              if (refreshed.source && !sourceRegressed(material, refreshed)) {
                const changed = !sameJson(sourceContent(material), sourceContent(refreshed));
                material.source = refreshed.source;
                material.title = refreshed.title;
                material.state = "pending";
                material.issue = refreshed.issue;
                material.diagnostic = refreshed.diagnostic;
                if (changed) {
                  material.chunks = [];
                  material.summary = "";
                }
              } else {
                material.diagnostic =
                  refreshed.diagnostic ?? readingDiagnostic("capture_incomplete", "source");
                material.issue =
                  refreshed.issue ??
                  readingDiagnosticMessage(material.diagnostic, task.outputLanguage ?? "zh-CN");
                material.state = material.source ? "partial" : "failed";
              }
              await this.saveRecollectedMaterial(taskId, entry, material);
            } catch (error) {
              if (entry.controller.signal.aborted) throw error;
              material.diagnostic = diagnoseReadingError(error, "source");
              material.issue = readingDiagnosticMessage(
                material.diagnostic,
                task.outputLanguage ?? "zh-CN",
              );
              material.state = material.source ? "partial" : "failed";
              await this.saveRecollectedMaterial(taskId, entry, material);
            }
          }
          task.source = task.materials[0].source;
        }
      }
      browserReading = false;
      stage = "translation";
      if (!this.current(entry)) return;
      const worker = (entry.worker = this.dependencies.spawn(entry.lease.config));
      worker.on("message", (raw) => {
        if ((raw as { type?: string })?.type === "logs_saved") {
          this.drainedWorkers.add(worker);
          return;
        }
        entry.chain = entry.chain
          .then(() => this.receive(entry, raw))
          .catch(() => this.failTask(entry, "summary", "转发结果校验未通过"));
      });
      const failWorker = (message: string) => {
        if (!this.current(entry)) return;
        const current = this.dependencies.store.task(taskId);
        return this.failTask(entry, current ? knownStage(current.phase) : stage, message);
      };
      worker.on("exit", () => {
        this.drainedWorkers.add(worker);
        entry.chain = entry.chain
          .then(() => failWorker("工作进程意外退出，已保存内容可阅读"))
          .catch(() => {});
      });
      entry.timer = setTimeout(() => {
        void failWorker("转发任务超时，已保存内容可阅读");
      }, 600_000);
      const command = {
        ...(this.dependencies.traceRoot ? { traceRoot: this.dependencies.traceRoot } : {}),
        taskId: task.taskId,
        resultId: task.resultId,
        sourceUrl: task.target.sourceUrl,
        outputLanguage: task.outputLanguage ?? "zh-CN",
        resume: {
          ...(task.materials ? { materials: task.materials } : {}),
        },
        config: entry.lease.config,
      };
      worker.postMessage(command);
      command.config.credential = "";
      this.dependencies.changed();
    } catch (error) {
      const current = this.dependencies.store.task(taskId);
      const failureStage = browserReading ? "source" : stage === "source" ? "translation" : stage;
      const diagnostic = !entry.lease
        ? readingDiagnostic("model_not_ready", "readiness")
        : diagnoseReadingError(error, failureStage, !!current?.source);
      await this.failTask(
        entry,
        failureStage,
        readingDiagnosticMessage(
          diagnostic,
          current?.outputLanguage ?? this.dependencies.language?.() ?? "zh-CN",
        ),
        diagnostic,
      );
    }
  }

  private async saveRecollectedMaterial(
    taskId: string,
    entry: ActiveEntry,
    material: ReadingMaterial,
  ) {
    if (!this.current(entry)) return;
    const parsed = readingMaterialSchema.parse(material);
    await this.dependencies.store.update((state) => {
      const task = state.tasks.find((item) => item.taskId === taskId);
      if (!task || task.state !== "running" || !this.current(entry)) return;
      const index = task.materials?.findIndex((item) => item.id === parsed.id) ?? -1;
      if (
        index < 0 ||
        task.materials![index].url !== parsed.url ||
        task.materials![index].role !== parsed.role
      )
        throw new Error("Collected material identity mismatch");
      task.materials![index] = parsed;
      if (index === 0) task.source = parsed.source;
      task.phase = "读取来源";
      addForwardingActivity(task, {
        kind: "source_saved",
        summary: `${parsed.title}：${parsed.chunks.filter((chunk) => chunk.complete).length}/${parsed.chunks.length} 段已处理`,
      });
    });
    this.dependencies.changed();
  }

  private async receive(entry: ActiveEntry, raw: unknown) {
    if (!this.current(entry)) return;
    const { taskId } = entry;
    const parsed = forwardingJobEventSchema.safeParse(raw);
    if (!parsed.success || parsed.data.taskId !== taskId) {
      await this.failTask(entry, "summary", "工作进程返回了无效结果");
      return;
    }
    const event = parsed.data;
    const snapshotTask = this.dependencies.store.task(taskId);
    if (!snapshotTask || snapshotTask.state !== "running") return;
    if ("resultId" in event && event.resultId !== snapshotTask.resultId) {
      await this.failTask(entry, "summary", "工作进程返回了不匹配的结果身份");
      return;
    }
    if (event.type === "materials" || event.type === "material") {
      entry.timer?.refresh();
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((t) => t.taskId === taskId)!;
        if (event.type === "materials") {
          if (
            (task.materials &&
              (task.materials.length !== 1 ||
                task.materials[0].source ||
                task.materials[0].chunks.length)) ||
            event.materials[0].url !== task.target.sourceUrl
          )
            throw new Error("Material identity mismatch");
          task.materials = readingMaterialsSchema.parse(event.materials);
          task.source = task.materials[0].source;
        } else {
          const index = task.materials?.findIndex((m) => m.id === event.material.id) ?? -1;
          if (
            index < 0 ||
            task.materials![index].url !== event.material.url ||
            task.materials![index].role !== event.material.role
          )
            throw new Error("Material identity mismatch");
          const saved = task.materials![index];
          if (saved.source && !sameJson(saved.source, event.material.source))
            throw new Error("Saved source changed");
          if (saved.chunks.some((c, i) => c.complete && !sameJson(c, event.material.chunks[i])))
            throw new Error("Completed translation changed");
          task.materials![index] = readingMaterialSchema.parse(event.material);
          if (index === 0) task.source = event.material.source;
        }
        task.phase =
          event.type === "materials" ||
          (event.material.chunks.length === 0 && event.material.state !== "processing")
            ? "读取来源"
            : "翻译材料";
        addForwardingActivity(task, {
          kind: "source_saved",
          summary:
            event.type === "materials"
              ? `已保存 ${task.materials!.length} 份材料`
              : `${event.material.title}：${event.material.chunks.filter((c) => c.complete).length}/${event.material.chunks.length} 段已处理`,
        });
      });
      this.dependencies.changed();
      return;
    }
    if (event.type === "execution") {
      if (event.execution.taskId !== taskId) {
        await this.failTask(entry, "source", "工作进程返回了不匹配的执行身份");
        return;
      }
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((item) => item.taskId === taskId);
        if (task) task.executionAttempts = [...(task.executionAttempts ?? []), event.execution];
      });
      return;
    }
    if (event.type === "model_attempt") {
      const material = snapshotTask.materials?.find((m) => m.id === event.materialId);
      if (!material || event.attempt > event.total)
        throw new Error("Model attempt identity mismatch");
      entry.timer?.refresh();
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((item) => item.taskId === taskId)!;
        const stage = localizedText(
          task.outputLanguage,
          event.stage === "translation" ? "翻译" : "摘要",
          event.stage === "translation" ? "Translation" : "Introduction",
        );
        const diagnostic = [
          event.failureCode,
          event.diagnostic?.httpStatus ? `HTTP ${event.diagnostic.httpStatus}` : undefined,
          event.diagnostic?.transportCode,
          event.diagnostic?.providerCode,
        ]
          .filter(Boolean)
          .join(" / ");
        const status = localizedText(
          task.outputLanguage,
          event.outcome === "retrying"
            ? "连接暂时失败，准备自动重试"
            : event.outcome === "failed"
              ? "调用失败"
              : event.outcome === "completed"
                ? "调用完成"
                : "开始调用",
          event.outcome === "retrying"
            ? "Temporary failure; preparing automatic retry"
            : event.outcome === "failed"
              ? "Request failed"
              : event.outcome === "completed"
                ? "Request completed"
                : "Request started",
        );
        addForwardingActivity(task, {
          kind: event.outcome === "retrying" ? "model_recovery" : "model_attempt",
          summary:
            `${stage} · ${material.title}: ${event.attempt}/${event.total} · ${status}${diagnostic ? ` (${diagnostic})` : ""}`.slice(
              0,
              500,
            ),
        });
      });
      this.dependencies.changed();
      return;
    }
    if (event.type === "failed") {
      await this.failTask(entry, event.stage, event.message, event.readingDiagnostic);
      return;
    }
    if (event.type === "phase") {
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((item) => item.taskId === taskId);
        if (!task || task.state !== "running") return;
        if (task.phase !== event.phase) {
          task.phase = event.phase;
          addForwardingActivity(task, {
            kind: "phase",
            summary:
              event.phase === "翻译材料"
                ? "开始翻译材料"
                : event.phase === "生成摘要"
                  ? "开始生成材料摘要"
                  : "开始读取来源内容",
          });
        }
      });
      this.dependencies.changed();
      return;
    }
    if (event.type === "result") {
      if (
        !sameJson(event.draft.source, snapshotTask.source) ||
        !sameJson(event.draft.materials, snapshotTask.materials) ||
        event.draft.outputLanguage !== snapshotTask.outputLanguage
      )
        throw new Error("Reading result differs from saved materials");
      const incomplete = snapshotTask.materials!.filter(
        (m) => m.state !== "completed" || sourceReadingDiagnostic(m),
      );
      if (event.failure && !incomplete.some((m) => m.id === event.failure!.materialId))
        throw new Error("Reading failure differs from saved materials");
      await this.dependencies.store.update((state) => {
        const task = state.tasks.find((t) => t.taskId === taskId)!;
        task.report = event.draft;
        task.state = incomplete.length ? "failed" : "completed";
        task.phase = incomplete.length ? "解析失败" : "已保存";
        task.finishedAt = now();
        const failed = incomplete[0];
        task.failureStage =
          event.failure?.stage ??
          (failed
            ? !failed.source || sourceReadingDiagnostic(failed)
              ? "source"
              : failed.chunks.some((c) => !c.complete)
                ? "translation"
                : "summary"
            : undefined);
        task.diagnostic = incomplete.length
          ? (event.failure?.readingDiagnostic ?? materialDiagnostic(failed))
          : undefined;
        task.message = incomplete.length
          ? (event.failure?.message ??
            failed.issue?.slice(0, 500) ??
            localizedText(
              task.outputLanguage,
              "材料处理未完成；已保存内容可阅读",
              "Material processing is incomplete; saved content remains available",
            ))
          : undefined;
        addForwardingActivity(task, {
          kind: incomplete.length ? "failed" : "completed",
          summary:
            task.message ??
            localizedText(task.outputLanguage, "阅读材料已保存", "Reading material saved"),
          occurredAt: task.finishedAt,
        });
      });
      await this.dependencies.publish?.(this.read(taskId));
      this.dependencies.changed();
      if (this.current(entry)) await this.finish(entry, "complete");
      return;
    }
  }

  private async failTask(
    entry: ActiveEntry,
    stage: "source" | "translation" | "summary",
    message: string,
    diagnostic?: ReadingDiagnostic,
  ) {
    if (!this.current(entry)) return;
    const { taskId } = entry;
    let changed = false;
    await this.dependencies.store.update((state) => {
      const task = state.tasks.find((item) => item.taskId === taskId);
      if (!task || !["queued", "running"].includes(task.state)) return;
      task.state = "failed";
      task.phase = "解析失败";
      task.finishedAt = now();
      task.failureStage = stage;
      task.message = message.slice(0, 500);
      task.diagnostic =
        diagnostic ??
        readingDiagnostic(
          task.source ? "processing_failed" : "unknown",
          stage,
          undefined,
          !!task.source,
        );
      if (task.materials) {
        const material = task.materials.find((item) => item.state !== "completed");
        if (material && !material.diagnostic) {
          material.diagnostic = task.diagnostic;
          material.issue ??= task.message;
        }
      }
      addForwardingActivity(task, {
        kind: "failed",
        summary: task.message,
        occurredAt: task.finishedAt,
      });
      changed = true;
    });
    if (this.current(entry)) await this.finish(entry, "error");
    if (changed) {
      await this.dependencies.publish?.(this.read(taskId));
      this.dependencies.changed();
    }
  }

  private async stopWorker(worker?: ForwardingWorkerHandle) {
    if (!worker) return;
    if (!this.dependencies.traceRoot || this.drainedWorkers.has(worker)) {
      worker.kill();
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        worker.kill();
        resolve();
      };
      const watchdog = setTimeout(finish, 35_000);
      worker.on("exit", finish);
      worker.on("message", (raw) => {
        if ((raw as { type?: string })?.type === "logs_saved") finish();
      });
      try {
        worker.postMessage({ type: "cancel" });
      } catch {
        finish();
      }
    });
  }

  // Stop and shutdown can overlap. Keep the slot occupied until the owner
  // has drained its worker and released the model exactly once.
  private finish(entry: ActiveEntry, mode: "cancel" | "error" | "complete") {
    return (entry.cleanup ??= (async () => {
      clearTimeout(entry.timer);
      entry.controller.abort();
      try {
        if (mode !== "complete" || this.dependencies.traceRoot) await this.stopWorker(entry.worker);
        if (mode === "cancel") await Promise.allSettled([entry.preparing, entry.chain]);
      } finally {
        try {
          await entry.lease?.release();
        } finally {
          if (this.active.get(entry.taskId) === entry) this.active.delete(entry.taskId);
          entry.releaseExecution?.();
          this.schedulePump();
        }
      }
    })());
  }

  async shutdown() {
    this.closed = true;
    const active = [...this.active.values()];
    await Promise.all(active.map((entry) => this.finish(entry, "cancel")));
    if (active.length) {
      const ids = new Set(active.map((entry) => entry.taskId));
      await this.dependencies.store.update(({ tasks }) => {
        for (const task of tasks)
          if (ids.has(task.taskId)) interrupt(task, "应用退出时任务中断；已保存阶段可用于重试");
      });
    }
    this.dependencies.changed();
  }
}
