import { useState, useId, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle,
  CircleNotch,
  Globe,
  Info,
  Plus,
  ShieldCheck,
  SignOut,
} from "@phosphor-icons/react";
import {
  advisors,
  advisorById,
  allowsGuest,
  advisorRoutes,
  platformConnections,
  legacyAdvisor,
  type Advisor,
  type AdvisorId,
} from "../../shared/advisor-contracts";
import { bridge } from "../bridge";
import { t, tf } from "../i18n";
import { Avatar, IconButton, Modal, ModalHeader, advisorName } from "./ui";
import { ConfirmDialog, Feedback, SetupSteps } from "./forms";
import { PlatformHomeButton } from "./PlatformHomeButton";
import {
  usePlatformStatus,
  platformStatusLabel,
  type PlatformStatus,
} from "./use-platform-status";
import type { Workspace } from "./use-workspace";

export const memberConnections = platformConnections.map((connection) => ({
  ...advisorById(connection.advisorId),
  source: connection.source,
}));
export function MemberRow({
  connection,
  status,
  children,
  tools,
  overview,
  onOpen,
}: {
  connection: (typeof memberConnections)[number];
  status?: PlatformStatus;
  children?: ReactNode;
  tools?: ReactNode;
  overview?: boolean;
  onOpen(): void;
}) {
  const identity = useId();
  const action =
    status?.state === "ready" &&
    !status.signedIn &&
    !allowsGuest(connection.connectionId)
      ? "连接平台"
      : "管理配置";
  return (
    <header className="member-row">
      <button
        className="member-row-main"
        aria-label={t(action)}
        aria-labelledby={
          overview
            ? `${identity} ${identity}-languages ${identity}-status`
            : undefined
        }
        aria-describedby={overview ? undefined : identity}
        title={t(action)}
        onClick={onOpen}
      >
        <Avatar id={connection.id} languageBadge={false} />
        <span className="member-name" id={identity}>
          <strong>{t(connection.name)}</strong>
          <small>
            {t(connection.source)}
            {status?.account?.name && (
              <>
                {" "}
                ·{" "}
                <span className="platform-account-name">
                  {status.account.name}
                </span>
              </>
            )}
          </small>
        </span>
      </button>
      <div className="member-languages" id={`${identity}-languages`}>
        {children}
      </div>
      <span
        id={`${identity}-status`}
        data-state={status?.state ?? "loading"}
        className={
          `connection-pill ` +
          (status?.state === "ready" && status.signedIn ? "connected" : "")
        }
      >
        <i />
        {platformStatusLabel(connection.connectionId, status)}
      </span>
      {tools}
      <ArrowRight className="member-chevron" aria-hidden="true" />
    </header>
  );
}
export function Members({
  workspace,
  onClose,
  initial,
}: {
  workspace: Workspace;
  onClose(): void;
  initial?: string;
}) {
  const [selected, setSelected] = useState(initial);
  const [status, setStatus, reloadStatus] = usePlatformStatus();
  const [disabling, setDisabling] = useState<Advisor>();
  const [busy, setBusy] = useState(false),
    [waiting, setWaiting] = useState(false),
    [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [disconnect, setDisconnect] = useState(false);
  const current = memberConnections.find(
    (item) => item.connectionId === selected,
  );
  async function action(kind: "login" | "check" | "logout" | "home") {
    if (!current) return false;
    setBusy(true);
    setError("");
    try {
      const id = current.connectionId;
      if (kind !== "check") {
        const reply = await {
          login: bridge.loginPlatform,
          home: bridge.openPlatformHome,
          logout: bridge.logoutPlatform,
        }[kind](id);
        if (!reply.ok) {
          setError(reply.message);
          return false;
        }
        if (kind !== "home") setWaiting(kind === "login");
      }
      const check = await bridge.platformStatus(id);
      setStatus((old) => ({
        ...old,
        [id]: check.ok
          ? { ...check.value, state: "ready" }
          : { ...old[id], state: "error", error: t("状态读取失败") },
      }));
      if (!check.ok)
        setError(kind === "check" ? check.message : t("状态读取失败"));
      else if (kind === "check" && !check.value.signedIn)
        setError(t("尚未检测到登录"));
      return check.ok;
    } catch {
      setError(t("平台登录操作未完成，请稍后重试"));
      return false;
    } finally {
      setBusy(false);
      setSigningOut(false);
    }
  }
  async function toggle(advisor: Advisor) {
    const enabled = workspace.members?.enabled ?? [];
    const next = enabled.includes(advisor.id)
      ? enabled.filter((id) => id !== advisor.id)
      : [...enabled, advisor.id];
    setBusy(true);
    setError("");
    try {
      const reply = await bridge.saveAdvisorSettings({ enabled: next });
      if (!reply.ok) setError(reply.message);
      else await workspace.refresh();
      return reply.ok;
    } catch {
      setError(t("设置保存失败"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const choices = (connection: Advisor) => (
    <div className="expert-route-list">
      {advisorRoutes
        .filter((route) => route.connectionId === connection.connectionId)
        .map((route) => (
          <div className="expert-picker" key={route.id}>
            <span className="expert-picker-label">
              {route.platform === "youtube" ? "YouTube" : t("语言专家")}
            </span>
            <div className="expert-options">
              {advisors
                .filter(
                  (advisor) =>
                    advisor.connectionId === connection.connectionId &&
                    advisor.platform === route.platform,
                )
                .map((advisor) => {
                  const active = workspace.members?.enabled.includes(
                    advisor.id,
                  );
                  if (
                    !active &&
                    !allowsGuest(connection.connectionId) &&
                    !status[connection.connectionId]?.signedIn
                  )
                    return null;
                  return (
                    <button
                      key={advisor.id}
                      type="button"
                      role="switch"
                      aria-label={advisorName(advisor.id)}
                      aria-checked={!!active}
                      disabled={
                        busy ||
                        ((status[connection.connectionId]?.state !== "ready" ||
                          !status[connection.connectionId]?.signedIn) &&
                          !allowsGuest(connection.connectionId) &&
                          !active)
                      }
                      className="expert-option"
                      onClick={() =>
                        active ? setDisabling(advisor) : void toggle(advisor)
                      }
                    >
                      <span className="expert-language-symbol">
                        {advisor.language === "en" ? "En" : "中"}
                      </span>
                      <span>
                        <b>
                          {t(
                            advisor.language === "en" ? "英文专家" : "中文专家",
                          )}
                        </b>
                      </span>
                      <span className="expert-option-check">
                        {active ? <Check /> : <Plus />}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
    </div>
  );
  const connected = !!current && status[current.connectionId]?.signedIn;
  const guest = current && !connected && allowsGuest(current.connectionId);
  const accountActions = current && (
    <div className="config-actions member-actions">
      {!connected && (
        <div className="platform-account-notice" role="note">
          <Info aria-hidden="true" />
          <span>{t("使用平台 AI 可能触发账号风控，建议使用小号登录。")}</span>
        </div>
      )}
      {status[current.connectionId]?.state === "error" && (
        <Feedback error>{status[current.connectionId].error}</Feedback>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          (!connected && status[current.connectionId]?.state !== "ready")
        }
        onClick={() => void action(connected ? "home" : "login")}
      >
        {t(connected ? "打开平台" : "打开登录窗口")}
        <ArrowUpRight />
      </button>
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void action("check")}
      >
        {busy ? <CircleNotch className="spin" /> : <ShieldCheck />}
        {t("检查登录状态")}
      </button>
      {connected && (
        <button
          className="text-button danger-text"
          disabled={busy}
          onClick={() => setDisconnect(true)}
        >
          <SignOut />
          {t("退出登录")}
        </button>
      )}
    </div>
  );
  const affected = disabling
    ? workspace.follows.filter((follow) =>
        (
          follow.advisorIds ??
          follow.platforms.map((platform) => legacyAdvisor(platform))
        ).includes(disabling.id),
      )
    : [];
  const pausedCount = affected.filter(
    (follow) =>
      !follow.paused &&
      (
        follow.advisorIds ??
        follow.platforms.map((platform) => legacyAdvisor(platform))
      ).every(
        (id) =>
          id === disabling?.id || !workspace.members?.enabled.includes(id),
      ),
  ).length;
  return (
    <Modal
      label={t("我的成员")}
      className="connection-modal member-modal"
      onClose={onClose}
    >
      <ModalHeader
        title={current ? `${t(current.name)} · ${t("配置")}` : t("我的成员")}
        onClose={onClose}
        leading={
          current && (
            <IconButton
              label={t("返回成员列表")}
              onClick={() => {
                setSelected(undefined);
                setError("");
                setWaiting(false);
              }}
            >
              <ArrowLeft />
            </IconButton>
          )
        }
      />
      {!current ? (
        <div className="member-catalog shared-member-catalog">
          {memberConnections.map((connection) => (
            <section
              key={connection.connectionId}
              className="adapter-group shared-adapter-card"
            >
              <MemberRow
                connection={connection}
                status={status[connection.connectionId]}
                onOpen={() => {
                  setSelected(connection.connectionId);
                  setError("");
                }}
              >
                {choices(connection)}
              </MemberRow>
              {status[connection.connectionId]?.state === "error" && (
                <div className="platform-status-feedback">
                  <p className="inline-error" role="alert">
                    {status[connection.connectionId].error}
                  </p>
                  <button
                    className="text-button"
                    onClick={() => void reloadStatus()}
                  >
                    {t("重新加载")}
                  </button>
                </div>
              )}
            </section>
          ))}
        </div>
      ) : (
        <div className="member-detail">
          <aside className={`connection-identity ${current.platform}`}>
            <Avatar id={current.id} languageBadge={false} />
            <h3>{t(current.name)}</h3>
            <span className="identity-source">{t(current.source)}</span>
            {connected && (
              <span className="platform-account-name">
                {status[current.connectionId]?.account?.name ||
                  t("账号名称待识别")}
                {status[current.connectionId]?.account?.handle && (
                  <small>{status[current.connectionId].account?.handle}</small>
                )}
              </span>
            )}
            {connected && (
              <PlatformHomeButton
                connectionId={current.connectionId}
                onError={setError}
              />
            )}
            <div className="identity-line" />
            <span
              className="identity-status"
              data-state={status[current.connectionId]?.state ?? "loading"}
            >
              {connected && status[current.connectionId]?.state === "ready" ? (
                <CheckCircle />
              ) : (
                <Globe />
              )}
              {platformStatusLabel(
                current.connectionId,
                status[current.connectionId],
              )}
            </span>
          </aside>
          <div className="member-workspace">
            {connected || guest ? (
              <>
                {choices(current)}
                <div className="role-language-route">
                  <span>
                    <small>{t("专家语言")}</small>
                    <b>
                      {advisors
                        .filter(
                          (advisor) =>
                            advisor.connectionId === current.connectionId &&
                            workspace.members?.enabled.includes(advisor.id),
                        )
                        .map((advisor) =>
                          advisor.language === "en" ? "English" : "中文",
                        )
                        .join(" / ") || "—"}
                    </b>
                  </span>
                  <ArrowRight />
                  <span>
                    <small>{t("平台")}</small>
                    <b>{t(current.name)}</b>
                  </span>
                  <ArrowRight />
                  <span>
                    <small>{t("阅读语言")}</small>
                    <b>
                      {(workspace.preferences.readingLanguage === "app"
                        ? workspace.preferences.language
                        : workspace.preferences.readingLanguage) === "en"
                        ? "English"
                        : "中文"}
                    </b>
                  </span>
                </div>
              </>
            ) : (
              <>
                <SetupSteps
                  items={[t("平台登录"), t("启用专家")]}
                  current={0}
                />
                <div className="setup-state">
                  <span className="state-symbol">
                    {waiting ? <CircleNotch className="spin" /> : <Globe />}
                  </span>
                  <h3>{t(waiting ? "等待完成平台登录" : "连接平台账号")}</h3>
                  {status[current.connectionId]?.installed === false && (
                    <p role="status">
                      {t("请先安装 Google Chrome，再打开浏览器登录。")}
                    </p>
                  )}
                </div>
              </>
            )}
            {guest ? (
              <details className="guest-login">
                <summary>{t("登录（可选）")}</summary>
                {accountActions}
              </details>
            ) : (
              accountActions
            )}
            {error && !disconnect && !disabling && (
              <Feedback error>{error}</Feedback>
            )}
          </div>
        </div>
      )}
      {!current && error && !disabling && (
        <div className="member-catalog-feedback">
          <Feedback error>{error}</Feedback>
        </div>
      )}
      {disconnect && (
        <ConfirmDialog
          title={t("退出登录")}
          confirmLabel={t("退出登录")}
          busy={signingOut}
          error={error}
          onClose={() => setDisconnect(false)}
          onConfirm={async () => {
            setSigningOut(true);
            if (await action("logout")) setDisconnect(false);
          }}
        >
          {current && `${t(current.name)} · ${t(current.source)}`}
        </ConfirmDialog>
      )}
      {disabling && (
        <ConfirmDialog
          title={t("停用专家")}
          confirmLabel={t("停用专家")}
          busy={busy}
          error={error}
          onClose={() => setDisabling(undefined)}
          onConfirm={async () => {
            if (await toggle(disabling)) setDisabling(undefined);
          }}
        >
          <p>{advisorName(disabling.id)}</p>
          {affected.length > 0 && (
            <p>
              {tf(
                "影响 {0} 条定时消息，其中 {1} 条将暂停",
                affected.length,
                pausedCount,
              )}
            </p>
          )}
        </ConfirmDialog>
      )}
    </Modal>
  );
}
