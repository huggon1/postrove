import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  CircleNotch,
  PaperPlaneTilt,
  ShieldCheck,
  TelegramLogo,
  User,
} from "@phosphor-icons/react";
import type { BotChannel } from "../../shared/bot-contracts";
import { t, tf } from "../i18n";
import { Modal, ModalHeader } from "../workspace/ui";
import { ConfirmDialog, Feedback, SetupSteps } from "../workspace/forms";
import {
  hasSessionDraft,
  useSessionDraft,
} from "../workspace/use-session-draft";

const channels = {
  telegram: {
    name: "Telegram",
    title: "Telegram 接入",
    icon: <TelegramLogo weight="fill" />,
    section: "telegram-settings",
    steps: ["连接 Bot"],
    replace: "更换 Token",
    clear: "清除 Token",
    failure: "操作未完成，请检查 Token、网络和聊天状态后重试。",
  },
  feishu: {
    name: "飞书",
    title: "飞书接入",
    icon: (
      <svg viewBox="0 0 32 32" fill="none">
        <path fill="#36bda6" d="M4 4a23 23 0 0 0 16 9l-4 6C8 17 4 11 4 4Z" />
        <path fill="#367bf1" d="M1 11c7 6 16 7 25 3C20 27 9 26 1 11Z" />
        <path
          fill="#6965ed"
          d="M5 25c8-1 12-4 16-12 2-4 5-5 8-3l2 2-3 1C24 26 16 30 5 25Z"
        />
      </svg>
    ),
    section: "bot-settings",
    steps: ["连接机器人", "应用权限"],
    replace: "更换应用",
    clear: "清除配置",
    failure: "机器人操作未完成",
  },
};

type Reply = Promise<boolean | { ok: boolean; message?: string }>;
type Command = () => Reply;
type BotView = {
  configured?: boolean;
  connected?: boolean;
  identity?: string;
  error?: string;
  authorized: Chat[];
  pending: Chat[];
};
type BotCommands = {
  verify: Command;
  clear: Command;
  authorize(id: string): Reply;
  revoke(id: string): Reply;
};

export function useBotConnection(
  channel: BotChannel,
  options: {
    busy?: boolean;
    discardSecret(): void;
    onClear?(): void;
    onClose?(): void;
  },
) {
  const [open, setOpen] = useState(false);
  const key = `${channel}.step`;
  const [step, setStep, discardStep] = useSessionDraft<number | "manage">(
    key,
    0,
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = pending || !!options.busy;
  const start = (configured?: boolean) => {
    if (!hasSessionDraft(key)) setStep(configured ? "manage" : 0);
    setError("");
    setOpen(true);
  };
  const finish = () => {
    if (busy) return;
    setOpen(false);
    setError("");
    options.onClose?.();
  };
  const complete = () => {
    options.discardSecret();
    discardStep();
    finish();
  };
  const cleared = () => {
    options.discardSecret();
    options.onClear?.();
    setStep(0);
  };
  async function action(work: Command) {
    setError("");
    setPending(true);
    try {
      const result = await work();
      const reply =
        typeof result === "boolean"
          ? { ok: result, message: undefined }
          : result;
      if (!reply.ok) setError(reply.message ?? t(channels[channel].failure));
      return reply.ok;
    } catch {
      setError(t(channels[channel].failure));
      return false;
    } finally {
      setPending(false);
    }
  }
  const save = async (work: Command) => {
    if (await action(work)) {
      options.discardSecret();
      setStep(1);
    }
  };
  return {
    channel,
    open,
    step,
    setStep,
    busy,
    error,
    setError,
    action,
    start,
    finish,
    complete,
    cleared,
    save,
  };
}
type Flow = ReturnType<typeof useBotConnection>;

export function BotCredentials({
  flow,
  save,
  disabled,
  invalid,
  children,
}: {
  flow: Flow;
  save: Command;
  disabled: boolean;
  invalid?: string;
  children: ReactNode;
}) {
  return (
    <form
      className="setup-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) flow.setError(invalid);
        else void flow.save(save);
      }}
    >
      {children}
      <button
        className="primary full-width"
        type="submit"
        disabled={flow.busy || disabled}
      >
        {flow.busy ? <CircleNotch className="spin" /> : <ShieldCheck />}
        {t(flow.busy ? "正在验证…" : "保存并验证")}
      </button>
    </form>
  );
}

