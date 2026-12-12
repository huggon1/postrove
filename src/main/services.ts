import { BilibiliTranscriptReader } from "./services/bilibili-transcript";
import { VideoTranscriptReaders } from "./services/video-transcript";
import { XiaohongshuMediaReader } from "./services/xiaohongshu-media";
import { XiaohongshuVideoReader } from "./services/xiaohongshu-video";
import { SpeechService } from "./services/speech";
import { SpeechInstaller } from "./services/speech/installer";
import { VideoSpeechFallback } from "./services/video-speech";
import { capabilityChannels } from "../shared/capability-contracts";
import { chromeExecutable } from "./services/chrome-profiles";
import {
  ReadingFailure,
  readingDiagnostic,
} from "../shared/reading-diagnostics";
import { YoutubeTranscriptReader } from "./services/youtube-transcript";
import { FeishuService } from "./integrations/feishu/service";
import { FeishuAdapter } from "./integrations/feishu/adapter";
import { FeishuStore } from "./integrations/feishu/store";
import { FeishuCredentialStore } from "./integrations/feishu/credentials";
import { registerBotIpc, type BotManagement } from "./integrations/bots/ipc";
import type { BotChannel } from "../shared/bot-contracts";
import { feishuCredentialsSchema } from "../shared/feishu-contracts";
import { RecordDeletions } from "./services/record-deletions";
import {
  deletionChannels,
  recordRefSchema,
} from "../shared/deletion-contracts";
import { ExecutionGate } from "./services/execution-gate";
import { exportTaskPiLogs } from "./services/tasks/pi-log-export";
import { registerMaterialImages } from "./services/material-images";
import { createXhsAdapter } from "../platforms/adapters/xhs";
import { PlatformAccess } from "./services/platform-access";
import {
  searchSelectionSchema,
  startFocusSearchSchema,
  platformAccountActionSchema,
  type SearchReadiness,
  type SearchSection,
} from "../shared/focus-search-contracts";
import { FocusSearchStore } from "./storage/focus-search-store";
import { FocusSearchService } from "./services/focus-search/service";
import { registerPlatformIpc } from "./services/platform-ipc";
import { PlatformBrowser } from "./services/platform-browser";
import { BrowserAgent, type SearchProgress } from "./services/browser-agent";
import { searchChannels } from "../shared/ipc-contracts";
import { z } from "zod";
import { handle, requests, isMainFrame } from "./ipc";
import type { Language } from "../shared/language";
import { app, clipboard, safeStorage, shell, utilityProcess } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { modelChannels } from "../shared/ipc-contracts";
import { TaskStore } from "./storage/task-store";
import { ForwardingStore } from "./services/forwarding/store";
import { ForwardingPipelineService } from "./services/forwarding/service";
import { registerForwardingIpc } from "./services/forwarding/ipc";
import { TelegramStore } from "./integrations/telegram/store";
import { TelegramCredentialStore } from "./integrations/telegram/credential-store";
import { TelegramService } from "./integrations/telegram/service";
import { registerTelegramIpc } from "./integrations/telegram/ipc";
import { TaskService } from "./services/tasks/task-service";
import { registerTaskIpc } from "./services/tasks/task-ipc";
import { UnifiedTaskService } from "./services/tasks/unified-task-service";
import {
  createWorkerEnvironment,
  configureMainModelNetwork,
} from "./services/worker-environment";
import { ModelService, ModelSettingsError } from "./services/model-service";
import { legacySecretReader } from "./storage/legacy-secret";
import { ModelStore } from "./storage/model-store";
import {
  encodeLocalIntegrationSecret,
  migrateQueuedIntegrationSecrets,
  readLocalIntegrationSecret,
} from "./storage/local-integration-secret";
import { checkModel } from "./services/model-worker-client";

import { XhsAuth } from "./services/xhs-auth";
import { resolveRuntimeLayout } from "./services/runtime-layout";

