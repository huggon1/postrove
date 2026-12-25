import { withoutRepeatedTitle, sameText } from "../../shared/reading-text";
import { VideoReading, videoAnchors } from "./VideoReading";
import { readingMatch, revealMatch, type SearchTarget } from "./Find";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sourceProfiles } from "../../shared/source-profiles";
import { forwardingInputSchema } from "../../shared/source-contracts";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ArrowLeft,
  ArrowsOutSimple,
  ArrowsInSimple,
  Translate,
  Pulse,
  Check,
  Copy,
  CircleNotch,
  FileText,
  LinkSimple,
  MagnifyingGlass,
  Plus,
  StopCircle,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { bridge, demo } from "../bridge";
import { Markdown } from "../components/Primitives";
import type { UiForwardingReport } from "../product-ui";
import { t, tf } from "../i18n";
import {
  IconButton,
  DocumentPane,
  MoreMenu,
  Modal,
  ModalHeader,
  Time,
  isRunning,
  stateLabel,
} from "./ui";
import { useTaskActions, type Workspace } from "./use-workspace";
import { Feedback } from "./forms";
import { useSessionDraft } from "./use-session-draft";
import "./reader.css";

export function CollectLink({
  initial = "",
  workspace,
  onClose,
  onAdded,
  onConnections,
}: {
  initial?: string;
  workspace: Workspace;
  onClose(): void;
  onAdded(taskId: string): void;
  onConnections(): void;
}) {
  const [url, setUrl, discardUrl] = useSessionDraft("reading.link", initial);
  const [error, setError] = useState("");
  const linkScope = "reading:add-link";
  const linkPending = workspace.pending(linkScope);
  const close = () => {
    if (!linkPending) onClose();
  };
  useEffect(() => {
    if (initial) setUrl(initial);
  }, [initial]);
  return (
    <Modal label={t("添加链接")} className="compact-modal" onClose={close}>
      <ModalHeader
        title={t("添加链接")}
        onClose={close}
        closeDisabled={linkPending}
      />
      <form
        className="compact-body"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          const parsed = forwardingInputSchema.safeParse(url);
          if (!parsed.success) {
            setError(t("请输入 HTTPS 网页链接"));
            return;
          }
          const taskId = await workspace.run(
            () => bridge.addLink(parsed.data),
            linkScope,
          );
          if (taskId) {
            discardUrl();
            onAdded(taskId);
          }
        }}
      >
        <label className="config-field">
          <span>{t("链接")}</span>
          <input
            aria-label={t("链接")}
            type="text"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            required
            disabled={linkPending}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setError("");
              workspace.clearError(linkScope);
            }}
            placeholder="https://"
          />
        </label>
        {(error || workspace.errorFor(linkScope) || workspace.error) && (
          <Feedback error>
            {error || workspace.errorFor(linkScope) || workspace.error}
          </Feedback>
        )}
        <button
          className="primary full-width"
          type="submit"
          disabled={!url.trim() || workspace.pending(linkScope)}
        >
          {workspace.pending(linkScope) ? (
            <CircleNotch className="spin" />
          ) : (
            <BookOpen />
          )}
          {t("加入阅读")}
        </button>
        <button
          type="button"
          className="text-button link-connect-shortcut"
          disabled={linkPending}
          onClick={onConnections}
        >
          <LinkSimple />
          {t("连接 Telegram 或飞书")}
          <ArrowRight />
        </button>
      </form>
    </Modal>
  );
}