export function BotIdentity({ name }: { name: string }) {
  return (
    <div className="verified-bot">
      <CheckCircle />
      <strong>{name}</strong>
    </div>
  );
}

type Chat = { chatId: string; label: string };
function ChatAuthorizations({
  authorized,
  pending,
  busy,
  onAuthorize,
  onRevoke,
}: {
  authorized: Chat[];
  pending: Chat[];
  busy: boolean;
  onAuthorize(id: string): void;
  onRevoke(chat: Chat): void;
}) {
  const group = (chats: Chat[], granted: boolean) => (
    <section className="chat-group">
      <h4>{t(granted ? "已授权聊天" : "待授权聊天")}</h4>
      {chats.map((chat) => (
        <div
          className={`chat-option ${granted ? "authorized" : ""}`}
          key={chat.chatId}
        >
          <span className="chat-avatar" aria-hidden="true">
            {granted ? <ShieldCheck /> : <User />}
          </span>
          <span className="chat-identity">
            <strong>{chat.label}</strong>
            {chat.label !== chat.chatId && <small>{chat.chatId}</small>}
          </span>
          <button
            className={
              granted ? "text-button danger-text" : "secondary small-primary"
            }
            disabled={busy}
            aria-label={tf(granted ? "撤销 {0} 授权" : "授权 {0}", chat.label)}
            onClick={() =>
              granted ? onRevoke(chat) : onAuthorize(chat.chatId)
            }
          >
            {t(granted ? "撤销授权" : "授权")}
          </button>
        </div>
      ))}
    </section>
  );
  return (
    <div className="chat-authorizations">
      {!!authorized.length && group(authorized, true)}
      {!!pending.length && group(pending, false)}
      {!authorized.length && !pending.length && (
        <div className="discover-chat" role="status">
          <span className="state-symbol">
            <PaperPlaneTilt />
          </span>
          <span>{t("等待发现聊天")}</span>
        </div>
      )}
    </div>
  );
}

function SetupFooter({
  flow,
  configured,
  done,
}: {
  flow: Flow;
  configured?: boolean;
  done: boolean;
}) {
  const { step, setStep, setError, busy, complete, finish } = flow;
  if (step === "manage") return null;
  return (
    <footer className="setup-footer">
      {configured && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => setStep("manage")}
        >
          {t("管理连接")}
        </button>
      )}
      {step > 0 && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setStep(step - 1);
            setError("");
          }}
        >
          <ArrowLeft />
          {t("上一步")}
        </button>
      )}
      <button
        className="text-button"
        disabled={busy}
        onClick={done ? complete : finish}
      >
        {t(done ? "完成" : "稍后继续")}
      </button>
    </footer>
  );
}

function connectionStatus(status: BotView) {
  if (status.connected) return t("正在接收");
  if (status.error) return t("连接异常");
  return t(status.configured ? "已配置" : "未连接");
}

