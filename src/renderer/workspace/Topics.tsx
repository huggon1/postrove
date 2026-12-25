import { useSnapshot } from "../use-snapshot";
import { useSearchJump, type SearchTarget } from "./Find";
import { sourceProfiles } from "../../shared/source-profiles";
import { forwardingInputSchema } from "../../shared/source-contracts";
import { memo, useEffect, useId, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowUpRight,
  Users,
  Columns,
  BookmarkSimple,
  ArrowLeft,
  Translate,
  BookOpen,
  Checks,
  CheckCircle,
  CircleNotch,
  Clock,
  FileText,
  LinkSimple,
  ArrowUp,
  Plus,
  StopCircle,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type {
  FocusSearchReport,
  SearchSection,
  SearchReadiness,
  ModelAuthorizationIssue,
  PlatformAccountAction,
} from "../../shared/focus-search-contracts";
import {
  advisorById,
  platformConnections,
  type PlatformConnectionId,
  legacyAdvisor,
  type AdvisorId,
} from "../../shared/advisor-contracts";
import { bridge, demo as tour } from "../bridge";
import { Markdown } from "../components/Primitives";
import { t, tf, useLanguage } from "../i18n";
import {
  Avatar,
  IconButton,
  DocumentPane,
  MoreMenu,
  Time,
  advisorName,
  isRunning,
  stateLabel,
} from "./ui";
import { useTaskActions, type Workspace } from "./use-workspace";

import "./thread.css";
import { usePopover } from "./use-popover";

export const sectionAdvisor = (section: SearchSection) =>
  section.advisorId ?? legacyAdvisor(section.platform, section.promptLanguage);
function modelAuthorizationMessage(issue: ModelAuthorizationIssue) {
  return tf(
    issue.oauth ? "{0} 授权已失效" : "{0} 认证失败",
    issue.providerName,
  );
}

function sharedModelAuthorization(report: FocusSearchReport) {
  const issue = report.sections[0]?.modelAuthorization;
  if (
    issue &&
    report.sections.every(
      (section) =>
        section.state === "failed" &&
        section.modelAuthorization?.connectionId === issue.connectionId,
    )
  )
    return issue;
}

function connectionName(id: PlatformConnectionId) {
  const connection = platformConnections.find((item) => item.id === id)!;
  return t(id === "gemini-web" ? connection.name : connection.source);
}

function ModelRecovery({
  issue,
  onOpen,
}: {
  issue: ModelAuthorizationIssue;
  onOpen(id: string): void;
}) {
  return (
    <div className="topic-connection-feedback" role="alert">
      <span>{modelAuthorizationMessage(issue)}</span>
      <button
        className="text-button"
        onClick={() => onOpen(issue.connectionId)}
      >
        {tf(issue.oauth ? "重新授权 {0}" : "重新认证 {0}", issue.providerName)}
      </button>
    </div>
  );
}

function platformRecoveryCopy(
  id: PlatformConnectionId,
  action: PlatformAccountAction,
) {
  const name = connectionName(id);
  const messages = {
    login_required: ["{0} 需要登录", "登录 {0}"],
    verification_required: ["{0} 需要验证", "打开平台完成验证"],
    action_required: ["{0} 需要确认账号关联或协议", "打开平台处理"],
  } as const;
  return messages[action].map((message) => tf(message, name));
}

function PlatformRecovery({
  id,
  action,
  onOpen,
  busy,
}: {
  id: PlatformConnectionId;
  action: PlatformAccountAction;
  onOpen(): void;
  busy: boolean;
}) {
  const [message, label] = platformRecoveryCopy(id, action);
  return (
    <div className="topic-connection-feedback" role="alert">
      <span>{message}</span>
      <button className="text-button" onClick={onOpen} disabled={busy}>
        {label}
        <ArrowUpRight />
      </button>
    </div>
  );
}

export function Composer({
  quiet,
  workspace,
  selected,
  onSelected,
  onMembers,
  onModelRecovery,
  onLink,
  onSent,
  question,
  onQuestion: setQuestion,
}: {
  workspace: Workspace;
  quiet?: boolean;
  selected: AdvisorId[];
  onSelected(ids: AdvisorId[]): void;
  onMembers(): void;
  onModelRecovery(id: string): void;
  onLink(url?: string): void;
  onSent(reportId: string): void;
  question: string;
  onQuestion(question: string): void;
}) {
  const menu = usePopover();
  const menuId = useId();
  const busy = workspace.pending("composer");
  const enabled = workspace.members?.enabled ?? [];
  const linkInput = forwardingInputSchema.safeParse(question);
  const linkOnly = linkInput.success;
  const [readiness, setReadiness] = useState<SearchReadiness>({
    signInRequired: [],
  });
  const selectedKey = selected.join(",");
  const refreshReadiness = useSnapshot(
    async (signal) => {
      const reply = await bridge
        .searchReadiness(selected)
        .catch(() => undefined);
      if (!signal.aborted && reply?.ok) setReadiness(reply.value);
    },
    [selectedKey],
  );
  useEffect(() => {
    window.addEventListener("focus", refreshReadiness);
    return () => window.removeEventListener("focus", refreshReadiness);
  }, [refreshReadiness]);
  const signInRequired = !linkOnly
    ? readiness.signInRequired.filter((connection) =>
        selected.some((id) => advisorById(id).connectionId === connection),
      )
    : [];
  const modelAuthorization = linkOnly
    ? undefined
    : readiness.modelAuthorization;
  const available = selected.filter(
    (id) => !signInRequired.includes(advisorById(id).connectionId),
  );
  const canSend =
    !!question.trim() &&
    (linkOnly || (!modelAuthorization && available.length > 0));
  async function send() {
    const text = question.trim();
    if (linkInput.success) {
      onLink(linkInput.data);
      return;
    }
    if (!canSend) return;
    const taskId = await workspace.run(
      () =>
        bridge.startFocusSearch({
          question: text,
          advisorIds: available,
          platforms: [
            ...new Set(available.map((id) => advisorById(id).platform)),
          ],
        }),
      "composer",
    );
    if (taskId) {
      setQuestion("");
      onSent(taskId);
    } else void refreshReadiness();
  }
  const sendLabel = linkOnly
    ? "添加链接"
    : !modelAuthorization && signInRequired.length && available.length
      ? "仅发送给可用成员"
      : "发送";
  return (
    <section className="composer" aria-label={t("发起话题")}>
      <textarea
        id="message"
        aria-label={t("话题内容")}
        placeholder={t(quiet ? "话题内容" : "有什么想问问大家的？")}
        rows={2}
        maxLength={10000}
        value={question}
        disabled={busy}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.nativeEvent.isComposing &&
            (event.metaKey || event.ctrlKey) &&
            question.trim() &&
            canSend &&
            !signInRequired.length &&
            !busy &&
            !workspace.loading
          ) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <div className="composer-bottom">
        <div className="recipient-chips" aria-label={t("本次接收成员")}>
          {selected
            .filter((id) => enabled.includes(id))
            .map((id) => {
              const blocked = signInRequired.includes(
                advisorById(id).connectionId,
              );
              return (
                <button
                  key={id}
                  disabled={busy}
                  aria-label={`${t("移除")} ${advisorName(id)}`}
                  title={`${t("移除")} ${advisorName(id)}`}
                  onClick={() => {
                    onSelected(selected.filter((other) => other !== id));
                    document.getElementById("message")?.focus();
                  }}
                  className={`member-chip selected${blocked ? " sign-in-required" : ""}`}
                >
                  <Avatar id={id} small languageBadge={false} />
                  <X aria-hidden="true" className="remove-recipient" />
                  <span className="chip-name">{advisorName(id)}</span>
                  <span aria-hidden="true" className="chip-short">
                    {t(advisorById(id).name)} ·{" "}
                    {advisorById(id).language === "en" ? "EN" : "ZH"}
                  </span>
                  {blocked && <WarningCircle aria-hidden="true" />}
                </button>
              );
            })}
          {!enabled.length && workspace.reports.length > 0 && (
            <button className="text-button" onClick={onMembers}>
              <Plus />
              {t("添加成员")}
            </button>
          )}
        </div>
        <div className="compose-actions">
          <div
            className="recipient-menu-wrap"
            ref={menu.root}
            hidden={!enabled.length}
          >
            <IconButton
              ref={menu.trigger}
              disabled={busy}
              label={t("选择接收成员")}
              className={
                !selected.length && enabled.length
                  ? "recipient-picker-empty"
                  : undefined
              }
              onClick={() => menu.setOpen(!menu.open)}
              aria-expanded={menu.open}
              aria-controls={menu.open ? menuId : undefined}
            >
              <Users />
              {!selected.length && !!enabled.length && (
                <span>{t("选择接收成员")}</span>
              )}
            </IconButton>
            {menu.open && (
              <div
                className="recipient-menu"
                id={menuId}
                ref={menu.panel}
                style={menu.style}
                role="group"
                aria-label={t("接收成员")}
              >
                <div className="recipient-menu-head">
                  <b>{t("接收成员")}</b>
                  <button
                    className="text-button"
                    onClick={() => menu.close(true)}
                  >
                    {t("完成")}
                  </button>
                </div>
                {enabled.map((id) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={selected.includes(id)}
                      onChange={() =>
                        onSelected(
                          selected.includes(id)
                            ? selected.filter((other) => other !== id)
                            : [...selected, id],
                        )
                      }
                    />
                    <Avatar id={id} small />
                    {advisorName(id)}
                  </label>
                ))}
                <button
                  className="text-button"
                  onClick={() => {
                    menu.close();
                    onMembers();
                  }}
                >
                  <Plus />
                  {t("管理成员")}
                </button>
              </div>
            )}
          </div>
          <button
            className={`primary send-button${sendLabel === "发送" ? " icon-only" : ""}`}
            aria-label={t(sendLabel)}
            title={`${t(sendLabel)} (${/Mac/.test(navigator.platform) ? "⌘" : "Ctrl"} ↵)`}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            aria-busy={busy}
            disabled={!canSend || busy || workspace.loading}
            onClick={() => void send()}
          >
            {sendLabel !== "发送" && t(sendLabel)}
            {busy ? (
              <CircleNotch className="spin" />
            ) : (
              <ArrowUp weight="bold" />
            )}
          </button>
        </div>
      </div>
      {modelAuthorization && (
        <ModelRecovery issue={modelAuthorization} onOpen={onModelRecovery} />
      )}
      {signInRequired.map((id) => (
        <PlatformRecovery
          key={id}
          id={id}
          action="login_required"
          busy={workspace.pending("composer:sign-in")}
          onOpen={() =>
            void workspace.run(
              () => bridge.loginPlatform(id),
              "composer:sign-in",
            )
          }
        />
      ))}
      {workspace.errorFor("composer:sign-in") && (
        <p className="inline-error" role="alert">
          {workspace.errorFor("composer:sign-in")}
        </p>
      )}
      {workspace.errorFor("composer") &&
        !modelAuthorization &&
        !signInRequired.length && (
          <p className="inline-error" role="alert">
            {workspace.errorFor("composer")}
          </p>
        )}
    </section>
  );
}
export const TopicCard = memo(
  function TopicCard({
    report,
    unread,
    current,
    compact,
    month,
    onOpen,
  }: {
    report: FocusSearchReport;
    unread: boolean;
    current: boolean;
    compact: boolean;
    month?: string;
    onOpen(id: string, receipt?: boolean): void;
  }) {
    useLanguage();
    const running = isRunning(report.status);
    const failed = report.sections.some(
      (s) =>
        s.state === "failed" ||
        s.processingIssue ||
        ["failed", "empty"].includes(s.citationExtraction?.state ?? ""),
    );
    return (
      <>
        {month && <h2 className="history-month">{month}</h2>}
        <article className="topic-card" data-topic={report.reportId}>
          <button
            className="topic-content"
            aria-current={current ? "page" : undefined}
            title={report.question}
            onClick={() => onOpen(report.reportId)}
          >
            <span>{report.question}</span>
            {report.origin === "follow" && (
              <Clock aria-label={report.followName || t("定时发送")} />
            )}
            {running ? (
              <i className="running-dot" aria-label={t("进行中")} />
            ) : failed ? (
              <WarningCircle className="issue" aria-label={t("失败")} />
            ) : (
              unread && <i className="unread-dot" aria-label={t("未读")} />
            )}
            {!compact && <Time value={report.createdAt} />}
          </button>
          {!compact && (
            <button
              className="receipt-link"
              aria-label={tf("查看回执：{0}", report.question)}
              onClick={() => onOpen(report.reportId, true)}
            >
              <span className="avatar-stack">
                {report.sections.map((s) => (
                  <Avatar key={s.sectionId} id={sectionAdvisor(s)} small />
                ))}
              </span>
              {tf(
                "{0}/{1} 已回复",
                report.sections.filter((s) => s.rawReply).length,
                report.sections.length,
              )}
            </button>
          )}
        </article>
      </>
    );
  },
  (a, b) =>
    a.compact === b.compact &&
    a.current === b.current &&
    a.month === b.month &&
    a.unread === b.unread &&
    a.report.sections === b.report.sections &&
    a.report.status === b.report.status &&
    a.onOpen === b.onOpen,
);

