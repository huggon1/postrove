import { useSnapshot } from "../use-snapshot";
import { useState } from "react";
import { Globe, Check } from "@phosphor-icons/react";
import { bridge } from "../bridge";
import { t } from "../i18n";
import type { CapabilityView } from "../../shared/capability-contracts";
import type { PlatformAccountStatus } from "../../shared/ipc-contracts";
import { PlatformHomeButton } from "../workspace/PlatformHomeButton";
import type { Workspace } from "../workspace/use-workspace";
import type { SettingsSection } from "../workspace/Settings";
import { usePlatformStatus } from "../workspace/use-platform-status";
import { Modal, ModalHeader } from "../workspace/ui";
import { SectionHeading } from "../workspace/forms";
import {
  capabilityPlatforms,
  capabilityGroups,
  type CapabilityPlatform,
  type CapabilityRequirement,
} from "../workspace/capability-groups";

import {
  siX,
  siXiaohongshu,
  siYoutube,
  siReddit,
  siBilibili,
  siGithub,
} from "simple-icons";

const logos = {
  x: siX,
  xiaohongshu: siXiaohongshu,
  youtube: siYoutube,
  reddit: siReddit,
  bilibili: siBilibili,
  github: siGithub,
};
function PlatformMark({ id }: { id: CapabilityPlatform["id"] }) {
  return (
    <span className={"capability-mark " + id} aria-hidden="true">
      {id === "web" ? (
        <Globe />
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={logos[id].path} />
        </svg>
      )}
    </span>
  );
}

