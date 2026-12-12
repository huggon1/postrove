import { ArrowUpRight } from "@phosphor-icons/react";
import { bridge } from "../bridge";
import { useSessionDraft } from "../workspace/use-session-draft";
import { t } from "../i18n";
import { SecretField } from "../workspace/forms";
import {
  BotConnection,
  BotCredentials,
  useBotConnection,
} from "./BotConnection";
import type { UiSettings } from "../product-ui";

export interface TelegramSettingsProps {
  settings?: UiSettings;
  busy: boolean;
  onSaveTelegramToken: (token: string) => Promise<boolean>;
  onClearTelegramBotToken: () => Promise<boolean>;
  onVerifyTelegramBot: () => Promise<boolean>;
  onAuthorizeTelegramChat: (id: string) => Promise<boolean>;
  onRevokeTelegramChat: (id: string) => Promise<boolean>;
  onOpenContent: () => void;
}

export function TelegramSettings(props: TelegramSettingsProps) {
  const telegram = props.settings?.telegram;
  const [token, setToken, discardSecret] = useSessionDraft(
    "telegram.token",
    "",
  );
  const flow = useBotConnection("telegram", {
    busy: props.busy,
    discardSecret,
  });
  const identity = telegram?.botUsername
    ? `@${telegram.botUsername}`
    : undefined;
  return (
    <BotConnection
      flow={flow}
      status={{
        configured: telegram?.configured,
        connected: telegram?.connected,
        error: telegram?.error,
        identity,
        authorized: telegram?.chats ?? [],
        pending: telegram?.pendingChats ?? [],
      }}
      commands={{
        verify: props.onVerifyTelegramBot,
        clear: props.onClearTelegramBotToken,
        authorize: props.onAuthorizeTelegramChat,
        revoke: props.onRevokeTelegramChat,
      }}
      onOpenContent={props.onOpenContent}
      chatHint={
        <>
          <p>
            {t(
              "向你的 Bot 发送 /start。选择出现的聊天并授权，再发送新的链接。",
            )}
          </p>
          {telegram?.botUsername && (
            <button
              className="text-button"
              onClick={() =>
                void bridge.openRepositoryLink(
                  `https://t.me/${telegram.botUsername}`,
                )
              }
            >
              {identity}
              <ArrowUpRight />
            </button>
          )}
        </>
      }
    >
      <BotCredentials
        flow={flow}
        save={() => props.onSaveTelegramToken(token.trim())}
        disabled={!token.trim()}
        invalid={
          /^\d{5,20}:[A-Za-z0-9_-]{20,200}$/.test(token.trim())
            ? undefined
            : t("Telegram Bot Token 格式无效")
        }
      >
        <h3>{t("连接 Bot")}</h3>
        <div className="instruction-note">
          <p>
            {t(
              "在 Telegram 中打开 BotFather，发送 /newbot，按提示创建 Bot 并复制 Token。",
            )}
          </p>
          <button
            type="button"
            className="text-button"
            onClick={() =>
              void bridge.openRepositoryLink("https://t.me/BotFather")
            }
          >
            {t("打开 BotFather")}
            <ArrowUpRight />
          </button>
        </div>
        <SecretField
          label="Bot Token"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder={
            telegram?.configured
              ? t("输入新的 Token")
              : t("粘贴 BotFather 提供的 Token")
          }
          disabled={flow.busy}
          required
        />
      </BotCredentials>
    </BotConnection>
  );
}