export function BotConnection({
  flow,
  status,
  commands,
  chatHint,
  queue,
  children,
  onOpenContent,
}: {
  flow: Flow;
  status: BotView;
  commands: BotCommands;
  chatHint: ReactNode;
  queue?: ReactNode;
  children: ReactNode;
  onOpenContent(): void;
}) {
  const { channel, open, step, setStep, busy, action, error } = flow;
  const config = channels[channel];
  const symbol = (
    <span className={`channel-symbol ${channel}`} aria-hidden="true">
      {config.icon}
    </span>
  );
  const name = t(config.name);
  const title = t(config.title);
  const identity = status.identity || name;
  const chatStep = config.steps.length;
  const done = step === chatStep + 1;
  const [confirmation, setConfirmation] = useState<{
    title: string;
    target: string;
    action: Command;
    clear?: boolean;
  }>();
  const chats = (
    <ChatAuthorizations
      authorized={status.authorized}
      pending={status.pending}
      busy={busy}
      onAuthorize={(id) => void action(() => commands.authorize(id))}
      onRevoke={(chat) =>
        setConfirmation({
          title: t("撤销聊天授权"),
          target: chat.label,
          action: () => commands.revoke(chat.chatId),
        })
      }
    />
  );

  function renderStage() {
    if (step === "manage")
      return (
        <>
          <div className="bot-management-head">
            <BotIdentity name={identity} />
            <button
              className="secondary small-primary"
              disabled={busy}
              onClick={() => void action(commands.verify)}
            >
              {busy ? <CircleNotch className="spin" /> : <ShieldCheck />}
              {t("验证连接")}
            </button>
          </div>
          {status.error && !error && (
            <Feedback error>{t(status.error)}</Feedback>
          )}
          {chats}
          {queue}
          <div className="config-actions">
            <button className="primary" onClick={() => setStep(chatStep)}>
              {t("添加聊天")}
              <ArrowRight />
            </button>
            <button className="secondary" onClick={() => setStep(0)}>
              {t("查看接入步骤")}
            </button>
          </div>
          <details className="config-details maintenance">
            <summary>{t("维护")}</summary>
            <div className="maintenance-actions">
              <button className="text-button" onClick={() => setStep(0)}>
                {t(config.replace)}
              </button>
              <button
                className="text-button danger-text"
                disabled={busy}
                onClick={() =>
                  setConfirmation({
                    title: t(config.clear),
                    target: identity,
                    clear: true,
                    action: commands.clear,
                  })
                }
              >
                {t(config.clear)}
              </button>
            </div>
          </details>
        </>
      );
    if (step === chatStep)
      return (
        <>
          <BotIdentity name={identity} />
          <h3>{t("授权聊天")}</h3>
          <div className="instruction-note">{chatHint}</div>
          {chats}
          <button
            className="primary full-width"
            disabled={busy || !status.authorized.length}
            onClick={() => setStep(chatStep + 1)}
          >
            {t("继续")}
            <ArrowRight />
          </button>
        </>
      );
    if (done)
      return (
        <div className="setup-complete">
          <span className="success-orbit">
            <CheckCircle weight="fill" />
          </span>
          <h3>{t("接入已配置")}</h3>
          <BotIdentity name={identity} />
          <button
            className="primary"
            onClick={() => {
              flow.complete();
              onOpenContent();
            }}
          >
            {t("查看阅读内容")}
            <ArrowRight />
          </button>
        </div>
      );
    return children;
  }

  return (
    <section className={config.section} aria-label={name}>
      <button
        className={`inbox-card telegram-summary ${channel}`}
        aria-expanded={open}
        onClick={() => flow.start(status.configured)}
      >
        {symbol}
        <h3>{name}</h3>
        <span
          className={`connection-pill ${status.connected ? "connected" : ""}`}
        >
          <i />
          {connectionStatus(status)}
        </span>
        {status.identity && (
          <span className="inbox-identity">{status.identity}</span>
        )}
        <span className="inbox-card-bottom">
          <span>{t(status.configured ? "管理连接" : "开始配置")}</span>
          <ArrowRight />
        </span>
      </button>
      {open && (
        <Modal
          label={title}
          className="connection-modal bot-modal"
          onClose={flow.finish}
        >
          <ModalHeader
            title={title}
            leading={symbol}
            onClose={flow.finish}
            closeDisabled={busy}
          />
          <div className="bot-workspace">
            {step !== "manage" && (
              <SetupSteps
                items={[...config.steps, "授权聊天", "完成配置"].map(t)}
                current={step}
              />
            )}
            <div className="setup-stage">
              {renderStage()}
              {error && !confirmation && <Feedback error>{error}</Feedback>}
            </div>
            <SetupFooter
              flow={flow}
              configured={status.configured}
              done={done}
            />
          </div>
        </Modal>
      )}
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          cancelLabel={t("保留配置")}
          busy={busy}
          error={error}
          onClose={() => {
            setConfirmation(undefined);
            flow.setError("");
          }}
          onConfirm={async () => {
            if (await action(confirmation.action)) {
              if (confirmation.clear) flow.cleared();
              setConfirmation(undefined);
            }
          }}
        >
          {confirmation.target}
        </ConfirmDialog>
      )}
    </section>
  );
}