export function CapabilitySettings({
  workspace,
  onSection,
  onMember,
}: {
  workspace: Workspace;
  onSection(section: SettingsSection): void;
  onMember(connectionId?: string): void;
}) {
  const [view, setView] = useState<CapabilityView>();
  const [platformStatus, , reloadPlatformStatus] = usePlatformStatus();
  const [bilibili, setBilibili] = useState<PlatformAccountStatus>();
  const [selected, setSelected] = useState<CapabilityPlatform>();
  const [groupName, setGroupName] = useState<string>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const reloadStatus = () => {
    void reloadPlatformStatus();
    setReloadCount((count) => count + 1);
  };
  useSnapshot(
    async (signal) => {
      try {
        const [next, bili] = await Promise.all([
          bridge.capabilityView(),
          bridge.readingSiteStatus("bilibili"),
        ]);
        if (signal.aborted) return;
        setView(next);
        if (bili.ok) setBilibili(bili.value);
        setError(bili.ok ? "" : bili.message);
      } catch {
        if (!signal.aborted) setError(t("状态读取失败"));
      }
    },
    [reloadCount],
  );
  function signedIn(platform: CapabilityPlatform) {
    return platform.id === "bilibili"
      ? bilibili?.signedIn
      : "connection" in platform
        ? platformStatus[platform.connection]?.signedIn
        : false;
  }
  async function configure(requirement: CapabilityRequirement) {
    if (!selected) return;
    if (requirement.id === "account" && selected.id === "bilibili") {
      setError("");
      setPending(true);
      try {
        const result = await bridge.loginReadingSite("bilibili");
        if (!result.ok) setError(result.message);
        else {
          const status = await bridge.readingSiteStatus("bilibili");
          if (status.ok) setBilibili(status.value);
        }
      } catch {
        setError(t("平台登录操作未完成，请稍后重试"));
      } finally {
        setPending(false);
      }
      return;
    }
    if (requirement.id === "chrome") {
      setError("");
      try {
        await bridge.openChromeDownload();
      } catch {
        setError(t("操作未完成，请重试"));
      }
      return;
    }
    closePlatform();
    if (requirement.id === "model") onSection("models");
    else if (requirement.id === "speech") {
      onSection("preferences");
      requestAnimationFrame(() => {
        const row = document.getElementById("speech-settings");
        row?.scrollIntoView({ block: "nearest" });
        row?.focus({ preventScroll: true });
      });
    } else if (requirement.id === "reader") onSection("about");
    else onMember("connection" in selected ? selected.connection : undefined);
  }
  const accountReadError =
    selected &&
    "connection" in selected &&
    platformStatus[selected.connection]?.state === "error"
      ? platformStatus[selected.connection]?.error
      : "";
  const selectedGroups =
    selected && view
      ? capabilityGroups(
          selected,
          view,
          !!signedIn(selected),
          workspace.members?.enabled || [],
        )
      : [];
  const selectedGroup = selectedGroups.find(
    (group) => group.name === groupName,
  );
  function closePlatform() {
    setGroupName(undefined);
    setSelected(undefined);
  }
  function requirements(items: CapabilityRequirement[]) {
    return (
      <div className="capability-requirements">
        {items.map((requirement) => (
          <div className="capability-requirement" key={requirement.id}>
            <span>
              {t(requirement.label)}
              {requirement.id === "account" &&
                selected?.id === "bilibili" &&
                bilibili?.account && (
                  <small className="platform-account-name">
                    {bilibili.account.name}
                  </small>
                )}
            </span>
            {requirement.ready &&
              requirement.id === "account" &&
              selected?.id === "bilibili" && (
                <PlatformHomeButton
                  connectionId="bilibili"
                  onError={setError}
                />
              )}
            {requirement.ready ? (
              <Check className="is-ready" aria-label={t("已配置")} />
            ) : (
              <button
                className="text-button"
                disabled={pending}
                onClick={() => void configure(requirement)}
              >
                {t(
                  requirement.id === "reader"
                    ? "更新应用"
                    : requirement.id === "chrome"
                      ? "安装 Chrome"
                      : requirement.id === "speech"
                        ? "安装"
                        : requirement.id === "account"
                          ? "连接账号"
                          : requirement.id === "experts"
                            ? "启用专家"
                            : "配置",
                )}
              </button>
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <>
      <SectionHeading
        title={t("能力地图")}
        action={
          <div className="capability-key">
            <span className="is-ready">{t("已配置")}</span>
            <span>{t("待配置")}</span>
          </div>
        }
      />

      {(error ||
        Object.values(platformStatus).some((item) => item.state === "error")) &&
        !selected && (
          <div className="platform-status-feedback">
            <p className="inline-error" role="alert">
              {error || t("状态读取失败")}
            </p>
            <button className="text-button" onClick={reloadStatus}>
              {t("重新加载")}
            </button>
          </div>
        )}
      {!view && !error ? (
        <p role="status">{t("正在读取…")}</p>
      ) : (
        view && (
          <div className="capability-grid">
            {capabilityPlatforms.map((platform) => {
              const groups = capabilityGroups(
                platform,
                view,
                !!signedIn(platform),
                workspace.members?.enabled || [],
              );
              return (
                <section
                  key={platform.id}
                  className="capability-card"
                  aria-label={t(platform.name)}
                >
                  <h3>
                    <PlatformMark id={platform.id} />
                    {t(platform.name)}
                  </h3>
                  <div className="capability-points">
                    {groups.map((group) => (
                      <button
                        key={group.name}
                        className={group.ready ? "is-ready" : ""}
                        aria-label={
                          t(group.name) +
                          " · " +
                          t(group.ready ? "已配置" : "待配置")
                        }
                        aria-haspopup="dialog"
                        onClick={() => {
                          setSelected(platform);
                          setGroupName(group.name);
                        }}
                      >
                        {t(group.name)}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )
      )}
      {selected && selectedGroup && (
        <Modal
          label={t(selectedGroup.name)}
          className="connection-modal capability-modal capability-setup-modal"
          onClose={closePlatform}
        >
          <ModalHeader
            leading={<PlatformMark id={selected.id} />}
            title={t(selected.name) + " · " + t(selectedGroup.name)}
            onClose={closePlatform}
          />
          <div className="capability-detail">
            {[false, true].map((ready) => {
              const items = selectedGroup.requirements.filter(
                (item) => item.ready === ready,
              );
              return items.length ? (
                <section
                  className="capability-group"
                  key={String(ready)}
                  data-configuration={ready ? "ready" : "missing"}
                >
                  <div className="capability-group-head">
                    <h3>{t(ready ? "已配置" : "待配置")}</h3>
                  </div>
                  {requirements(items)}
                </section>
              ) : null;
            })}
            {(error || accountReadError) && (
              <div className="platform-status-feedback">
                <p className="inline-error" role="alert">
                  {error || accountReadError}
                </p>
                {(accountReadError || error) && (
                  <button className="text-button" onClick={reloadStatus}>
                    {t("重新加载")}
                  </button>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
