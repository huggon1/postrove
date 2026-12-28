import { useLayoutEffect, useRef, useState } from "react";
import {
  SquaresFour,
  Desktop,
  GearSix,
  Globe,
  LinkSimple,
  Sparkle,
  Users,
} from "@phosphor-icons/react";
import { CapabilitySettings } from "../components/CapabilitySettings";
import { SpeechSettings } from "../components/SpeechSettings";
import { ModelSettings } from "../components/ModelSettings";
import { TelegramSettings } from "../components/TelegramSettings";
import { FeishuSettings } from "../components/FeishuSettings";
import { bridge } from "../bridge";
import { selectLanguage, t } from "../i18n";
import { MemberRow, memberConnections } from "./Members";
import { SectionHeading } from "./forms";
import { PlatformHomeButton } from "./PlatformHomeButton";
import { usePlatformStatus } from "./use-platform-status";
import { advisors } from "../../shared/advisor-contracts";
import type { Workspace } from "./use-workspace";
import type { ReactNode } from "react";

const sections = [
  { id: "capabilities", label: "能力地图", icon: SquaresFour },
  { id: "connections", label: "收件连接", icon: LinkSimple },
  { id: "members", label: "AI 成员", icon: Users },
  { id: "models", label: "后台模型", icon: Sparkle },
  { id: "preferences", label: "偏好设置", icon: GearSix },
  { id: "about", label: "关于", icon: Globe },
] as const;
export type SettingsSection = (typeof sections)[number]["id"];
export function Settings({
  workspace,
  section,
  onSection,
  onMember,
  modelRecovery,
  onModelRecoveryHandled,
  onReading,
  updateSection,
}: {
  workspace: Workspace;
  section: SettingsSection;
  onSection(section: SettingsSection): void;
  onMember(connectionId?: string): void;
  modelRecovery?: string;
  onModelRecoveryHandled(): void;
  onReading(): void;
  updateSection: ReactNode;
}) {
  const navigation = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    navigation.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [section, workspace.preferences.language]);
  const [error, setError] = useState("");
  const [homeError, setHomeError] = useState("");
  const [platformStatus, , reloadStatus] = usePlatformStatus(
    section === "members",
  );
  async function telegramAction(operation: () => Promise<{ ok: boolean }>) {
    const reply = await operation();
    if (reply.ok) await workspace.refresh();
    return reply.ok;
  }
  async function preference(
    operation: () => Promise<typeof workspace.preferences>,
  ) {
    setError("");
    try {
      const value = await operation();
      workspace.setPreferences(value);
      selectLanguage(value.language);
    } catch {
      setError(t("设置保存失败"));
    }
  }
  return (
    <div className="settings-layout">
      <nav ref={navigation} className="settings-nav" aria-label={t("设置分类")}>
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-current={section === id ? "page" : undefined}
            onClick={() => {
              onSection(id);
              window.scrollTo(0, 0);
            }}
          >
            <Icon weight={section === id ? "fill" : "regular"} />
            {t(label)}
          </button>
        ))}
      </nav>
      <div className="settings-content">
        {section === "capabilities" && (
          <CapabilitySettings
            workspace={workspace}
            onSection={onSection}
            onMember={onMember}
          />
        )}
        {section === "connections" && (
          <>
            <SectionHeading title={t("收件连接")} />
            <div className="inbox-connections">
              <TelegramSettings
                settings={workspace.settings}
                busy={false}
                onSaveTelegramToken={(token) =>
                  telegramAction(() => workspace.ui.uiSaveTelegramToken(token))
                }
                onClearTelegramBotToken={() =>
                  telegramAction(workspace.ui.uiClearTelegramBotToken)
                }
                onVerifyTelegramBot={() =>
                  telegramAction(workspace.ui.uiVerifyTelegramBot)
                }
                onAuthorizeTelegramChat={(id) =>
                  telegramAction(() => workspace.ui.uiAuthorizeTelegramChat(id))
                }
                onRevokeTelegramChat={(id) =>
                  telegramAction(() => workspace.ui.uiRevokeTelegramChat(id))
                }
                onOpenContent={onReading}
              />
              <FeishuSettings onOpenContent={onReading} />
            </div>
          </>
        )}
        {section === "models" && (
          <ModelSettings
            reauthorize={modelRecovery}
            onReauthorizeHandled={onModelRecoveryHandled}
          />
        )}
        {section === "members" && (
          <>
            <SectionHeading title={t("AI 成员")} />
            {Object.values(platformStatus).some(
              (value) => value.state === "error",
            ) && (
              <div className="platform-status-feedback">
                <p className="inline-error" role="alert">
                  {t("状态读取失败")}
                </p>
                <button
                  className="text-button"
                  onClick={() => void reloadStatus()}
                >
                  {t("重新加载")}
                </button>
              </div>
            )}
            {homeError && (
              <p className="inline-error" role="alert">
                {homeError}
              </p>
            )}
            <div className="settings-members">
              {memberConnections.map((connection) => {
                const status = platformStatus[connection.connectionId];
                return (
                  <div
                    className="settings-member-card"
                    key={connection.connectionId}
                  >
                    <MemberRow
                      overview
                      connection={connection}
                      status={status}
                      onOpen={() => onMember(connection.connectionId)}
                      tools={
                        status?.signedIn && (
                          <PlatformHomeButton
                            connectionId={connection.connectionId}
                            onError={setHomeError}
                          />
                        )
                      }
                    >
                      {advisors
                        .filter(
                          (advisor) =>
                            advisor.connectionId === connection.connectionId &&
                            workspace.members?.enabled.includes(advisor.id),
                        )
                        .map((advisor) => (
                          <span className="enabled-language" key={advisor.id}>
                            {t(
                              advisor.language === "en"
                                ? "英文专家"
                                : "中文专家",
                            )}
                          </span>
                        ))}
                    </MemberRow>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {section === "preferences" && (
          <>
            <SectionHeading title={t("偏好设置")} />
            <div className="preference-group">
              <label className="preference-row">
                <span>
                  <Globe />
                  {t("界面语言")}
                </span>
                <select
                  aria-label={t("界面语言")}
                  value={workspace.preferences.language}
                  onChange={(event) =>
                    void preference(() =>
                      bridge.saveLanguage(event.target.value as "zh-CN" | "en"),
                    )
                  }
                >
                  <option value="zh-CN">简体中文</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="preference-row">
                <span>
                  <Globe />
                  {t("阅读语言")}
                </span>
                <select
                  aria-label={t("阅读语言")}
                  value={workspace.preferences.readingLanguage}
                  onChange={(event) =>
                    void preference(() =>
                      bridge.saveReadingLanguage(
                        event.target.value as "zh-CN" | "en" | "app",
                      ),
                    )
                  }
                >
                  <option value="app">{t("跟随界面")}</option>
                  <option value="zh-CN">简体中文</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="preference-row">
                <span>
                  <Desktop />
                  {t("任务浏览器")}
                </span>
                <select
                  aria-label={t("任务浏览器")}
                  value={
                    workspace.preferences.taskBrowserVisible
                      ? "visible"
                      : "headless"
                  }
                  onChange={(event) =>
                    void preference(() =>
                      bridge.saveTaskBrowserVisible(
                        event.target.value === "visible",
                      ),
                    )
                  }
                >
                  <option value="headless">{t("后台运行")}</option>
                  <option value="visible">{t("显示窗口")}</option>
                </select>
              </label>
              <SpeechSettings />
            </div>
            {error && (
              <p className="inline-error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
        {section === "about" && (
          <>
            <SectionHeading title={t("关于")} />
            {updateSection}
          </>
        )}
      </div>
    </div>
  );
}