import { AdvisorStore } from "./storage/advisor-store";
import { ContentService } from "./services/content-service";
import { ResultPublisher } from "./services/result-publisher";
import {
  advisorRoutes,
  advisorById,
  advisorIdSchema,
  allowsGuest,
  type AdvisorId,
  platformConnections,
  legacyAdvisor,
} from "../shared/advisor-contracts";
import { createHash } from "node:crypto";
import { loadPlatformSkill } from "../platforms/browser/skills";
import {
  browserSystem,
  searchCaptureInstruction,
  searchCitationInstruction,
} from "../platforms/browser/prompts";
import { Preferences } from "./runtime/preferences";
import { platformProfile } from "./runtime/platform-profile";
export async function initializeServices(
  changed: () => void,
  stage: (name: string) => void,
  profileMode: string,
  onLanguage: (language: Language) => void,
) {
  const executionGate = new ExecutionGate();
  const root = app.getPath("userData");
  const preferences = new Preferences(root, app.getPreferredSystemLanguages());
  await preferences.open();
  onLanguage(preferences.language);
  stage("runtime_layout");
  app.setName("Postrove");

  const testWorkerRoot =
    !app.isPackaged && profileMode === "test"
      ? process.env.POSTROVE_TEST_WORKERS
      : undefined;
  const runtimeLayout = resolveRuntimeLayout({
    packaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    cwd: process.cwd(),
  });
  const readLegacy = legacySecretReader(safeStorage);

  const restoreModelNetwork = configureMainModelNetwork();
  const models = new ModelService({
    root: join(root, "pi"),
    storage: new ModelStore(join(root, "model-connection.enc"), readLegacy),
    openLogin: (url) => shell.openExternal(url),
    check: checkModel,
    changed,
  });
  stage("model_connection");
  await models.open();

  const session = await platformProfile(root);
  const xhsAuth = new XhsAuth(
    session.reader,
    runtimeLayout.runtimeRoot,
    changed,
  );

  const browser = new PlatformBrowser(session.browser, changed, xhsAuth, {
    headless: () => !preferences.taskBrowserVisible,
    isolated: session.isolated,
  });
  const imageRoot = join(root, "material-images");
  registerMaterialImages(imageRoot);
  const contentService = new ContentService(
    () => models.acquire(),
    join(root, "browser-traces"),
  );
  const speech = new SpeechService({
    runtimeRoot: runtimeLayout.runtimeRoot,
    dataDir: root,
  });
  const speechFallback = new VideoSpeechFallback(
    runtimeLayout.runtimeRoot,
    speech,
  );
  const transcripts = new YoutubeTranscriptReader(
    runtimeLayout.runtimeRoot,
    join(root, "capture-evidence"),
    undefined,
    speechFallback,
  );
  const results = new ResultPublisher(
    join(root, "results"),
    imageRoot,
    transcripts.evidenceRoot,
  );
  const speechInstaller = new SpeechInstaller(speech.runtime, changed);
  const browserAgent = new BrowserAgent(
    browser,
    join(__dirname, "../worker/jobs/browser/worker-entry.mjs"),
    join(root, "browser-traces"),
    async (url, signal) => {
      if (!xhsAuth.installed())
        throw new ReadingFailure(
          readingDiagnostic("component_missing", "readiness"),
          "小红书组件不可用",
        );
      const source = await createXhsAdapter(await xhsAuth.connect(), {
        id: new URL(url).pathname.split("/").filter(Boolean).at(-1)!,
        token: new URL(url).searchParams.get("xsec_token") ?? "",
      }).read("enhanced-reading", url, signal);
      if (source.outcome !== "content")
        throw new ReadingFailure(
          source.diagnostic ?? readingDiagnostic("unknown", "source"),
          source.message,
        );
      const content = source.content;
      return {
        capture: content.contentBlocks
          .filter((b) => b.type !== "image")
          .map((b) => b.text)
          .join("\n\n"),
        markdown: content.contentBlocks
          .map((b) =>
            b.type === "image"
              ? `![image](<${content.images.find((i) => i.imageId === b.imageId)?.url}>)`
              : b.text,
          )
          .join("\n\n"),
        url,
        links: [],
        images: content.images,
      };
    },
    () => xhsAuth.installed(),
    (input, signal, config, taskId) =>
      contentService.execute(
        input,
        signal,
        { config, release: async () => {} },
        taskId,
      ),
    new VideoTranscriptReaders({
      youtube: transcripts,
      bilibili: new BilibiliTranscriptReader(
        runtimeLayout.runtimeRoot,
        transcripts.evidenceRoot,
        undefined,
        speechFallback,
      ),
      xiaohongshu: new XiaohongshuVideoReader(transcripts.evidenceRoot, {
        media: new XiaohongshuMediaReader(runtimeLayout.runtimeRoot),
        speech,
        acquire: ({ url, allowedHosts, headers, signal }) =>
          speech.acquireMedia({ url, allowedHosts, headers, signal }),
      }),
    }),
  );

  const platformAccess = new PlatformAccess(browserAgent, browser, imageRoot);

  const taskStore = new TaskStore(join(root, "tasks.json"));
  stage("tasks");
  await taskStore.open();
  const tasks = new TaskService(taskStore, changed);
  await tasks.recover();

  const forwardingStore = new ForwardingStore(join(root, "forwarding.json"));
  stage("forwarding_store");
  await migrateQueuedIntegrationSecrets(
    join(root, "forwarding.json"),
    "forwarding",
    readLegacy,
  );
  await forwardingStore.open();
  const forwarding = new ForwardingPipelineService({
    executionGate,
    traceRoot: join(root, "browser-traces"),
    language: () => preferences.resolvedReadingLanguage,
    publish: (detail) => results.publishReading(detail),
    store: forwardingStore,
    acquire: () => models.acquire(),
    spawn: (config) => {
      const worker = utilityProcess.fork(
        testWorkerRoot
          ? join(testWorkerRoot, "forwarding.mjs")
          : join(__dirname, "../worker/jobs/forwarding/worker-entry.mjs"),
        [],
        {
          stdio: "pipe",
          env: createWorkerEnvironment(
            process.env,
            runtimeLayout,
            undefined,
            config?.method === "pi" && config.useEnvironment,
          ),
        },
      );
      worker.stdout?.resume();
      worker.stderr?.resume();
      return worker;
    },
    changed,
    protectSensitive: async (value) => encodeLocalIntegrationSecret(value),
    revealSensitive: async (value) => readLocalIntegrationSecret(value),
    ...(profileMode === "test"
      ? {}
      : {
          collectMaterials: (
            taskId,
            url,
            config,
            signal,
            onProgress,
            includeReferences = true,
            accessToken,
            attemptId,
          ) =>
            platformAccess.collect(
              taskId,
              url,
              config,
              signal,
              includeReferences,
              onProgress,
              accessToken,
              attemptId,
            ),
        }),
  });
  stage("forwarding_recovery");
  await forwarding.recover();
  const taskView = new UnifiedTaskService(tasks, forwarding);

  const searchStore = new FocusSearchStore(join(root, "focus-search.json"));
  await searchStore.open();
  const advisorStore = new AdvisorStore(join(root, "advisors.json"));
  const usedAdvisors = new Set(
    searchStore
      .snapshot()
      .reports.flatMap((report) =>
        report.sections.map(
          (section) =>
            section.advisorId ??
            legacyAdvisor(section.platform, section.promptLanguage),
        ),
      ),
  );
  if ((await browser.status("x").catch(() => ({ signedIn: false }))).signedIn)
    usedAdvisors.add("x-grok-en");
  if (
    (await browser.status("xiaohongshu").catch(() => ({ signedIn: false })))
      .signedIn
  )
    usedAdvisors.add("xiaohongshu-diandian-zh");
  await advisorStore.open([...usedAdvisors]);
  const searchReadiness = async (
    ids: AdvisorId[],
  ): Promise<SearchReadiness> => {
    const selected = new Set(ids.map((id) => advisorById(id).connectionId));
    const blocked = await Promise.all(
      platformConnections
        .filter(({ id }) => selected.has(id) && !allowsGuest(id))
        .map(async ({ id, site }) =>
          (await browser.searchSignInRequired(site)) ? id : undefined,
        ),
    );
    return {
      modelAuthorization: models.currentAuthorizationIssue(),
      signInRequired: blocked.filter((id) => id !== undefined),
    };
  };
  let deletions: RecordDeletions;
  const search = new FocusSearchService(
    searchStore,
    tasks,
    forwarding,
    async () => {
      if (profileMode === "test" && process.env.POSTROVE_TEST_ENDPOINT)
        return {
          execute: async (
            section: SearchSection,
            signal: AbortSignal,
            _taskId: string,
            onProgress?: (progress: SearchProgress) => Promise<void>,
          ) => {
            const response = await fetch(
              `${process.env.POSTROVE_TEST_ENDPOINT}/search`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(section),
                signal,
              },
            );
            if (!response.ok) throw new Error("Fixture search failed");
            const result = (await response.json()) as {
              rawReply: string;
              candidates: SearchSection["candidates"];
              platformPrompt?: string;
              error?: string;
              citationExtraction?: SearchSection["citationExtraction"];
            };
            if (platformAccountActionSchema.safeParse(result.error).success)
              throw new Error(result.error);
            if (result.citationExtraction?.state === "running") {
              await onProgress?.(result);
              const sources = await fetch(
                `${process.env.POSTROVE_TEST_ENDPOINT}/search-sources`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(section),
                  signal,
                },
              );
              if (!sources.ok)
                throw new Error("Fixture source extraction failed");
              return { ...result, ...(await sources.json()) };
            }
            return result;
          },
          release: async () => {},
        };
      const lease = await models.acquire();
      const requireAuthorization = () => {
        if (
          models.currentAuthorizationIssue()?.connectionId ===
          lease.authorization.connectionId
        )
          throw new Error("model_auth");
      };
      return {
        modelAuthorization: lease.authorization,
        onModelAuthorizationFailure: () =>
          models.markAuthorizationFailed(lease.authorization),
        content: async (
          input: import("../shared/content-contracts").ContentRequest,
          signal: AbortSignal,
          runId: string,
        ) => {
          requireAuthorization();
          return contentService.execute(input, signal, lease, runId);
        },
        execute: async (
          section: SearchSection,
          signal: AbortSignal,
          taskId: string,
          onProgress?: (progress: SearchProgress) => Promise<void>,
        ) => {
          requireAuthorization();
          try {
            return await platformAccess.search(
              section,
              lease.config,
              signal,
              taskId,
              onProgress,
            );
          } catch (error) {
            if (
              !signal.aborted &&
              error instanceof ReadingFailure &&
              error.message === "login_required" &&
              error.diagnostic.code === "login_required" &&
              error.diagnostic.stage === "access"
            ) {
              const id =
                section.advisorId ??
                legacyAdvisor(section.platform, section.promptLanguage);
              const connection = platformConnections.find(
                (item) => item.id === advisorById(id).connectionId,
              )!;
              if (!allowsGuest(connection.id))
                browser.observeSearchLoginRequired(connection.site);
            }
            throw error;
          }
        },
        release: () => lease.release(),
      };
    },
    changed,
    {
      language: () => preferences.resolvedReadingLanguage,
      advisorIds: () => advisorStore.view().enabled,
      revisions: async (platform, routeId) => ({
        skillRevision:
          "sha256:" +
          createHash("sha256")
            .update(
              await loadPlatformSkill(
                advisorRoutes.find(
                  (route) =>
                    route.id === routeId ||
                    (!routeId && route.platform === platform),
                )!.skill,
                "search",
                routeId ?? platform,
              ),
            )
            .digest("hex"),
        promptRevision:
          "sha256:" +
          createHash("sha256")
            .update(
              browserSystem +
                searchCaptureInstruction("") +
                searchCitationInstruction(platform, "", ""),
            )
            .digest("hex"),
      }),
      publish: (report) => results.publishSearch(report),
      executionGate,
      isParsedDeleted: (taskId) => {
        return forwardingStore.snapshot(({ tasks }) =>
          tasks.some(
            (task) =>
              task.taskId === taskId &&
              deletions.hidden("parsed", task.materialId),
          ),
        );
      },
    },
  );
  deletions = new RecordDeletions(
    join(root, "record-deletions.json"),
    changed,
    (ref) => {
      let taskId: string | undefined;
      if (ref.kind === "task") taskId = ref.id;
      if (ref.kind === "search") taskId = search.findReport(ref.id)?.taskId;
      if (ref.kind === "parsed")
        taskId = forwarding.list().find((r) => r.materialId === ref.id)?.taskId;
      const task = taskView.snapshots().find((t) => t.taskId === taskId);
      return task
        ? {
            taskId: task.taskId,
            active: ["queued", "running", "awaiting_user"].includes(task.state),
          }
        : undefined;
    },
    async (taskId) => {
      const task = taskView.snapshots().find((t) => t.taskId === taskId);
      if (task?.kind === "focus_search") await search.cancel(taskId);
      else await forwarding.cancel(taskId);
    },
  );
  await deletions.open();
  await search.recover();

  const telegramStore = new TelegramStore(join(root, "telegram.json"));
  stage("telegram_store");
  await migrateQueuedIntegrationSecrets(
    join(root, "telegram.json"),
    "telegram",
    readLegacy,
  );
  await telegramStore.open();
  const telegramCredentials = new TelegramCredentialStore(
    join(root, "telegram-bot-token.enc"),
    readLegacy,
  );
  const telegram = new TelegramService(
    telegramStore,
    () => telegramCredentials.getBotToken(),
    telegramCredentials,
    {
      submit: async (request) => {
        await forwarding.submitTelegram(request);
      },
    },
    profileMode === "test" && process.env.POSTROVE_TEST_ENDPOINT
      ? (url, init) =>
          fetch(
            `${process.env.POSTROVE_TEST_ENDPOINT}/telegram/${String(url).split("/").at(-1)}`,
            init,
          )
      : fetch,
    changed,
  );
  stage("telegram_credentials");
  if (profileMode === "installed" && (await telegramCredentials.getBotToken()))
    await telegram.start();

  const feishuStore = new FeishuStore(join(root, "feishu.json"));
  const feishuCredentials = new FeishuCredentialStore(
    join(root, "feishu-credentials.json"),
  );
  await feishuStore.open();
  await feishuCredentials.open();
  const botFixtureEndpoint =
    !app.isPackaged && profileMode === "test"
      ? process.env.POSTROVE_TEST_ENDPOINT
      : undefined;
  const feishu = new FeishuService({
    channel: "feishu",
    store: feishuStore,
    credentials: feishuCredentials,
    adapter: (value) => new FeishuAdapter(value, botFixtureEndpoint),
    submit: async (request) => {
      await forwarding.submitBot(request);
    },
    protect: async (value) => encodeLocalIntegrationSecret(value),
    reveal: async (value) => readLocalIntegrationSecret(value),
    changed,
  });
  if (profileMode === "installed" && feishuCredentials.get())
    await feishu.start();

  stage("ipc_registration");
  const expected = pathToFileURL(
    join(__dirname, "../renderer/index.html"),
  ).href;
  stage("task_ipc");
  for (const [key, channel] of Object.entries(capabilityChannels))
    handle(channel, async (event, ...args: unknown[]) => {
      if (!isMainFrame(event, expected) || args.length)
        throw new Error("Invalid capability request");
      if (key === "speechView") return speechInstaller.view();
      if (key === "install") return speechInstaller.start();
      if (key === "cancel") return speechInstaller.cancel();
      if (key === "chrome")
        return shell.openExternal("https://www.google.com/chrome/");
      const [youtube, bili, installation] = await Promise.all([
        transcripts.available(),
        new BilibiliTranscriptReader(
          runtimeLayout.runtimeRoot,
          transcripts.evidenceRoot,
        ).available(),
        speechInstaller.view(),
      ]);
      return {
        model: !!models.view().current,
        chrome: !!chromeExecutable(),
        readers: { youtube, bilibili: bili, xiaohongshu: xhsAuth.installed() },
        speech: installation.readiness,
      };
    });
  registerTaskIpc(
    {
      snapshots: () => {
        const reading = forwarding.list();
        const sources = new Map(reading.map((task) => [task.taskId, task]));
        const reports = searchStore.snapshot(
          ({ reports }) =>
            new Map(
              reports.map(({ taskId, reportId, question }) => [
                taskId,
                { reportId, question },
              ]),
            ),
        );
        return taskView
          .snapshots(reading)
          .filter((t) => !deletions.hidden("task", t.taskId))
          .map((task) => {
            const report = reports.get(task.taskId);
            const parsed = sources.get(task.taskId);
            const resultDeleted = report
              ? deletions.hidden("search", report.reportId)
              : !!parsed && deletions.hidden("parsed", parsed.materialId);
            return {
              ...task,
              label:
                report?.question ??
                parsed?.reportTitle ??
                parsed?.target.sourceUrl ??
                task.label,
              result: resultDeleted ? undefined : task.result,
              resultDeleted,
            };
          });
      },
      activities: (taskId) =>
        deletions.hidden("task", taskId) ? [] : taskView.activities(taskId),
    },
    expected,
  );
  const idSchema = z.string().uuid();
  requests(
    expected,
    deletionChannels,
    {
      view: () => deletions.pending(),
      delete: (ref) => deletions.delete([recordRefSchema.parse(ref)]),
      undo: (id) => deletions.undo(idSchema.parse(id)),
      clearEnded: () =>
        deletions.delete(
          taskView
            .snapshots()
            .filter((t) =>
              ["completed", "failed", "cancelled"].includes(t.state),
            )
            .map((t) => ({ kind: "task" as const, id: t.taskId })),
        ),
    },
    {
      invalid: "Invalid record request",
      failed: (error) =>
        error instanceof Error ? error.message : "Record operation failed",
    },
  );
  stage("forwarding_ipc");
  registerForwardingIpc(forwarding, expected, (materialId) =>
    deletions.hidden("parsed", materialId),
  );
  stage("telegram_ipc");
  registerTelegramIpc(telegram, telegramCredentials, expected, changed);
  const botRegistry = new Map<BotChannel, BotManagement>([
    [
      "feishu",
      {
        status: () => feishu.status(),
        save: async (value) => {
          const credentials = feishuCredentialsSchema.parse(value);
          feishu.cancelRegistration();
          await feishu.save(credentials);
        },
        clear: async () => {
          feishu.cancelRegistration();
          await feishu.clear();
        },
        verify: () => feishu.verify(),
        authorize: (id) => feishu.authorize(id),
        revoke: (id) => feishu.revoke(id),
        register: () => feishu.startRegistration(botFixtureEndpoint),
        cancelRegistration: () => feishu.cancelRegistration(),
      },
    ],
  ]);
  registerBotIpc(botRegistry, expected);

  for (const channel of [
    "preferences:view",
    "preferences:save",
    "preferences:save-reading-language",
    "preferences:save-task-browser",
  ])
    handle(channel, async (event, ...args) => {
      if (
        !isMainFrame(event, expected) ||
        args.length !== (channel === "preferences:view" ? 0 : 1)
      )
        throw new Error("Invalid preferences request");
      if (channel === "preferences:view") return preferences.view();
      if (channel === "preferences:save") {
        await preferences.save(args[0]);
        onLanguage(preferences.language);
      } else if (channel === "preferences:save-reading-language")
        await preferences.saveReadingLanguage(args[0]);
      else await preferences.saveTaskBrowserVisible(args[0]);
      changed();
      return preferences.view();
    });
  for (const channel of [
    "advisors:view",
    "advisors:save",
    "results:reveal",
    "results:copy-path",
  ])
    handle(channel, async (event, ...args: unknown[]) => {
      if (
        !isMainFrame(event, expected) ||
        args.length !== (channel === "advisors:view" ? 0 : 1)
      )
        return { ok: false, message: "Invalid workspace request" };
      try {
        if (channel === "advisors:view")
          return { ok: true, value: advisorStore.view() };
        if (channel === "advisors:save") {
          const value = await advisorStore.save(args[0]);
          await search.reconcileAdvisors();
          changed();
          return { ok: true, value };
        }
        const input = z
          .object({
            kind: z.enum(["search", "reading"]),
            taskId: z.string().uuid(),
          })
          .strict()
          .parse(args[0]);
        let value: string | undefined;
        if (input.kind === "search") {
          const report = search.readTask(input.taskId);
          if (deletions.hidden("search", report.reportId))
            throw new Error("Result deleted");
          value = await results.publishSearch(report);
        } else {
          const detail = forwarding.read(input.taskId);
          if (deletions.hidden("parsed", detail.task.materialId))
            throw new Error("Result deleted");
          value = await results.publishReading(detail);
        }
        if (!value) throw new Error("Result is still running");
        if (channel === "results:copy-path") {
          try {
            await clipboard.writeText(value);
          } catch {
            return { ok: false, message: "操作未完成，请重试" };
          }
        } else shell.showItemInFolder(value);
        return { ok: true, value };
      } catch {
        return { ok: false, message: "结果文件暂不可用" };
      }
    });
  handle("tasks:export-pi-logs", async (event, ...args) => {
    if (!isMainFrame(event, expected) || args.length !== 1)
      return { ok: false, message: "Invalid task request" };
    try {
      const id = idSchema.parse(args[0]);
      const task = taskView.snapshots().find((task) => task.taskId === id);
      const report = searchStore.snapshot(({ reports }) =>
        reports.find((report) => report.taskId === id),
      );
      const parsed = forwarding.list().find((task) => task.taskId === id);
      const detail = parsed ? forwarding.read(id) : undefined;
      const title =
        report?.question ||
        detail?.task.report?.source.title ||
        detail?.partial.materials?.[0]?.title ||
        parsed?.target.sourceUrl ||
        task?.label;
      const value = await exportTaskPiLogs(
        [join(root, "browser-traces")],
        id,
        report?.sections.flatMap((section) =>
          section.runId ? [section.runId] : [],
        ) ?? [],
        title
          ? {
              title,
              kind: task?.kind,
              state: report?.status ?? task?.state,
              sourceUrl: parsed?.target.sourceUrl,
              createdAt: report?.createdAt ?? task?.createdAt,
            }
          : undefined,
      );
      return { ok: true, value };
    } catch {
      return { ok: false, message: "当前任务的 Pi 日志暂不可用" };
    }
  });
  const selection = (raw: unknown) => {
    const value = searchSelectionSchema.parse(raw);
    if (deletions.hidden("search", value.reportId))
      throw new Error("Result deleted");
    return value;
  };
  const reconnect = new Error("请先恢复连接");
  requests(
    expected,
    searchChannels,
    {
      reports: () => {
        const hiddenTasks = forwardingStore.snapshot(
          ({ tasks }) =>
            new Set(
              tasks
                .filter((task) => deletions.hidden("parsed", task.materialId))
                .map((task) => task.taskId),
            ),
        );
        return search
          .reports()
          .filter((report) => !deletions.hidden("search", report.reportId))
          .map((report) => ({
            ...report,
            submissions: report.submissions.filter(
              (r) => !hiddenTasks.has(r.taskId),
            ),
          }));
      },
      follows: () => search.follows(),
      saveFollow: (input) => search.saveFollow(input),
      updateFollow: (input) => search.updateFollow(input),
      deleteFollow: (id) => search.deleteFollow(idSchema.parse(id)),
      pauseFollow: (raw) => {
        const { followId, paused } = z
          .object({ followId: idSchema, paused: z.boolean() })
          .strict()
          .parse(raw);
        return search.setFollowPaused(followId, paused);
      },
      readiness: (input) =>
        searchReadiness(z.array(advisorIdSchema).max(12).parse(input)),
      start: async (raw) => {
        const input = startFocusSearchSchema.parse(raw);
        const readiness = await searchReadiness(
          input.advisorIds ??
            input.platforms.map((platform) => legacyAdvisor(platform)),
        );
        if (readiness.modelAuthorization || readiness.signInRequired.length)
          throw reconnect;
        return search.start(input);
      },
      retry: (id) => search.retry(idSchema.parse(id)),
      cancel: (id) => search.cancel(idSchema.parse(id)),
      cancelSection: (input) => {
        const { taskId, sectionId } = z
          .object({ taskId: idSchema, sectionId: idSchema })
          .strict()
          .parse(input);
        return search.cancelSection(taskId, sectionId);
      },
      add: (raw) => {
        const { reportId, candidateIds } = selection(raw);
        return search.add(reportId, candidateIds);
      },
      open: (raw) => {
        const { reportId, candidateIds } = selection(raw);
        const candidate = search
          .findReport(reportId)
          ?.sections.flatMap((section) => section.candidates)
          .find((item) => item.candidateId === candidateIds[0]);
        if (!candidate) throw new Error("Candidate unavailable");
        return shell.openExternal(candidate.url);
      },
    },
    {
      invalid: "Invalid search request",
      failed: (error) =>
        error === reconnect
          ? reconnect.message
          : "搜索操作未完成，请检查问题、运行计划和平台连接",
    },
  );
  stage("external_ipc");
  registerPlatformIpc(browser, expected, () => xhsAuth.installed());

  requests(
    expected,
    modelChannels,
    {
      view: () => models.view(),
      save: (input) => models.save(input),
      login: (input) => models.login(input),
      remove: (input) => models.remove(input),
      select: (input) => models.select(input),
      activate: (input) => models.activate(input),
      configure: (input) => models.configure(input),
      respond: (input) => models.respond(input),
      openAuthUrl: (url) => models.openAuthUrl(url),
      cancelLogin: () => models.cancelLogin(),
      refresh: (id) => models.refresh(id),
      check: () => models.runCheck(),
      cancelCheck: () => models.cancelCheck(),
    },
    {
      invalid: "无效的界面请求",
      arguments: "无效的请求参数",
      failed: (error) =>
        error instanceof ModelSettingsError
          ? error.message
          : "操作未完成，请检查配置、登录状态或服务地址后重试",
    },
  );

  return {
    executionGate,
    preferences,
    checkAuthorization: () => void models.checkAuthorization(),
    shutdown: async () => {
      executionGate.close();
      await Promise.all([
        speechInstaller.shutdown(),
        forwarding.shutdown(),
        search.shutdown(),
        telegram.stop(),
        feishu.shutdown(),
      ]);
      await models.close();
      restoreModelNetwork();
      await browser.shutdown();
      xhsAuth.shutdown();
    },
  };
}