export function TopicThread({
  sample,
  target,
  workspace,
  report,
  initialReceipts = false,
  readingId,
  onClose,
  onRead,
  onDelete,
  onAskAgain,
  onModelRecovery,
}: {
  workspace: Workspace;
  report: FocusSearchReport;
  sample?: Workspace["library"];
  initialReceipts?: boolean;
  readingId?: string;
  target?: SearchTarget;
  onClose(): void;
  onRead(taskId: string): void;
  onDelete(): void;
  onAskAgain(): void;
  onModelRecovery(id: string): void;
}) {
  const demo = sample ?? (tour ? workspace.library : undefined);
  const scroll = useRef<HTMLDivElement>(null);
  const { runAction, pending, actionError } = useTaskActions(
    workspace,
    `topic:${report.taskId}`,
  );
  const [compare, setCompare] = useState(false);
  const [receipts, setReceipts] = useState(initialReceipts),
    [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(new Set<string>());
  useSearchJump(scroll, target);
  const [original, setOriginal] = useState(
      new Set<string>(target?.original && target.anchor ? [target.anchor] : []),
    ),
    [prompt, setPrompt] = useState(new Set<string>());
  const [savingTarget, setSavingTarget] = useState<string>();
  const saving = !!savingTarget;
  const [error, setError] = useState<{ target: string; message: string }>();
  const collectionFeedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) collectionFeedback.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const outcome =
    report.status ??
    (report.sections.every((section) => section.state === "completed")
      ? "completed"
      : "partial");
  const modelAuthorization = sharedModelAuthorization(report);
  const connectionOf = (section: SearchSection) =>
    advisorById(sectionAdvisor(section)).connectionId;
  const sectionRecovery = (section: SearchSection) => {
    if (section.modelAuthorization && !modelAuthorization)
      return (
        <ModelRecovery
          issue={section.modelAuthorization}
          onOpen={onModelRecovery}
        />
      );
    const action = section.platformAccountAction;
    if (!action) return;
    const id = connectionOf(section);
    if (
      report.sections.find(
        (item) =>
          item.platformAccountAction === action && connectionOf(item) === id,
      ) !== section
    )
      return;
    return (
      <PlatformRecovery
        id={id}
        action={action}
        busy={pending("account")}
        onOpen={() =>
          void runAction("account", () =>
            action === "login_required"
              ? bridge.loginPlatform(id)
              : bridge.openPlatformAccountAction(id),
          )
        }
      />
    );
  };
  const hasConnectionIssue = (section: SearchSection) =>
    section.modelAuthorization || section.platformAccountAction;
  const candidates = report.sections.flatMap((section) => section.candidates);
  const submitted = new Map(
    report.submissions
      .filter((item) => item.submitted)
      .map((item) => [item.postKey, item]),
  );
  const readings = new Map(
    workspace.library.map((item) => [item.taskId, item]),
  );
  const available = (items: typeof candidates) =>
    items.filter((c) => !submitted.has(c.postKey)).map((c) => c.candidateId);
  const allCandidates = [
    ...new Map(
      candidates.map((candidate) => [candidate.postKey, candidate]),
    ).values(),
  ];
  const toggle = (current: Set<string>, key: string) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };
  async function collect(ids: string[], target: string) {
    setSavingTarget(target);
    setError(undefined);
    try {
      const reply = await bridge.addSearchCandidates({
        reportId: report.reportId,
        candidateIds: ids,
      });
      if (!reply.ok) setError({ target, message: reply.message });
      else {
        const failures = reply.value.filter((item) => item.error);
        if (failures.length)
          setError({
            target,
            message: tf("{0} 个来源收取失败", failures.length),
          });
        else {
          setSelecting(false);
          setSelected(new Set());
        }
        await workspace.refresh();
      }
    } catch {
      setError({ target, message: t("收取失败，请重试") });
    } finally {
      setSavingTarget(undefined);
    }
  }
  const source = (candidate: (typeof candidates)[number]) => {
    const submission = submitted.get(candidate.postKey);
    const parsed = submission && readings.get(submission.taskId);
    if (demo) {
      const match = demo.find((item) => item.sourceUrl === candidate.url);
      return (
        <div className="source-tile" key={candidate.candidateId}>
          <span className="source-mark">
            <LinkSimple />
          </span>
          <button
            className="source-title"
            aria-current={
              match && match.taskId === readingId ? "page" : undefined
            }
            disabled={!match}
            onClick={() => match && onRead(match.taskId)}
          >
            <strong>{candidate.title}</strong>
            {match && <BookOpen aria-hidden="true" />}
          </button>
        </div>
      );
    }
    const active = parsed?.reportState === "processing";
    const readable =
      parsed && (!active || parsed.materials?.some((m) => m.source));
    const action = readable
      ? t("打开原链接")
      : active
        ? t("收取中")
        : t("收取");
    const openOriginal = () =>
      void runAction("open", () =>
        bridge.openSearchCandidate({
          reportId: report.reportId,
          candidateIds: [candidate.candidateId],
        }),
      );
    return (
      <div className="source-entry" key={candidate.candidateId}>
        <div
          className={`source-tile ${selected.has(candidate.postKey) ? "selected" : ""}`}
        >
          {selecting && (
            <input
              type="checkbox"
              aria-label={tf("选择来源：{0}", candidate.title)}
              checked={selected.has(candidate.postKey)}
              disabled={!!submission}
              onChange={() => setSelected(toggle(selected, candidate.postKey))}
            />
          )}
          <span className="source-mark">
            <LinkSimple />
          </span>
          <button
            className={readable ? "source-title ready" : "source-title"}
            aria-current={
              parsed && parsed.taskId === readingId ? "page" : undefined
            }
            title={readable ? t("阅读") : t("打开原链接")}
            disabled={!readable && pending("open")}
            onClick={
              readable && parsed ? () => onRead(parsed.taskId) : openOriginal
            }
          >
            <strong>{candidate.title}</strong>
            {candidate.description && <small>{candidate.description}</small>}
            {readable ? (
              <BookOpen aria-hidden="true" />
            ) : (
              <ArrowUpRight aria-hidden="true" />
            )}
          </button>
          <IconButton
            label={action}
            className="tiny-button"
            disabled={readable ? pending("open") : saving || active}
            onClick={
              readable
                ? openOriginal
                : () =>
                    void collect([candidate.candidateId], candidate.candidateId)
            }
          >
            {savingTarget === candidate.candidateId || active ? (
              <CircleNotch className="spin" />
            ) : readable ? (
              <ArrowUpRight />
            ) : (
              <BookmarkSimple />
            )}
          </IconButton>
        </div>
        {error?.target === candidate.candidateId && (
          <p
            className="inline-error source-error"
            role="alert"
            ref={collectionFeedback}
          >
            {error.message}
          </p>
        )}
      </div>
    );
  };
  const collectFeedback = (target: string) =>
    error?.target === target ? (
      <p className="inline-error" role="alert" ref={collectionFeedback}>
        {error.message}
      </p>
    ) : null;
  return (
    <DocumentPane
      label={t("话题详情")}
      className={compare ? "thread-modal comparing" : "thread-modal"}
      onClose={onClose}
    >
      <header className="thread-toolbar">
        <IconButton label={t("关闭")} onClick={onClose}>
          <ArrowLeft />
        </IconButton>
        {sample && <span className="sample-label">{t("示例话题")}</span>}
        {report.sections.length > 1 && (
          <nav className="reply-jump-nav" aria-label={t("成员回复")}>
            {report.sections.map((section) => (
              <button
                key={section.sectionId}
                aria-busy={isRunning(section.state)}
                aria-label={advisorName(sectionAdvisor(section))}
                title={advisorName(sectionAdvisor(section))}
                onClick={() => {
                  const reply = scroll.current?.querySelector<HTMLElement>(
                    `[data-section="${section.sectionId}"]`,
                  );
                  if (reply && scroll.current) {
                    reply.scrollIntoView({ block: "start", inline: "nearest" });
                    reply.focus({ preventScroll: true });
                  }
                }}
              >
                <Avatar id={sectionAdvisor(section)} small />
              </button>
            ))}
          </nav>
        )}

        {!sample && (
          <button
            className="thread-progress"
            aria-label={t("成员回执")}
            title={t("成员回执")}
            aria-expanded={receipts}
            onClick={() => {
              if (!receipts) scroll.current?.scrollTo(0, 0);
              setReceipts(!receipts);
            }}
          >
            {report.sections.filter((s) => !!s.rawReply).length}/
            {report.sections.length}
          </button>
        )}
        <span className="thread-spacer" />
        {isRunning(report.status) ? (
          <IconButton
            label={t("停止话题")}
            className="danger-text"
            disabled={pending("stop")}
            onClick={() =>
              void runAction("stop", () =>
                bridge.cancelFocusSearch(report.taskId),
              )
            }
          >
            {pending("stop") ? (
              <CircleNotch className="spin" />
            ) : (
              <StopCircle />
            )}
          </IconButton>
        ) : (
          ["failed", "partial", "stopped"].includes(report.status ?? "") && (
            <IconButton
              label={t("再次提问")}
              disabled={workspace.pending("composer")}
              onClick={onAskAgain}
            >
              <ArrowClockwise />
            </IconButton>
          )
        )}
        {report.sections.length > 1 && (
          <IconButton
            label={t("并排比较")}
            className="compare-mode"
            aria-pressed={compare}
            onClick={() => {
              setCompare(!compare);
              scroll.current?.scrollTo(0, 0);
            }}
          >
            <Columns />
          </IconButton>
        )}
        {!sample && (
          <MoreMenu label={t("更多操作")}>
            {!demo && allCandidates.length > 0 && (
              <>
                <button
                  disabled={saving}
                  onClick={() => {
                    setSelecting(!selecting);
                    setSelected(new Set());
                  }}
                >
                  <Checks />
                  {t(selecting ? "取消选择" : "选择来源")}
                </button>
                <button
                  disabled={saving || !available(allCandidates).length}
                  onClick={() => void collect(available(allCandidates), "all")}
                >
                  <BookmarkSimple />
                  {t("收取全部")}
                </button>
              </>
            )}
            <button className="danger-text" onClick={onDelete}>
              <Trash />
              {t("删除话题")}
            </button>
          </MoreMenu>
        )}
      </header>
      {modelAuthorization && (
        <div className="thread-connection-feedback">
          <ModelRecovery issue={modelAuthorization} onOpen={onModelRecovery} />
        </div>
      )}
      {actionError && (
        <p className="inline-error thread-action-error" role="alert">
          {actionError}
        </p>
      )}
      <div className="thread-scroll" ref={scroll}>
        <div className="thread-question">
          <div className="topic-meta">
            <Time value={report.createdAt} />
          </div>
          <h1>{report.question}</h1>
        </div>
        {receipts && (
          <section className="receipt-panel" aria-label={t("成员回执")}>
            {report.sections.map((section) => (
              <div className="receipt-item" key={section.sectionId}>
                <div className="receipt-row">
                  <Avatar id={sectionAdvisor(section)} small />
                  <strong>{advisorName(sectionAdvisor(section))}</strong>
                  <span
                    className={
                      section.state === "failed" ? "receipt-error" : ""
                    }
                  >
                    {section.cancelled
                      ? t("已停止")
                      : stateLabel(section.state)}
                  </span>
                  {isRunning(section.state) && (
                    <IconButton
                      label={tf(
                        "停止 {0}",
                        advisorName(sectionAdvisor(section)),
                      )}
                      disabled={pending(`stop:${section.sectionId}`)}
                      onClick={() =>
                        void runAction(`stop:${section.sectionId}`, () =>
                          bridge.cancelAdvisorRun(
                            report.taskId,
                            section.sectionId,
                          ),
                        )
                      }
                    >
                      {pending(`stop:${section.sectionId}`) ? (
                        <CircleNotch className="spin" />
                      ) : (
                        <StopCircle />
                      )}
                    </IconButton>
                  )}
                </div>
                {sectionRecovery(section)}
                {!hasConnectionIssue(section) &&
                  (section.error ||
                    section.processingIssue ||
                    section.citationExtraction?.error) && (
                    <p className="receipt-reason">
                      <WarningCircle />
                      {section.failureStage && (
                        <b>
                          {t(
                            {
                              preparation: "提问翻译",
                              bridge: "浏览器桥梁",
                              platform: "平台账号",
                              sources: "引用收取",
                              processing: "阅读处理",
                            }[section.failureStage],
                          )}{" "}
                          ·{" "}
                        </b>
                      )}
                      {section.error ||
                        section.processingIssue ||
                        section.citationExtraction?.error}
                    </p>
                  )}
                {section.rawReply && (
                  <div className="receipt-source-state">
                    {t("引用")} ·{" "}
                    {stateLabel(section.citationExtraction?.state)}
                  </div>
                )}
              </div>
            ))}
            <div className="receipt-actions">
              {!isRunning(report.status) && (
                <button
                  className="text-button"
                  disabled={pending("files")}
                  onClick={() =>
                    void runAction("files", () =>
                      bridge.revealResult("search", report.taskId),
                    )
                  }
                >
                  <FileText />
                  {t("结果文件")}
                </button>
              )}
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
          </section>
        )}
        {savingTarget === "all" && <CircleNotch className="spin" />}
        {collectFeedback("all")}
        <div className="reply-list">
          {report.sections.map((section) => (
            <article
              className="full-reply"
              tabIndex={-1}
              data-section={section.sectionId}
              aria-label={advisorName(sectionAdvisor(section))}
              key={section.sectionId}
              data-advisor={sectionAdvisor(section)}
            >
              <div className="reply-author">
                <Avatar id={sectionAdvisor(section)} />
                <div className="reply-byline">
                  <strong title={advisorName(sectionAdvisor(section))}>
                    {t(advisorById(sectionAdvisor(section)).name)}
                  </strong>
                  <span>
                    {t(sourceProfiles[section.platform].name)}
                    {section.finishedAt && (
                      <>
                        {" "}
                        · <Time value={section.finishedAt} />
                      </>
                    )}
                  </span>
                </div>
                {section.state === "failed" && (
                  <WarningCircle className="receipt-error" />
                )}
                {section.rawReply && section.readingReply && (
                  <IconButton
                    label={t(
                      original.has(section.sectionId) ? "阅读版本" : "原文",
                    )}
                    className={
                      original.has(section.sectionId) ? "showing-original" : ""
                    }
                    onClick={() =>
                      setOriginal((old) => toggle(old, section.sectionId))
                    }
                  >
                    <Translate />
                  </IconButton>
                )}
                {(section.rawReply ||
                  (!demo && section.candidates.length > 0)) && (
                  <MoreMenu label={t("更多操作")}>
                    {section.rawReply && (
                      <button
                        aria-expanded={prompt.has(section.sectionId)}
                        onClick={() =>
                          setPrompt(toggle(prompt, section.sectionId))
                        }
                      >
                        <FileText />
                        {t("实际提问")}
                      </button>
                    )}
                    {!demo && section.candidates.length > 0 && (
                      <button
                        disabled={
                          saving || !available(section.candidates).length
                        }
                        onClick={() =>
                          void collect(
                            available(section.candidates),
                            section.sectionId,
                          )
                        }
                      >
                        <BookmarkSimple />
                        {t("收取这些来源")}
                      </button>
                    )}
                  </MoreMenu>
                )}
              </div>
              <div className="reply-body">
                {section.rawReply ? (
                  <>
                    {prompt.has(section.sectionId) && (
                      <div className="submitted-question">
                        <span>
                          {section.promptLanguage === "en" ? "English" : "中文"}
                        </span>
                        <p>{section.platformPrompt || section.prompt}</p>
                      </div>
                    )}
                    <Markdown
                      linkAction={
                        demo || selecting || original.has(section.sectionId)
                          ? undefined
                          : (url) => {
                              const match = section.candidates.find(
                                (c) => c.url === url,
                              );
                              if (!match) return null;
                              const record = submitted.get(match.postKey);
                              const saved =
                                record && readings.get(record.taskId);
                              const readable =
                                saved &&
                                (saved.reportState !== "processing" ||
                                  saved.materials?.some((m) => m.source));
                              return (
                                <IconButton
                                  className="inline-citation"
                                  label={
                                    readable
                                      ? t("阅读")
                                      : record
                                        ? t("收取中")
                                        : t("收取")
                                  }
                                  disabled={!readable && (saving || !!record)}
                                  onClick={() =>
                                    readable && saved
                                      ? onRead(saved.taskId)
                                      : void collect(
                                          [match.candidateId],
                                          match.candidateId,
                                        )
                                  }
                                >
                                  {readable ? (
                                    <BookOpen />
                                  ) : record ||
                                    savingTarget === match.candidateId ? (
                                    <CircleNotch className="spin" />
                                  ) : (
                                    <BookmarkSimple />
                                  )}
                                </IconButton>
                              );
                            }
                      }
                    >
                      {original.has(section.sectionId) || !section.readingReply
                        ? section.rawReply
                        : section.readingReply}
                    </Markdown>
                    {section.processingIssue &&
                      !hasConnectionIssue(section) && (
                        <p className="inline-error">
                          {section.processingIssue}
                        </p>
                      )}
                  </>
                ) : (
                  !hasConnectionIssue(section) && (
                    <div
                      className={
                        section.state === "failed"
                          ? "reply-error"
                          : "reply-waiting"
                      }
                    >
                      {section.state === "failed" ? (
                        <WarningCircle />
                      ) : isRunning(section.state) ? (
                        <span className="running-dot" />
                      ) : (
                        <StopCircle />
                      )}
                      <span>{section.error || stateLabel(section.state)}</span>
                    </div>
                  )
                )}
                {!receipts && sectionRecovery(section)}
                {section.candidates.length > 0 && (
                  <div
                    className="reply-sources"
                    role="group"
                    aria-label={tf("{0} 个来源", section.candidates.length)}
                  >
                    {savingTarget === section.sectionId && (
                      <CircleNotch className="spin" />
                    )}
                    {collectFeedback(section.sectionId)}
                    {section.candidates.length <= 2 ||
                    selecting ||
                    target?.anchor === section.sectionId ? (
                      section.candidates.map(source)
                    ) : (
                      <>
                        {source(section.candidates[0])}
                        <details className="extra-sources">
                          <summary>
                            {tf(
                              "另有 {0} 个来源",
                              section.candidates.length - 1,
                            )}
                          </summary>
                          {section.candidates.slice(1).map(source)}
                        </details>
                      </>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
        {!isRunning(report.status) && (
          <div
            className={`thread-end outcome-${outcome}`}
            role="status"
            data-status={outcome}
          >
            <span />
            {outcome === "completed" ? (
              <CheckCircle />
            ) : outcome === "stopped" ? (
              <StopCircle />
            ) : (
              <WarningCircle />
            )}
            <b>{stateLabel(outcome)}</b>
            <span />
          </div>
        )}
      </div>
      {selecting && (
        <div className="selection-bar">
          <IconButton
            label={t("取消选择")}
            disabled={saving}
            onClick={() => {
              setSelecting(false);
              setSelected(new Set());
            }}
          >
            <X />
          </IconButton>
          <span>{tf("已选 {0} 个来源", selected.size)}</span>
          {collectFeedback("selected")}
          <button
            className="primary"
            disabled={!selected.size || saving}
            onClick={() =>
              void collect(
                allCandidates
                  .filter((candidate) => selected.has(candidate.postKey))
                  .map((candidate) => candidate.candidateId),
                "selected",
              )
            }
          >
            {t("收取所选")}
            {savingTarget === "selected" ? (
              <CircleNotch className="spin" />
            ) : (
              <BookmarkSimple />
            )}
          </button>
        </div>
      )}
    </DocumentPane>
  );
}
