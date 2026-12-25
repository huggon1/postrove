import { useSnapshot } from "../use-snapshot";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CircleNotch,
  PaperPlaneTilt,
  ShieldCheck,
} from "@phosphor-icons/react";
import { bridge } from "../bridge";
import { useSessionDraft } from "../workspace/use-session-draft";
import { t } from "../i18n";
import { Feedback, SecretField } from "../workspace/forms";
import {
  BotConnection,
  BotCredentials,
  BotIdentity,
  useBotConnection,
} from "./BotConnection";
import type { BotStatus } from "../../shared/bot-contracts";

export function FeishuSettings({
  onOpenContent,
}: {
  onOpenContent: () => void;
}) {
  const channel = "feishu" as const;
  const [status, setStatus] = useState<BotStatus>();
  const [manual, setManual] = useSessionDraft("feishu.manual", false);
  const [appId, setAppId, discardAppId] = useSessionDraft("feishu.app-id", ""),
    [secret, setSecret, discardSecret] = useSessionDraft("feishu.secret", "");
  const [now, setNow] = useState(Date.now());
  const registrationSeen = useRef(false);
  const cancelRegistration = () => {
    registrationSeen.current = false;
    void bridge.cancelBotRegistration(channel);
  };
  const flow = useBotConnection(channel, {
    discardSecret,
    onClear: discardAppId,
    onClose: cancelRegistration,
  });
  const { open, step, setStep, busy, setError, action } = flow;
  useSnapshot(async (signal) => {
    try {
      const reply = await bridge.botStatus(channel);
      if (!signal.aborted && reply.ok) setStatus(reply.value);
    } catch {
      if (!signal.aborted) setError(t("机器人操作未完成"));
    }
  }, []);
  useEffect(() => {
    if (!open || manual || step !== 0) return;
    if (status?.registration) registrationSeen.current = true;
    else if (registrationSeen.current && status?.configured) {
      registrationSeen.current = false;
      setStep(1);
    }
  }, [open, manual, step, status]);
  useEffect(() => {
    if (!status?.registration?.expiresAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status?.registration?.expiresAt]);

  const authorized = new Set(status?.authorizedChatIds ?? []);
  const identity = status?.botName || status?.accountId;
  const registration = status?.registration;
  const expired =
    !!registration?.expiresAt && Date.parse(registration.expiresAt) <= now;
  const verify = () => bridge.verifyBot(channel);
  return (
    <BotConnection
      flow={flow}
      status={{
        configured: status?.configured,
        connected: status?.status === "connected",
        error: status?.lastError,
        identity,
        authorized: [...authorized].map((id) => ({
          chatId: id,
          label:
            status?.pendingChats.find((chat) => chat.chatId === id)?.title ||
            id,
        })),
        pending: (status?.pendingChats ?? [])
          .filter((chat) => !authorized.has(chat.chatId))
          .map((chat) => ({ chatId: chat.chatId, label: chat.title })),
      }}
      commands={{
        verify,
        clear: () => bridge.clearBotCredentials(channel),
        authorize: (id) => bridge.authorizeBotChat(channel, id),
        revoke: (id) => bridge.revokeBotChat(channel, id),
      }}
      onOpenContent={onOpenContent}
      chatHint={<p>{t("向机器人发送一条消息，再授权这里出现的聊天。")}</p>}
      queue={
        !!(status?.queued || status?.pendingAcknowledgements) && (
          <div className="bot-queue-status" role="status">
            <span>
              {t("待入队")} <b>{status?.queued}</b>
            </span>
            <span>
              {t("待发送回执")} <b>{status?.pendingAcknowledgements}</b>
            </span>
          </div>
        )
      }
    >
      {step === 0 && (
        <>
          <h3>{t("连接机器人")}</h3>
          <div className="segmented setup-mode">
            <button
              aria-pressed={!manual}
              className={!manual ? "on" : ""}
              onClick={() => {
                setManual(false);
                setError("");
              }}
            >
              {t("扫码创建应用")}
            </button>
            <button
              aria-pressed={manual}
              className={manual ? "on" : ""}
              onClick={() => {
                cancelRegistration();
                setManual(true);
                setError("");
              }}
            >
              {t("使用已有应用")}
            </button>
          </div>
          {manual ? (
            <BotCredentials
              flow={flow}
              disabled={!appId.trim() || !secret.trim()}
              save={() =>
                bridge.saveBotCredentials(channel, {
                  appId: appId.trim(),
                  appSecret: secret.trim(),
                })
              }
            >
              <label className="config-field">
                <span>App ID</span>
                <input
                  aria-label="App ID"
                  autoComplete="off"
                  value={appId}
                  onChange={(event) => setAppId(event.target.value)}
                  disabled={busy}
                  required
                />
              </label>
              <SecretField
                label="App Secret"
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
                disabled={busy}
                required
              />
            </BotCredentials>
          ) : (
            <div className="scan-connection">
              <span className="state-symbol">
                <PaperPlaneTilt />
              </span>
              <p>
                {t(
                  registration?.url
                    ? "打开飞书授权页面并扫码确认，凭据会保存到本机。"
                    : "创建自己的飞书应用机器人，并将事件订阅设为长连接。每个应用由一台 Postrove 接收消息。",
                )}
              </p>
              {registration?.url && !expired ? (
                <>
                  <button
                    className="primary"
                    onClick={() =>
                      void bridge.openRepositoryLink(registration.url!)
                    }
                  >
                    {t("打开扫码授权页面")}
                    <ArrowUpRight />
                  </button>
                  <small>
                    {t("链接到期时间")}{" "}
                    <time dateTime={registration.expiresAt}>
                      {new Date(registration.expiresAt!).toLocaleTimeString()}
                    </time>
                  </small>
                  <button className="text-button" onClick={cancelRegistration}>
                    {t("取消连接")}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void action(() => bridge.startBotRegistration(channel))
                    }
                  >
                    {busy ? <CircleNotch className="spin" /> : <ArrowRight />}
                    {t("扫码创建应用")}
                  </button>
                  {expired && <Feedback error>{t("扫码链接已过期")}</Feedback>}
                </>
              )}
            </div>
          )}
          {registration?.error && (
            <Feedback error>{t(registration.error)}</Feedback>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <BotIdentity name={identity || t("飞书")} />
          <h3>{t("应用权限")}</h3>
          <ul className="permission-list">
            {[
              "启用机器人与单聊接收",
              "开通发送消息和读取历史消息权限",
              "订阅接收消息事件，使用长连接",
              "发布应用",
            ].map((label, index) => (
              <li key={label}>
                <span>{index + 1}</span>
                {t(label)}
              </li>
            ))}
          </ul>
          <button
            className="secondary"
            onClick={() =>
              void bridge.openRepositoryLink("https://open.feishu.cn/app")
            }
          >
            {t("打开飞书开放平台")}
            <ArrowUpRight />
          </button>
          <button
            className="primary full-width"
            disabled={busy}
            onClick={async () => {
              if (await action(verify)) setStep(2);
            }}
          >
            {busy ? <CircleNotch className="spin" /> : <ShieldCheck />}
            {t(busy ? "正在验证…" : "验证连接并继续")}
          </button>
        </>
      )}
    </BotConnection>
  );
}
