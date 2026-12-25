import { useEffect, useState, useMemo, useCallback } from "react";
import {
  ArrowRight,
  BookmarkSimple,
  ChatCircle,
  Check,
  MagnifyingGlass,
  SidebarSimple,
  Clock,
  GearSix,
  NotePencil,
  ClockCounterClockwise,
  Plus,
  Users,
  X,
} from "@phosphor-icons/react";
import type { AdvisorId } from "../shared/advisor-contracts";

import type {
  Follow,
  FocusSearchReport,
} from "../shared/focus-search-contracts";
import { normalizeSchedule } from "../shared/schedules";
import type { RecordDeletion, RecordRef } from "../shared/deletion-contracts";
import { exampleData } from "../shared/example";
import type { UiForwardingReport } from "./product-ui";
import { bridge } from "./bridge";
import { t, tf, useLanguage } from "./i18n";
import {
  useApplicationUpdates,
  UpdateExperience,
  UpdateSettings,
} from "./components/ApplicationUpdates";
import { useWorkspace } from "./workspace/use-workspace";
import { IconButton, Time, isRunning } from "./workspace/ui";
import { Members } from "./workspace/Members";
import {
  Composer,
  TopicCard,
  TopicThread,
  sectionAdvisor,
} from "./workspace/Topics";
import { useSessionDraft } from "./workspace/use-session-draft";
import { ConfirmDialog } from "./workspace/forms";
import { CollectLink, ReadingLibrary, ReadingView } from "./workspace/Reading";
import { ScheduleEditor, ScheduleList } from "./workspace/Schedules";
import { Settings, type SettingsSection } from "./workspace/Settings";
import "./workspace/workspace.css";
import "./workspace/settings.css";
import "./workspace/details.css";
import "./workspace/desk.css";
import { Find, type Destination, type SearchTarget } from "./workspace/Find";