export function ReadingLibrary({
  workspace,
  onOpen,
  onDelete,
  query,
  onQuery,
}: {
  workspace: Workspace;
  onOpen(taskId: string, target?: SearchTarget): void;
  onDelete(id: string): void;
  query: string;
  onQuery(value: string): void;
}) {
  const tasks = new Map(
    workspace.content.tasks.map((task) => [task.taskId, task]),
  );
  const needle = query.trim().toLowerCase();
  const items = workspace.library.flatMap((item) => {
    const target = readingMatch(item, needle);
    return target ? [{ item, target: needle ? target : undefined }] : [];
  });
  return (
    <>
      <label className="library-search">
        <MagnifyingGlass />
        <input
          aria-label={t("搜索阅读内容")}
          placeholder={t("搜索阅读内容")}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
        {query && (
          <IconButton label={t("清除搜索")} onClick={() => onQuery("")}>
            <X />
          </IconButton>
        )}
      </label>
      <div className="library-grid">
        {items.map(({ item, target }) => {
          const image = item.materials?.[0]?.source?.images[0];
          const task = tasks.get(item.taskId);
          return (
            <article className="reading-card" key={item.taskId}>
              <button
                className={`reading-cover ${item.platform}`}
                onClick={() => onOpen(item.taskId, target)}
                aria-label={tf("阅读：{0}", item.title)}
              >
                {image && (
                  <img
                    key={image.cachedUrl || image.url}
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                    src={image.cachedUrl || image.url}
                    alt=""
                    loading="lazy"
                  />
                )}
                <span className="reading-origin">
                  {item.platform === "web" ||
                  item.platform === "github" ||
                  item.platform === "bilibili"
                    ? new URL(item.sourceUrl).hostname.replace(/^www\./, "")
                    : t(sourceProfiles[item.platform].name)}
                </span>
              </button>
              <div className="reading-card-body">
                <button
                  className="reading-card-title"
                  onClick={() => onOpen(item.taskId, target)}
                >
                  <h2>{item.title}</h2>
                </button>
                {item.summary && <p>{item.summary}</p>}
                <div className="reading-card-footer">
                  <Time value={item.fetchedAt} />
                  {(task?.status
                    ? task.status !== "completed"
                    : item.reportState !== "complete") && (
                    <span>
                      {stateLabel(
                        task?.status ??
                          (item.reportState === "processing"
                            ? "running"
                            : "partial"),
                      )}
                    </span>
                  )}
                  <IconButton
                    label={t("删除内容")}
                    onClick={() => onDelete(item.materialId)}
                  >
                    <Trash />
                  </IconButton>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {!workspace.loading && !items.length && (
        <div className="empty-state">
          <BookOpen />
          <h2>{t(query ? "没有找到内容" : "还没有阅读内容")}</h2>
        </div>
      )}
    </>
  );
}

type ReaderSession = {
  materialId: string;
  original: boolean;
  positions: Record<string, number>;
};
const readerSessions = new Map<string, ReaderSession>();

export function ReadingView({
  sample = false,
  target,
  workspace,
  report,
  onClose,
  expanded,
  onExpand,
}: {
  expanded?: boolean;
  onExpand?(): void;
  workspace: Workspace;
  report: UiForwardingReport;
  sample?: boolean;
  target?: SearchTarget;
  onClose(): void;
}) {
  const session = useRef<ReaderSession>(
    readerSessions.get(report.taskId) ?? {
      materialId: "",
      original: false,
      positions: {},
    },
  ).current;
  const [materialId, setMaterialId] = useState(
      target?.anchor ?? session.materialId,
    ),
    [original, setOriginal] = useState(target?.original ?? session.original),
    [receipts, setReceipts] = useState(false),
    [copiedPath, setCopiedPath] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const restoringPosition = useRef(false);
  const jumpPending = useRef(target?.needle ? target : undefined);
  const { runAction, pending, actionError } = useTaskActions(
    workspace,
    `reading:${report.taskId}`,
  );
  const executionPending = pending("stop") || pending("retry");
  useEffect(() => {
    if (!copiedPath) return;
    const timer = setTimeout(() => setCopiedPath(false), 2_000);
    return () => clearTimeout(timer);
  }, [copiedPath]);

  const materials = report.materials ?? [];
  const material =
    materials.find((item) => item.id === materialId) ?? materials[0];
  const task = workspace.content.tasks.find(
    (item) => item.taskId === report.taskId,
  );
  const active = isRunning(task?.status);
  const hasReading = material?.chunks.some((chunk) => chunk.translated);
  const hasChapters = material?.chunks.some((chunk) => chunk.chapters?.length);
  const jumpSegment = useRef<number | undefined>(undefined);
  const body = material
    ? original || !hasReading
      ? material.source?.markdown ||
        material.chunks.map((chunk) => chunk.original).join("\n\n") ||
        material.source?.contentBlocks
          .map((block) =>
            block.type === "image"
              ? `![${material.source!.images.find((image) => image.imageId === block.imageId)?.alt || ""}](${material.source!.images.find((image) => image.imageId === block.imageId)?.url || ""})`
              : block.text,
          )
          .join("\n\n") ||
        ""
      : material.chunks
          .map((chunk) => chunk.translated || chunk.original)
          .join("\n\n")
    : "";

  const positionKey = `${material?.id ?? ""}:${original ? "original" : "reading"}`;
  const rememberPosition = () => {
    if (scroll.current && !restoringPosition.current)
      session.positions[positionKey] = scroll.current.scrollTop;
  };
  const close = () => {
    rememberPosition();
    onClose();
  };
  const selectVersion = (value: boolean) => {
    rememberPosition();
    const root = scroll.current;
    if (root && hasChapters && root.scrollTop > 0) {
      const y = root.getBoundingClientRect().top + 48;
      const chapter = videoAnchors(root, original).findLast(
        (a) => a.element.getBoundingClientRect().top <= y,
      );
      jumpSegment.current = chapter?.first;
    }
    setOriginal(value);
  };
  useLayoutEffect(() => {
    session.materialId = material?.id ?? "";
    session.original = original;
    readerSessions.set(report.taskId, session);
    if (readerSessions.size > 100)
      readerSessions.delete(readerSessions.keys().next().value!);
    const element = scroll.current;
    if (!element) return;
    const position = session.positions[positionKey] ?? 0;
    const match = jumpPending.current;
    const segment = jumpSegment.current;
    jumpSegment.current = undefined;
    const anchor =
      segment === undefined
        ? undefined
        : videoAnchors(element, original).find(
            (a) => a.first <= segment && a.last >= segment,
          )?.element;
    let restoring = !!match || !!anchor || position > 0;
    restoringPosition.current = restoring;
    const restore = () => {
      if (!restoring) return;
      for (const image of element.querySelectorAll("img"))
        image.loading = "eager";
      if (match) revealMatch(element, match);
      else if (anchor)
        element.scrollTop +=
          anchor.getBoundingClientRect().top -
          element.getBoundingClientRect().top -
          24;
      else element.scrollTop = position;
    };
    const observer = new ResizeObserver(restore);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    const stopRestoring = () => {
      jumpPending.current = undefined;
      restoring = false;
      restoringPosition.current = false;
      observer.disconnect();
    };
    element.addEventListener("load", restore, true);
    element.addEventListener("error", restore, true);
    element.addEventListener("wheel", stopRestoring, { passive: true });
    element.addEventListener("touchstart", stopRestoring, { passive: true });
    element.addEventListener("pointerdown", stopRestoring);
    document.addEventListener("keydown", stopRestoring, true);
    if (!restoring) element.scrollTop = 0;
    restore();
    const frame = requestAnimationFrame(() => {
      restore();
      jumpPending.current = undefined;
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (match) CSS.highlights.delete("found");
      element.removeEventListener("load", restore, true);
      element.removeEventListener("error", restore, true);
      element.removeEventListener("wheel", stopRestoring);
      element.removeEventListener("touchstart", stopRestoring);
      element.removeEventListener("pointerdown", stopRestoring);
      document.removeEventListener("keydown", stopRestoring, true);
    };
  }, [report.taskId, material?.id, original]);
  return (
    <DocumentPane
      label={t("阅读内容")}
      className="reader-modal"
      onClose={close}
    >
      <header className="reader-toolbar">
        <IconButton label={t("关闭")} data-modal-close onClick={close}>
          <ArrowLeft />
        </IconButton>
        <div className="reader-tools">
          {!sample &&
            (active ? (
              <button
                className="text-button danger-text"
                disabled={executionPending}
                onClick={() =>
                  void runAction("stop", () =>
                    bridge.cancelForwarding(report.taskId),
                  )
                }
              >
                {executionPending ? (
                  <CircleNotch className="spin" />
                ) : (
                  <StopCircle />
                )}
                {t("停止")}
              </button>
            ) : (
              (task?.status === "failed" || task?.status === "cancelled") && (
                <button
                  className="text-button"
                  disabled={executionPending}
                  onClick={() =>
                    void runAction("retry", () =>
                      bridge.retryForwarding(report.taskId),
                    )
                  }
                >
                  {executionPending && <CircleNotch className="spin" />}
                  {t("重试")}
                </button>
              )
            ))}
          {hasReading && (
            <IconButton
              label={t(original ? "阅读版本" : "原文")}
              className={
                original ? "reader-language reader-original" : "reader-language"
              }
              onClick={() => selectVersion(!original)}
            >
              <Translate weight={original ? "bold" : "regular"} />
            </IconButton>
          )}
          {!sample && !demo && (
            <IconButton
              label={t("打开原链接")}
              disabled={pending("open")}
              onClick={() =>
                void runAction("open", () =>
                  bridge.openRepositoryLink(material?.url || report.sourceUrl),
                )
              }
            >
              <ArrowUpRight />
            </IconButton>
          )}
          {onExpand && (
            <IconButton
              className="reader-expand"
              label={t(expanded ? "收起阅读" : "展开阅读")}
              onClick={onExpand}
            >
              {expanded ? <ArrowsInSimple /> : <ArrowsOutSimple />}
            </IconButton>
          )}
          {!sample && (
            <MoreMenu label={t("更多操作")}>
              <button
                aria-expanded={receipts}
                onClick={() => setReceipts(!receipts)}
              >
                <Pulse />
                {t("处理状态")}
              </button>
              {!active && (
                <button
                  disabled={pending("copy")}
                  onClick={async () => {
                    setCopiedPath(false);
                    const path = await runAction("copy", () =>
                      bridge.copyResultPath("reading", report.taskId),
                    );
                    if (path) setCopiedPath(true);
                  }}
                >
                  <Copy />
                  {t("复制结果文件路径")}
                </button>
              )}
              {!active && (
                <button
                  disabled={pending("files")}
                  onClick={() =>
                    void runAction("files", () =>
                      bridge.revealResult("reading", report.taskId),
                    )
                  }
                >
                  <FileText />
                  {t("结果文件")}
                </button>
              )}
            </MoreMenu>
          )}
        </div>
        {copiedPath && (
          <span className="reader-copied" role="status">
            <Check />
            {t("已复制路径")}
          </span>
        )}
      </header>
      <div className="reader-controls">
        {materials.length > 1 && (
          <label className="material-select">
            <span>{t("材料")}</span>
            <select
              aria-label={t("材料")}
              value={material?.id}
              onChange={(event) => {
                rememberPosition();
                setMaterialId(event.target.value);
                setOriginal(false);
              }}
            >
              {materials.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {index === 0 ? t("正文") : t("引用")} ·{" "}
                  {item.title || item.url}
                </option>
              ))}
            </select>
          </label>
        )}
        {receipts && (
          <div className="reader-receipt">
            <IconButton
              label={t("处理状态")}
              aria-expanded
              onClick={() => setReceipts(false)}
            >
              <X />
            </IconButton>
            <span>
              {stateLabel(task?.status)} · {t(task?.phase || report.stageLabel)}
            </span>
            {task?.error && <p role="status">{task.error}</p>}
            <button
              className="text-button"
              disabled={pending("logs")}
              onClick={() =>
                void runAction("logs", () =>
                  bridge.exportTaskPiLogs(report.taskId),
                )
              }
            >
              {t("导出运行日志")}
            </button>
          </div>
        )}
        {actionError && <Feedback error>{actionError}</Feedback>}
      </div>
      <div
        className="reader-scroll"
        ref={scroll}
        onScroll={(event) => {
          if (!restoringPosition.current)
            session.positions[positionKey] = event.currentTarget.scrollTop;
        }}
      >
        <article className="reader-article">
          <div className="reader-meta">
            {!sameText(
              report.sourceIdentity,
              material?.title || report.title,
            ) && <span>{report.sourceIdentity}</span>}
            <Time value={report.fetchedAt} />
          </div>
          <h1>{material?.title || report.title}</h1>
          {material?.summary &&
            !original &&
            !sameText(
              material.summary,
              withoutRepeatedTitle(body, material.title),
            ) && <p className="reader-introduction">{material.summary}</p>}
          {material?.issue && (
            <p className="inline-error" role="status">
              <WarningCircle />
              {material.issue}
            </p>
          )}
          {hasChapters && material && !original ? (
            <VideoReading key={material.id} material={material} />
          ) : body ? (
            <Markdown images={material?.source?.images}>
              {original
                ? body
                : withoutRepeatedTitle(body, material?.title || report.title)}
            </Markdown>
          ) : material?.issue ? null : (
            <div className="empty-state">
              <BookOpen />
              <h2>
                {material
                  ? stateLabel(
                      material.state === "processing"
                        ? "running"
                        : material.state,
                    )
                  : task?.error || stateLabel(task?.status || "pending")}
              </h2>
            </div>
          )}
        </article>
      </div>
    </DocumentPane>
  );
}