type DocumentView = { id: string; key?: string; target?: SearchTarget };
type Sample = {
  reports: FocusSearchReport[];
  library: UiForwardingReport[];
  follows: [];
};
type Page = Destination | "settings";
export function App() {
  const language = useLanguage();
  const [thread, setThread] = useState<
    DocumentView & { sample?: Sample; receipts?: boolean }
  >();
  const [reading, setReading] = useState<DocumentView>();
  const sample = thread?.sample;
  function previewTopic() {
    const { topic, tasks } = exampleData(
      language,
      (_, art) => `../assets/${art}-lab.svg`,
    );
    const library = tasks.map<UiForwardingReport>(
      ({ taskId, materialId, materials, source, phase }) => ({
        taskId,
        materialId,
        materials,
        sourceIdentity: source.sourceIdentity,
        sourceUrl: source.sourceUrl,
        platform: source.platform,
        title: materials[0].title,
        summary: materials[0].summary,
        fetchedAt: source.fetchedAt,
        reportState: "complete",
        stageLabel: phase,
        outputLanguage: language,
      }),
    );
    setThread({
      id: topic.reportId,
      sample: { reports: [topic], library, follows: [] },
    });
  }
  const workspace = useWorkspace();
  const updates = useApplicationUpdates();
  const [collapsed, setCollapsed] = useState(false);
  const [archive, setArchive] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [wide, setWide] = useState(
    () => matchMedia("(min-width: 936px)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(min-width: 936px)");
    const sync = () => setWide(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  function navigate(to: Page) {
    setThread(undefined);
    setReading(undefined);
    setArchive(false);
    setPage(to);
  }
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        event.isComposing
      )
        return;
      const key = event.key.toLowerCase();
      if (document.querySelector("dialog[open], .thread-modal .selection-bar"))
        return;
      if (key === "k") setFinding(true);
      else if (key === "\\" && matchMedia("(min-width: 936px)").matches)
        setCollapsed((previous) => !previous);
      else if (key === "n") {
        navigate("topics");
        requestAnimationFrame(() =>
          document.getElementById("message")?.focus(),
        );
      } else if (["1", "2", "3"].includes(key))
        navigate(
          (["topics", "reading", "schedules"] as const)[Number(key) - 1],
        );
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const [question, setQuestion] = useSessionDraft("composer.question", "");
  const [readingQuery, setReadingQuery] = useSessionDraft("reading.query", "");
  const [page, setPage] = useState<Page>("topics"),
    [settingsSection, setSettingsSection] =
      useState<SettingsSection>("connections");
  const [modelRecovery, setModelRecovery] = useState<string>();
  const [memberOpen, setMemberOpen] = useState(false),
    [memberConnection, setMemberConnection] = useState<string>();
  const [recipients, setRecipients] = useState<AdvisorId[]>(),
    [filter, setFilter] = useState("all");
  const [link, setLink] = useState<{ url?: string }>(),
    [schedule, setSchedule] = useState<{ value?: Follow }>();
  const [undo, setUndo] = useState<RecordDeletion[]>([]);
  const [pendingDelete, setPendingDelete] = useState<RecordRef>();
  const [pendingQuestion, setPendingQuestion] = useState<FocusSearchReport>();
  const [seen, setSeen] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem("postrove.read-topics") || "{}");
    } catch {
      return {};
    }
  });
  const scope = sample ?? workspace;
  const active =
    thread &&
    scope.reports.find(
      (report) => report.reportId === thread.id || report.taskId === thread.id,
    );
  const reader =
    reading && scope.library.find((report) => report.taskId === reading.id);
  const inDocument = !!(active || reader);
  const showArchive =
    archive && wide && page === "topics" && !!workspace.reports.length;
  const docked = wide && !collapsed && !showArchive;
  useEffect(() => {
    if (!reader) setExpanded(false);
  }, [!!reader]);
  const enabled = workspace.members?.enabled;
  useEffect(() => {
    workspace.setError("");
  }, [thread, reading, !!link, !!schedule, memberOpen, workspace.setError]);
  useEffect(() => {
    if (enabled)
      setRecipients((old) =>
        enabled.length
          ? (old?.filter((id) => enabled.includes(id)) ?? enabled)
          : undefined,
      );
  }, [enabled?.join(",")]);
  useEffect(() => {
    if (!active || sample) return;
    setSeen((old) => ({
      ...old,
      [active.reportId]: active.finishedAt || active.createdAt,
    }));
  }, [active?.reportId, active?.finishedAt]);
  useEffect(() => {
    localStorage.setItem("postrove.read-topics", JSON.stringify(seen));
  }, [seen]);
  useEffect(() => {
    if (!undo.length) return;
    const timer = setTimeout(
      () =>
        setUndo((old) =>
          old.filter((entry) => Date.parse(entry.expiresAt) > Date.now()),
        ),
      Math.max(
        0,
        Math.min(...undo.map((entry) => Date.parse(entry.expiresAt))) -
          Date.now(),
      ),
    );
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    void bridge
      .recordDeletions()
      .then((reply) => {
        if (reply.ok) setUndo(reply.value);
      })
      .catch(() => {});
  }, []);
  const unread = useCallback(
    (report: FocusSearchReport) =>
      !!report.finishedAt && seen[report.reportId] !== report.finishedAt,
    [seen],
  );
  const openTopic = useCallback((id: string, receipt = false) => {
    setReading(undefined);
    setThread({ id, receipts: receipt });
  }, []);
  const openReading = (id: string, target?: SearchTarget) =>
    setReading({ id, target });
  const cards = useMemo(() => {
    const month = new Intl.DateTimeFormat(language, {
      year: "numeric",
      month: "long",
    });
    let previous = "";
    return workspace.reports
      .filter((report) =>
        docked
          ? true
          : filter === "unread"
            ? unread(report)
            : filter !== "scheduled" || report.origin === "follow",
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((report) => {
        const group = month.format(new Date(report.createdAt));
        const heading = group !== previous ? group : undefined;
        previous = group;
        return (
          <TopicCard
            compact={docked}
            current={active?.reportId === report.reportId}
            month={heading}
            key={report.reportId}
            report={report}
            unread={unread(report)}
            onOpen={openTopic}
          />
        );
      });
  }, [
    workspace.reports,
    unread,
    filter,
    openTopic,
    docked,
    language,
    active?.reportId,
  ]);
  const history = (
    <div className="topic-feed" aria-label={t("话题列表")}>
      {cards}
      {!cards.length && !workspace.loading && !!workspace.reports.length && (
        <div className="empty-state">
          <ChatCircle />
          <h2>
            {t(filter === "unread" ? "未读话题都看完了" : "还没有定时话题")}
          </h2>
        </div>
      )}
    </div>
  );
  const openMembers = (connectionId?: string) => {
    setMemberConnection(connectionId);
    setMemberOpen(true);
  };
  const openModelRecovery = (id: string) => {
    setModelRecovery(id);
    setSettingsSection("models");
    navigate("settings");
  };
  const populateQuestion = (report: FocusSearchReport) => {
    if (workspace.pending("composer")) return;
    setQuestion(report.question);
    setRecipients(
      report.sections.map(sectionAdvisor).filter((id) => enabled?.includes(id)),
    );
    navigate("topics");
    setPendingQuestion(undefined);
    requestAnimationFrame(() => {
      const input = document.getElementById("message");
      input?.scrollIntoView({ block: "center" });
      input?.focus();
    });
  };
  async function remove(ref: RecordRef) {
    const active =
      ref.kind === "search"
        ? isRunning(
            workspace.reports.find((report) => report.reportId === ref.id)
              ?.status,
          )
        : isRunning(
            workspace.content.tasks.find(
              (task) =>
                task.taskId ===
                workspace.library.find((item) => item.materialId === ref.id)
                  ?.taskId,
            )?.status,
          );
    if (active) {
      workspace.setError("");
      setPendingDelete(ref);
      return;
    }
    await performRemove(ref);
  }
  async function performRemove(ref: RecordRef) {
    await workspace.run(async () => {
      const reply = await bridge.deleteRecord(ref);
      if (reply.ok && reply.value) {
        const deletion = reply.value;
        setUndo((old) => [...old, deletion]);
        setPendingDelete(undefined);
        if (ref.kind === "search") {
          setThread(undefined);
          setReading(undefined);
        }
        if (ref.kind === "parsed") setReading(undefined);
      }
      return reply;
    });
  }
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const next = workspace.follows
    .filter((follow) => !follow.paused && follow.nextRunAt)
    .sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!))[0];
  const zone = next && normalizeSchedule(next.schedule).timeZone;
  const fresh =
    page === "topics" && !workspace.reports.length && !workspace.loading;
  const heading = t(
    {
      topics: showArchive ? "历史" : "话题",
      reading: "阅读",
      schedules: "定时发送",
      settings: "设置",
    }[page],
  );
  return (
    <>
      <header className={collapsed ? "topbar collapsed" : "topbar"}>
        <div className="topbar-inner">
          <div className="rail-head">
            <button
              className="brand"
              aria-label={t("Postrove 话题首页")}
              onClick={() => navigate("topics")}
            >
              <span className="brand-symbol" aria-hidden="true">
                <img src="../assets/postrove-mark.svg" alt="" />
              </span>
              <span>Postrove</span>
            </button>
            <IconButton
              label={t(collapsed ? "展开侧栏" : "收起侧栏")}
              aria-expanded={!collapsed}
              className="sidebar-toggle"
              onClick={() => setCollapsed(!collapsed)}
            >
              <SidebarSimple />
            </IconButton>
          </div>
          <button
            className="find-trigger"
            aria-label={t("搜索")}
            onClick={() => setFinding(true)}
            aria-keyshortcuts="Meta+k Control+k"
          >
            <MagnifyingGlass />
            <span>{t("搜索")}</span>
            <kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          <nav className="main-nav" aria-label={t("主导航")}>
            {(
              [
                { id: "topics", label: "话题", icon: NotePencil },
                { id: "reading", label: "阅读", icon: BookmarkSimple },
                { id: "schedules", label: "定时发送", icon: Clock },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={
                  page === id && !inDocument && !showArchive ? "active" : ""
                }
                aria-label={t(label)}
                title={collapsed ? t(label) : undefined}
                aria-current={
                  page === id && !inDocument && !showArchive
                    ? "page"
                    : undefined
                }
                onClick={() => {
                  navigate(id);
                  if (id === "topics")
                    requestAnimationFrame(() =>
                      document.getElementById("message")?.focus(),
                    );
                }}
              >
                <Icon />
                <span>{t(id === "topics" ? "发起话题" : label)}</span>
                {id === "topics" &&
                  !docked &&
                  workspace.reports.some(unread) && (
                    <i className="unread-dot" aria-hidden="true" />
                  )}
              </button>
            ))}
          </nav>
          {wide &&
            !collapsed &&
            !!workspace.reports.length &&
            (page !== "settings" || inDocument) && (
              <aside className="history-rail">
                <button
                  className="history-toggle"
                  aria-pressed={!docked}
                  onClick={() => {
                    navigate("topics");
                    setArchive(docked);
                    window.scrollTo(0, 0);
                  }}
                >
                  <ClockCounterClockwise />
                  {t("历史")}
                  <ArrowRight />
                </button>
                {docked && history}
              </aside>
            )}
          <div className="top-actions">
            <IconButton label={t("管理成员")} onClick={() => openMembers()}>
              <Users />
              <span>{t("管理成员")}</span>
            </IconButton>
            <IconButton
              label={t("设置")}
              className={page === "settings" ? "active" : ""}
              onClick={() => navigate("settings")}
            >
              <GearSix />
              <span>{t("设置")}</span>
            </IconButton>
          </div>
        </div>
      </header>
      <main
        className={`page ${page !== "topics" ? "one-column" : ""}`}
        data-page={page}
      >
        <section
          key={page}
          className={
            page === "topics" && docked && !fresh
              ? "main-column launch"
              : "main-column"
          }
          inert={inDocument}
        >
          <div className="page-heading">
            <div>
              <h1>{heading}</h1>
              {page !== "settings" && !fresh && (
                <span className="heading-count">
                  {page === "topics"
                    ? workspace.reports.length
                    : page === "schedules"
                      ? workspace.follows.length
                      : workspace.library.length}
                </span>
              )}
            </div>
            {page === "topics" && !fresh && !docked ? (
              <div className="filter-tabs">
                {[
                  { id: "all", label: "全部" },
                  { id: "unread", label: "未读" },
                  { id: "scheduled", label: "定时" },
                ].map((item) => (
                  <button
                    key={item.id}
                    className={filter === item.id ? "on" : ""}
                    aria-pressed={filter === item.id}
                    onClick={() => setFilter(item.id)}
                  >
                    {t(item.label)}
                  </button>
                ))}
              </div>
            ) : page === "reading" ? (
              <button className="primary" onClick={() => setLink({})}>
                <Plus />
                {t("添加链接")}
              </button>
            ) : page === "schedules" ? (
              <button className="primary" onClick={() => setSchedule({})}>
                <Plus />
                {t("新建定时消息")}
              </button>
            ) : null}
          </div>
          {workspace.error && !link && !schedule && (
            <div className="workspace-error" role="alert">
              <span>{workspace.error}</span>
              <button
                className="text-button"
                disabled={workspace.busy}
                onClick={() => void workspace.retry()}
              >
                {t(workspace.errorIsRead ? "重新加载" : "重试")}
              </button>
              <IconButton
                label={t("关闭")}
                onClick={() => workspace.setError("")}
              >
                <X />
              </IconButton>
            </div>
          )}
          {page === "topics" && (
            <>
              {fresh && (
                <FirstTopic
                  previewTopic={previewTopic}
                  members={!!enabled?.length}
                  openMembers={() => openMembers()}
                  openModels={() => {
                    setSettingsSection("models");
                    navigate("settings");
                  }}
                />
              )}
              {docked && !fresh && !workspace.loading && (
                <div className="launch-intro">
                  <img src="../assets/postrove-mark.svg" alt="" />
                  <h2>{t("有什么想问问大家的？")}</h2>
                </div>
              )}
              {!showArchive && (
                <Composer
                  quiet={docked && !fresh}
                  question={question}
                  onQuestion={setQuestion}
                  workspace={workspace}
                  selected={recipients ?? []}
                  onSelected={setRecipients}
                  onMembers={() => openMembers()}
                  onModelRecovery={openModelRecovery}
                  onLink={(url) => setLink({ url })}
                  onSent={(id) => openTopic(id)}
                />
              )}
              {!showArchive && next && (
                <button
                  className="next-schedule"
                  onClick={() => setSchedule({ value: next })}
                >
                  <Clock />
                  <Time value={next.nextRunAt!} timeZone={zone} />
                  <small className="next-schedule-zone">{zone}</small>
                  <strong>{next.question}</strong>
                </button>
              )}
              {workspace.loading && (
                <div className="loading-state" role="status">
                  {t("载入中…")}
                </div>
              )}
              {!docked && history}
            </>
          )}
          {page === "reading" && (
            <ReadingLibrary
              query={readingQuery}
              onQuery={setReadingQuery}
              workspace={workspace}
              onOpen={openReading}
              onDelete={(id) => void remove({ kind: "parsed", id })}
            />
          )}
          {page === "schedules" && (
            <ScheduleList
              workspace={workspace}
              onEdit={(value) => setSchedule({ value })}
            />
          )}
          {page === "settings" && (
            <Settings
              workspace={workspace}
              section={settingsSection}
              onSection={setSettingsSection}
              onMember={openMembers}
              modelRecovery={modelRecovery}
              onModelRecoveryHandled={() => setModelRecovery(undefined)}
              onReading={() => setPage("reading")}
              updateSection={
                <UpdateSettings
                  updates={updates}
                  onTasks={() => {
                    const job = updates.view?.jobs[0];
                    if (job?.kind === "search") openTopic(job.id, true);
                    else if (job) openReading(job.id);
                  }}
                  onLater={() => setPage("topics")}
                />
              }
            />
          )}
        </section>
      </main>
      {finding && (
        <Find
          workspace={scope}
          sample={!!sample}
          onClose={() => setFinding(false)}
          onOpen={(destination, id, match) => {
            setFinding(false);
            // A second match in the same document needs fresh scroll and language state.
            const jump = { id, target: match, key: crypto.randomUUID() };
            if (destination === "reading") {
              if (!active) setPage("reading");
              setReading(jump);
              return;
            }
            setReading(undefined);
            navigate(destination);
            if (destination === "topics") {
              setThread({ ...jump, sample });
            } else {
              setThread(undefined);
              setSchedule({
                value: workspace.follows.find((f) => f.followId === id),
              });
            }
          }}
        />
      )}
      {inDocument && (
        <div className={`desk-panes${expanded ? " expanded" : ""}`}>
          {active && (
            <TopicThread
              workspace={workspace}
              report={active}
              key={thread.key ?? active.taskId}
              target={thread.target}
              sample={sample?.library}
              initialReceipts={thread.receipts}
              onClose={() => {
                setThread(undefined);
                setReading(undefined);
              }}
              readingId={reader?.taskId}
              onRead={openReading}
              onDelete={() =>
                void remove({ kind: "search", id: active.reportId })
              }
              onModelRecovery={openModelRecovery}
              onAskAgain={() => {
                if (question.trim() && question !== active.question)
                  setPendingQuestion(active);
                else populateQuestion(active);
              }}
            />
          )}
          {reader && (
            <ReadingView
              workspace={workspace}
              sample={!!sample}
              report={reader}
              key={reading.key ?? reader.taskId}
              expanded={expanded}
              onExpand={
                active ? () => setExpanded((value) => !value) : undefined
              }
              target={reading.target}
              onClose={() => setReading(undefined)}
            />
          )}
        </div>
      )}
      {pendingQuestion && (
        <ConfirmDialog
          title={t("替换现有草稿")}
          confirmLabel={t("替换草稿")}
          cancelLabel={t("保留草稿")}
          onClose={() => setPendingQuestion(undefined)}
          onConfirm={() => populateQuestion(pendingQuestion)}
        >
          <p>{pendingQuestion.question}</p>
        </ConfirmDialog>
      )}
      {memberOpen && (
        <Members
          workspace={workspace}
          initial={memberConnection}
          onClose={() => setMemberOpen(false)}
        />
      )}
      {link && (
        <CollectLink
          workspace={workspace}
          initial={link.url}
          onClose={() => setLink(undefined)}
          onAdded={() => {
            if (link.url) setQuestion("");
            setLink(undefined);
            setPage("reading");
          }}
          onConnections={() => {
            setLink(undefined);
            setSettingsSection("connections");
            navigate("settings");
          }}
        />
      )}
      {schedule && (
        <ScheduleEditor
          workspace={workspace}
          value={schedule.value}
          onMembers={() => {
            setMemberConnection(undefined);
            setMemberOpen(true);
          }}
          onClose={() => setSchedule(undefined)}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title={t("停止并删除")}
          cancelLabel={t("保留记录")}
          confirmLabel={t("停止并删除")}
          busy={workspace.busy}
          error={workspace.error}
          onConfirm={() => performRemove(pendingDelete)}
          onClose={() => {
            workspace.clearError();
            setPendingDelete(undefined);
          }}
        />
      )}
      <div className="toast-stack">
        {undo.map((entry) => (
          <div className="toast" role="status" key={entry.operationId}>
            <Check />
            {t("已删除")}
            <button
              className="text-button"
              disabled={workspace.pending(`undo:${entry.operationId}`)}
              onClick={() =>
                void workspace.booleanAction(async () => {
                  const reply = await bridge.undoDeletion(entry.operationId);
                  if (reply.ok)
                    setUndo((old) =>
                      old.filter(
                        (item) => item.operationId !== entry.operationId,
                      ),
                    );
                  return reply;
                }, `undo:${entry.operationId}`)
              }
            >
              {t("撤销")}
            </button>
            {workspace.errorFor(`undo:${entry.operationId}`) && (
              <span role="alert">
                {workspace.errorFor(`undo:${entry.operationId}`)}
              </span>
            )}
          </div>
        ))}
      </div>
      <UpdateExperience
        updates={updates}
        onOpen={() => {
          setSettingsSection("about");
          navigate("settings");
        }}
      />
    </>
  );
}

function FirstTopic({
  previewTopic,
  members,
  openMembers,
  openModels,
}: {
  previewTopic(): void;
  members: boolean;
  openMembers(): void;
  openModels(): void;
}) {
  const [needsModel, setNeedsModel] = useState(false);
  useEffect(() => {
    let live = true;
    bridge
      .capabilityView()
      .then((view) => {
        if (live) setNeedsModel(!view.model);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="first-topic">
      <div>
        <h2>{t("发起第一个话题")}</h2>
        {needsModel && (
          <button onClick={openModels}>
            <span>{t("后台模型")}</span>
            <ArrowRight />
          </button>
        )}
        {!members && (
          <button onClick={openMembers}>
            <span>{t("添加成员")}</span>
            <ArrowRight />
          </button>
        )}
        {!needsModel && members && (
          <button onClick={() => document.getElementById("message")?.focus()}>
            <span>{t("发起话题")}</span>
            <ArrowRight />
          </button>
        )}
        <button onClick={previewTopic}>
          <span>{t("打开示例话题")}</span>
          <ArrowRight />
        </button>
      </div>
      <button
        className="sample-folio"
        onClick={previewTopic}
        aria-label={t("示例话题")}
      >
        <img src="../assets/folio.webp" alt="" />
      </button>
    </div>
  );
}
