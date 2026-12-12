import { useSnapshot } from "../use-snapshot";
import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowRight,
  Check,
  CircleNotch,
  DotsThree,
  Plus,
  ShieldCheck,
  Sparkle,
} from "@phosphor-icons/react";
import {
  defaultPiOptions,
  type ModelReply,
  type ModelView,
  type PiOptions,
  type ThinkingChoice,
} from "../../shared/model-contracts";
import { failureMessages } from "../../shared/task-failure";
import { bridge } from "../bridge";
import { t } from "../i18n";
import { Modal, ModalHeader } from "../workspace/ui";
import { usePopover } from "../workspace/use-popover";
import {
  ConfirmDialog,
  Feedback,
  SectionHeading,
  SecretField,
  SetupSteps,
} from "../workspace/forms";

const customTemplate = JSON.stringify(
  {
    providers: {
      "my-provider": {
        name: "My provider",
        baseUrl: "https://api.example.com/v1",
        api: "openai-completions",
        models: [
          {
            id: "my-model",
            name: "My model",
            reasoning: false,
            input: ["text"],
            contextWindow: 32768,
            maxTokens: 8192,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          },
        ],
      },
    },
  },
  null,
  2,
);

function jsonObject(value: string): PiOptions["apiOptions"] {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
    throw new Error();
  return parsed as PiOptions["apiOptions"];
}

function ConnectionMenu({
  busy,
  onEdit,
  onRemove,
}: {
  busy: boolean;
  onEdit(): void;
  onRemove(): void;
}) {
  const { open, setOpen, root, trigger, panel, style } = usePopover();
  const id = useId();
  const invoke = (operation: () => void) => {
    trigger.current?.focus();
    setOpen(false);
    operation();
  };
  return (
    <div
      className="model-connection-menu"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        } else if (
          ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
        ) {
          event.preventDefault();
          if (!open) {
            if (!busy) setOpen(true);
            return;
          }
          const items = [
            ...root.current!.querySelectorAll<HTMLButtonElement>(
              '[role="menuitem"]',
            ),
          ];
          const index = items.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? items.length - 1
                : (index +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    items.length) %
                  items.length;
          items[next]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="icon-button"
        aria-label={t("连接操作")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-disabled={busy}
        onClick={() => {
          if (!busy) setOpen(!open);
        }}
      >
        <DotsThree />
      </button>
      {open && (
        <div
          id={id}
          className="model-connection-menu-items"
          ref={panel}
          style={style}
          role="menu"
          aria-label={t("连接操作")}
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => invoke(onEdit)}
          >
            {t("编辑配置")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="danger-text"
            disabled={busy}
            onClick={() => invoke(onRemove)}
          >
            {t("移除连接")}
          </button>
        </div>
      )}
    </div>
  );
}

type EditorDraft = {
  candidateId?: string;
  step: number;
  providerId: string;
  connectionMode: "builtin" | "custom";
  modelId: string;
  name: string;
  options: PiOptions;
  apiJson: string;
  customJson: string;
  customProvider: string;
};
const editorDrafts = new Map<string, EditorDraft>();
const emptyEditor = (): EditorDraft => ({
  step: 0,
  providerId: "",
  connectionMode: "builtin",
  modelId: "",
  name: "",
  options: defaultPiOptions(),
  apiJson: "{}",
  customJson: customTemplate,
  customProvider: "my-provider",
});

export function ModelSettings({
  reauthorize,
  onReauthorizeHandled,
}: {
  reauthorize?: string;
  onReauthorizeHandled?(): void;
} = {}) {
  const [view, setView] = useState<ModelView>();
  const observed = useRef(0);
  const [editingConnectionId, setEditingConnectionId] = useState<string>();
  const [editing, setEditing] = useState(false),
    [step, setStep] = useState(0),
    [providerId, setProviderId] = useState("");
  const [connectionMode, setConnectionMode] = useState<"builtin" | "custom">(
    "builtin",
  );
  const [modelId, setModelId] = useState(""),
    [name, setName] = useState("");
  const [options, setOptions] = useState<PiOptions>(defaultPiOptions),
    [apiJson, setApiJson] = useState("{}");
  const [answer, setAnswer] = useState(""),
    [customJson, setCustomJson] = useState(customTemplate),
    [customProvider, setCustomProvider] = useState("my-provider");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [removing, setRemoving] = useState<string>();
  const [errorConnectionId, setErrorConnectionId] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [catalogRefresh, setCatalogRefresh] = useState<
    "pending" | "passed" | "failed"
  >();
  const refreshingCatalog = catalogRefresh === "pending";
  const form = useRef<HTMLFormElement>(null);
  const handledRecovery = useRef<string | undefined>(undefined);
  const fieldId = useId();
  const restoreDraft = (
    draft: EditorDraft,
    selectedId = view?.selected?.id,
    savedEditor = false,
  ) => {
    setStep(
      draft.step > 0 && draft.candidateId !== selectedId
        ? savedEditor
          ? 1
          : 0
        : draft.step,
    );
    setProviderId(draft.providerId);
    setConnectionMode(draft.connectionMode);
    setModelId(draft.modelId);
    setName(draft.name);
    setOptions(draft.options);
    setApiJson(draft.apiJson);
    setCustomJson(draft.customJson);
    setCustomProvider(draft.customProvider);
  };
  const focusField = (field: string) =>
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLElement>(
        `[data-model-field="${field}"]`,
      );
      const details = input?.closest("details");
      if (details) details.open = true;
      input?.focus();
      input?.scrollIntoView({ block: "nearest" });
    });
  const reload = useSnapshot(async (signal) => {
    const revision = ++observed.current;
    try {
      const reply = await bridge.modelView();
      if (signal.aborted || revision !== observed.current) return;
      if (reply.ok) setView(reply.value);
      else setError(t(reply.message));
    } catch {
      if (!signal.aborted && revision === observed.current)
        setError(t("无法读取模型连接"));
    }
  }, []);
  useEffect(() => {
    if (!view?.selected) return;
    const savedDraft =
      editorDrafts.get(view.selected.id) ??
      (view.selected.replacesId
        ? editorDrafts.get(view.selected.replacesId)
        : undefined);
    if (savedDraft) {
      restoreDraft(savedDraft, view.selected.id, true);
      return;
    }
    const pendingNew = editorDrafts.get("new");
    if (
      !editingConnectionId &&
      pendingNew?.candidateId === view.selected.id &&
      pendingNew.providerId === view.selected.providerId &&
      !view.connections.some(
        (connection) => connection.id === view.selected!.id,
      )
    ) {
      setModelId(pendingNew.modelId);
      setName(pendingNew.name);
      setOptions(pendingNew.options);
      setApiJson(pendingNew.apiJson);
      return;
    }
    setModelId(view.selected.modelId ?? "");
    setName(view.selected.name);
    setOptions(view.selected.options);
    setApiJson(JSON.stringify(view.selected.options.apiOptions, null, 2));
  }, [view?.selected?.id]);
  useEffect(() => setAnswer(""), [view?.authPrompt?.id]);
  async function action(
    operation: () => Promise<ModelReply<unknown>>,
    connectionId?: string,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setErrorConnectionId(connectionId);
    try {
      const reply = await operation();
      if (!reply.ok) setError(t(reply.message));
      return reply.ok;
    } catch {
      setError(t("操作未完成，请重试"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function chooseProvider() {
    const custom = connectionMode === "custom";
    if (custom) {
      try {
        jsonObject(customJson);
      } catch {
        const message = t("请填写有效的 JSON 对象");
        setError(message);
        setFieldErrors({ customJson: message });
        focusField("customJson");
        return;
      }
    }
    await action(async () => {
      const reply = await (custom
        ? bridge.configureModelCatalog({
            providerId: customProvider,
            modelsJson: customJson,
          })
        : bridge.selectModelConnection({ providerId }));
      if (!reply.ok) return reply;
      // Never display the previous provider's authentication methods while
      // waiting for a batched workspace notification.
      const next = await bridge.modelView();
      if (!next.ok) return next;
      if (!next.value.selected) throw new Error("Missing model candidate");
      observed.current++;
      setView(next.value);
      setStep(1);
      return reply;
    });
  }
  const selected = view?.selected;
  const selectedMatchesEditor =
    selected &&
    (editingConnectionId
      ? selected.id === editingConnectionId ||
        selected.replacesId === editingConnectionId
      : !selected.replacesId &&
        !view?.connections.some((connection) => connection.id === selected.id));
  useEffect(() => setCatalogRefresh(undefined), [editing, step, selected?.id]);
  async function refreshCatalog(connectionId: string) {
    setCatalogRefresh("pending");
    try {
      const reply = await bridge.refreshModels(connectionId);
      if (reply.ok) setView(reply.value);
      setCatalogRefresh(reply.ok ? "passed" : "failed");
    } catch {
      setCatalogRefresh("failed");
    }
  }
  const provider = view?.providers.find(
    (item) => item.id === selected?.providerId,
  );
  const model = view?.models.find((item) => item.id === modelId);
  const prompt = view?.authPrompt;
  let advanced = false;
  try {
    advanced = Object.keys(JSON.parse(apiJson)).length > 0;
  } catch {
    advanced = true;
  }
  const update = <K extends keyof PiOptions>(key: K, value: PiOptions[K]) => {
    setOptions((old) => ({ ...old, [key]: value }));
    setFieldErrors((old) => ({ ...old, [key]: "" }));
  };
  async function save() {
    if (!selected) return;
    if (!selectedMatchesEditor) {
      setStep(0);
      return;
    }
    const invalid: Record<string, string> = {};
    if (
      options.temperature !== undefined &&
      (!Number.isFinite(options.temperature) ||
        options.temperature < 0 ||
        options.temperature > 2)
    )
      invalid.temperature = t("请输入 0 到 2 之间的数值");
    if (
      options.maxTokens !== undefined &&
      (!Number.isInteger(options.maxTokens) ||
        options.maxTokens < 1 ||
        options.maxTokens > 2_000_000)
    )
      invalid.maxTokens = t("请输入 1 到 2000000 之间的整数");
    setFieldErrors(invalid);
    if (Object.keys(invalid).length) {
      setError("");
      focusField(Object.keys(invalid)[0]);
      return;
    }
    let apiOptions: PiOptions["apiOptions"];
    try {
      apiOptions = jsonObject(apiJson);
    } catch {
      setError(t("请填写有效的 JSON 对象"));
      setFieldErrors({ apiJson: t("请填写有效的 JSON 对象") });
      focusField("apiJson");
      return;
    }
    if (
      await action(() =>
        bridge.saveModel({
          method: "pi",
          connectionId: selected.id,
          modelId,
          name,
          options: { ...options, apiOptions },
        }),
      )
    ) {
      editorDrafts.delete(editingConnectionId ?? "new");
      setEditing(false);
    }
  }
  const currentDraft = (): EditorDraft => ({
    candidateId: selected?.id,
    step,
    providerId: step > 0 ? (selected?.providerId ?? providerId) : providerId,
    connectionMode,
    modelId,
    name,
    options,
    apiJson,
    customJson,
    customProvider,
  });
  const close = (preserve = true) => {
    if (busy || refreshingCatalog) return;
    if (view?.auth === "logging_in") void bridge.cancelModelLogin();
    if (preserve)
      editorDrafts.set(editingConnectionId ?? "new", currentDraft());
    else editorDrafts.delete(editingConnectionId ?? "new");
    setFieldErrors({});
    setEditing(false);
    setAnswer("");
    setError("");
  };
  const checkIsCurrent =
    view?.checkIsCurrent &&
    view.checkConnectionId === view.current?.connectionId &&
    view.checkModelId === view.current?.modelId;
  const checkStatus = !checkIsCurrent
    ? ""
    : view?.check === "running"
      ? t("检查中…")
      : view?.check === "passed"
        ? t("连接检查通过")
        : view?.check === "failed"
          ? t(
              view.checkFailure
                ? failureMessages[view.checkFailure]
                : "模型检查失败，请重试。",
            )
          : view?.check === "cancelled"
            ? t("检查已取消")
            : "";
  const editingTitle = t(editingConnectionId ? "编辑配置" : "模型连接配置");
  const editConnection = async (
    connection: ModelView["connections"][number],
    authentication = false,
  ) => {
    if (
      await action(
        () =>
          bridge.selectModelConnection({
            connectionId: connection.id,
            providerId: connection.providerId,
          }),
        connection.id,
      )
    ) {
      setEditingConnectionId(connection.id);
      const draft = editorDrafts.get(connection.id);
      if (draft) restoreDraft(draft, connection.id, true);
      else {
        const fresh = await bridge.modelView();
        if (fresh.ok && fresh.value.selected) {
          const selected = fresh.value.selected;
          setView(fresh.value);
          setModelId(selected.modelId ?? "");
          setName(selected.name);
          setOptions(selected.options);
          setApiJson(JSON.stringify(selected.options.apiOptions, null, 2));
        }
        setStep(2);
      }
      if (authentication) setStep(1);
      setEditing(true);
    }
  };
  useEffect(() => {
    if (!reauthorize) {
      handledRecovery.current = undefined;
      return;
    }
    if (!view || handledRecovery.current === reauthorize) return;
    handledRecovery.current = reauthorize;
    const connection = view.connections.find((item) => item.id === reauthorize);
    onReauthorizeHandled?.();
    if (connection) void editConnection(connection, true);
  }, [reauthorize, view]);
  return (
    <section className="model-settings" aria-label={t("后台模型")}>
      <SectionHeading
        title={t("后台模型")}
        action={
          <button
            className="primary small-primary"
            disabled={busy || !view}
            onClick={() => {
              setEditingConnectionId(undefined);
              setEditing(true);
              const draft = editorDrafts.get("new");
              if (draft) restoreDraft(draft);
              else restoreDraft(emptyEditor());
              setFieldErrors({});
              setError("");
            }}
          >
            <Plus />
            {t("新建连接")}
          </button>
        }
      />
      {!view &&
        (error ? (
          <button
            className="secondary"
            onClick={() => {
              setError("");
              void reload();
            }}
          >
            {t("重试")}
          </button>
        ) : (
          <div className="loading-state" role="status">
            <CircleNotch className="spin" />
            {t("载入中…")}
          </div>
        ))}
      <div className="model-connection-list" aria-busy={busy}>
        {view?.connections.map((connection) => {
          const current =
            view.current?.method === "pi" &&
            view.current.connectionId === connection.id;
          return (
            <article
              className={`model-connection-card ${current ? "current" : ""}`}
              aria-label={connection.name}
              key={connection.id}
            >
              <div className="model-connection-heading">
                <span className="model-connection-icon">
                  <Sparkle />
                </span>
                <div className="model-connection-name">
                  <h3>{connection.name}</h3>
                  <p>
                    {connection.providerId}
                    {!current && ` · ${connection.modelId}`}
                  </p>
                </div>
                {current ? (
                  <span className="connection-pill model-current-pill">
                    <i />
                    {t("正在使用")}
                  </span>
                ) : (
                  <button
                    className="secondary model-use-button"
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () =>
                          bridge.activateModelConnection({
                            connectionId: connection.id,
                          }),
                        connection.id,
                      )
                    }
                  >
                    {t("使用此连接")}
                  </button>
                )}
                <ConnectionMenu
                  busy={busy}
                  onEdit={() => void editConnection(connection)}
                  onRemove={() => {
                    setError("");
                    setRemoving(connection.id);
                  }}
                />
              </div>
              {current && (
                <>
                  <label className="config-field model-current-model">
                    <span>{t("当前模型")}</span>
                    <select
                      aria-label={t("当前模型")}
                      value={connection.modelId}
                      disabled={busy}
                      onChange={(event) =>
                        void action(
                          () =>
                            bridge.activateModelConnection({
                              connectionId: connection.id,
                              modelId: event.target.value,
                            }),
                          connection.id,
                        )
                      }
                    >
                      {!view.currentModels.some(
                        (item) => item.id === connection.modelId,
                      ) && (
                        <option value={connection.modelId} disabled>
                          {connection.modelId} · {t("目录已变化")}
                        </option>
                      )}
                      {view.currentModels.map((item) => (
                        <option
                          key={item.id}
                          value={item.id}
                          disabled={!item.compatible}
                        >
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="model-check-row">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        void action(
                          view.check === "running"
                            ? bridge.cancelModelCheck
                            : bridge.checkModel,
                          connection.id,
                        )
                      }
                    >
                      {view.check === "running" ? (
                        <CircleNotch className="spin" />
                      ) : (
                        <ShieldCheck />
                      )}
                      {t(
                        view.check === "running" ? "取消连接检查" : "检查连接",
                      )}
                    </button>
                    {checkStatus &&
                      (view.check === "running" ||
                      view.check === "cancelled" ? (
                        <span role="status">{checkStatus}</span>
                      ) : (
                        <Feedback error={view.check === "failed"}>
                          {checkStatus}
                        </Feedback>
                      ))}
                  </div>
                </>
              )}
              {error &&
                errorConnectionId === connection.id &&
                !editing &&
                !removing && <Feedback error>{error}</Feedback>}
            </article>
          );
        })}
      </div>
      {view && !view.current && !view.connections.length && (
        <div className="settings-empty">
          <Sparkle />
          <h3>{t("尚未连接模型")}</h3>
        </div>
      )}
      {error && !errorConnectionId && !editing && !removing && (
        <Feedback error>{error}</Feedback>
      )}
      {editing && (
        <Modal
          label={editingTitle}
          className="connection-modal model-modal"
          onClose={() => close()}
        >
          <ModalHeader
            title={editingTitle}
            onClose={() => close()}
            closeDisabled={busy || refreshingCatalog}
          />
          <div className="model-workspace">
            <SetupSteps
              items={[t("连接方式"), t("认证"), t("模型与参数")]}
              current={step}
            />
            {step === 0 && (
              <>
                <div
                  className="setup-mode model-connection-mode"
                  role="group"
                  aria-label={t("连接方式")}
                >
                  <button
                    type="button"
                    aria-pressed={connectionMode === "builtin"}
                    disabled={busy}
                    onClick={() => {
                      setConnectionMode("builtin");
                      setError("");
                      setFieldErrors({});
                    }}
                  >
                    {t("内置供应商")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={connectionMode === "custom"}
                    disabled={busy}
                    onClick={() => {
                      setConnectionMode("custom");
                      setError("");
                      setFieldErrors({});
                    }}
                  >
                    {t("自定义服务")}
                  </button>
                </div>
                {connectionMode === "builtin" ? (
                  <label className="config-field">
                    <span>{t("供应商")}</span>
                    <select
                      aria-label={t("供应商")}
                      value={providerId}
                      disabled={busy}
                      onChange={(event) => setProviderId(event.target.value)}
                    >
                      <option value="">{t("选择供应商")}</option>
                      {view?.providers
                        .filter((item) => item.builtin)
                        .map((item) => (
                          <option value={item.id} key={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label className="config-field">
                      <span>{t("供应商 ID")}</span>
                      <input
                        value={customProvider}
                        disabled={busy}
                        onChange={(event) =>
                          setCustomProvider(event.target.value)
                        }
                      />
                    </label>
                    <label className="config-field">
                      <span>models.json</span>
                      <textarea
                        aria-label="Pi models.json"
                        data-model-field="customJson"
                        aria-invalid={!!fieldErrors.customJson}
                        aria-describedby={
                          fieldErrors.customJson
                            ? `${fieldId}-customJson`
                            : undefined
                        }
                        className="code-input"
                        rows={10}
                        value={customJson}
                        disabled={busy}
                        onChange={(event) => {
                          setCustomJson(event.target.value);
                          setFieldErrors((old) => ({ ...old, customJson: "" }));
                          setError("");
                        }}
                      />
                      {fieldErrors.customJson && (
                        <span
                          id={`${fieldId}-customJson`}
                          className="field-error"
                        >
                          {fieldErrors.customJson}
                        </span>
                      )}
                    </label>
                  </>
                )}
                <button
                  className="primary full-width"
                  disabled={
                    busy ||
                    (connectionMode === "builtin"
                      ? !providerId
                      : !customProvider.trim() || !customJson.trim())
                  }
                  onClick={() => void chooseProvider()}
                >
                  {t("继续")}
                  <ArrowRight />
                </button>
              </>
            )}
            {step === 1 && (
              <>
                <div className="model-auth-heading">
                  <ShieldCheck />
                  <h3>{provider?.name || selected?.providerId}</h3>
                </div>
                <div className="config-actions">
                  {view?.auth === "logging_in" ? (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => void action(bridge.cancelModelLogin)}
                    >
                      {t("取消登录")}
                    </button>
                  ) : (
                    provider?.authMethods.map((method) => (
                      <button
                        className="secondary"
                        disabled={busy}
                        key={method.type}
                        onClick={() => {
                          editorDrafts.set(
                            editingConnectionId ?? "new",
                            currentDraft(),
                          );
                          void action(() =>
                            bridge.loginModel({ authType: method.type }),
                          );
                        }}
                      >
                        {method.name}
                      </button>
                    ))
                  )}
                </div>
                {view?.authEvents.map((event, index) => (
                  <div className="auth-event" key={index}>
                    {event.type === "auth_url" ? (
                      <>
                        {event.instructions && <p>{event.instructions}</p>}
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void action(() =>
                              bridge.openModelAuthUrl(event.url),
                            )
                          }
                        >
                          {t("打开认证页面")}
                        </button>
                      </>
                    ) : event.type === "device_code" ? (
                      <>
                        <p>
                          {t("在认证页面输入此代码")}{" "}
                          <strong>{event.userCode}</strong>
                        </p>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void action(() =>
                              bridge.openModelAuthUrl(event.verificationUri),
                            )
                          }
                        >
                          {t("打开认证页面")}
                        </button>
                      </>
                    ) : (
                      <>
                        <p>{event.message}</p>
                        {event.links?.map((link) => (
                          <button
                            className="text-button"
                            key={link.url}
                            disabled={busy}
                            onClick={() =>
                              void action(() =>
                                bridge.openModelAuthUrl(link.url),
                              )
                            }
                          >
                            {link.label || t("打开认证页面")}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                ))}
                {prompt && (
                  <form
                    className="model-auth-prompt"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (busy || !answer) return;
                      const value = answer;
                      void action(() =>
                        bridge.respondModelAuth({ id: prompt.id, value }),
                      ).then((ok) => {
                        if (ok) setAnswer("");
                      });
                    }}
                  >
                    {prompt.type === "secret" ? (
                      <SecretField
                        label={prompt.message}
                        disabled={busy}
                        autoFocus
                        value={answer}
                        placeholder={prompt.placeholder}
                        onChange={(event) => setAnswer(event.target.value)}
                      />
                    ) : (
                      <label className="config-field">
                        <span>{prompt.message}</span>
                        {prompt.type === "select" ? (
                          <select
                            disabled={busy}
                            value={answer}
                            onChange={(event) => setAnswer(event.target.value)}
                          >
                            <option value="">{t("请选择")}</option>
                            {prompt.options?.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            disabled={busy}
                            autoComplete="off"
                            autoFocus
                            value={answer}
                            placeholder={prompt.placeholder}
                            onChange={(event) => setAnswer(event.target.value)}
                          />
                        )}
                      </label>
                    )}
                    <button
                      className="primary"
                      type="submit"
                      disabled={busy || !answer}
                      aria-busy={busy}
                    >
                      {busy && (
                        <CircleNotch className="spin" aria-hidden="true" />
                      )}
                      {t("继续认证")}
                    </button>
                  </form>
                )}
                <div className="auth-state" role="status">
                  {view?.auth === "signed_in" ? (
                    <>
                      <CheckCircleIcon />
                      {t("认证已配置")}
                    </>
                  ) : view?.auth === "logging_in" ? (
                    <>
                      <CircleNotch className="spin" />
                      {t("认证中…")}
                    </>
                  ) : (
                    t("请完成认证")
                  )}
                </div>
                {view?.authFailure && (
                  <Feedback error>{t("认证未完成，请重试")}</Feedback>
                )}
                {view?.auth === "signed_in" && (
                  <button
                    className="primary full-width"
                    disabled={busy}
                    onClick={() => setStep(2)}
                  >
                    {t("继续")}
                    <ArrowRight />
                  </button>
                )}
              </>
            )}
            {step === 2 && (
              <form
                ref={form}
                className="model-options-form"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!busy && !refreshingCatalog) void save();
                }}
              >
                <label className="config-field">
                  <span>{t("连接名称")}</span>
                  <input
                    aria-label={t("连接名称")}
                    disabled={busy}
                    maxLength={120}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <div className="config-field">
                  <label htmlFor={`${fieldId}-model`}>{t("模型")}</label>
                  <div className="model-catalog-controls">
                    <select
                      id={`${fieldId}-model`}
                      value={modelId}
                      disabled={busy || refreshingCatalog}
                      onChange={(event) => setModelId(event.target.value)}
                    >
                      <option value="">{t("选择模型")}</option>
                      {modelId && !model && (
                        <option value={modelId} disabled>
                          {modelId} · {t("目录已变化")}
                        </option>
                      )}
                      {view?.models.map((item) => (
                        <option
                          value={item.id}
                          key={item.id}
                          disabled={!item.compatible}
                        >
                          {item.name}
                        </option>
                      ))}
                    </select>
                    {selected?.catalogSource === "builtin" && (
                      <button
                        type="button"
                        className="secondary"
                        aria-busy={refreshingCatalog}
                        disabled={
                          busy ||
                          refreshingCatalog ||
                          !selectedMatchesEditor ||
                          view?.auth !== "signed_in"
                        }
                        onClick={() => void refreshCatalog(selected.id)}
                      >
                        {refreshingCatalog ? (
                          <CircleNotch className="spin" aria-hidden="true" />
                        ) : (
                          <ArrowClockwise aria-hidden="true" />
                        )}
                        {t("刷新目录")}
                      </button>
                    )}
                  </div>
                  {catalogRefresh === "passed" && (
                    <Feedback>{t("Pi 目录已刷新")}</Feedback>
                  )}
                  {catalogRefresh === "failed" && (
                    <Feedback error>{t("模型目录刷新失败")}</Feedback>
                  )}
                </div>
                <div className="reasoning-fields">
                  {(["browser", "reading"] as const).map((role) => {
                    const key =
                      role === "browser"
                        ? "browserThinking"
                        : "readingThinking";
                    return (
                      <label className="config-field" key={role}>
                        <span>
                          {t(
                            role === "browser"
                              ? "浏览任务 Reasoning"
                              : "阅读任务 Reasoning",
                          )}
                        </span>
                        <select
                          aria-label={t(
                            role === "browser"
                              ? "浏览任务 Reasoning"
                              : "阅读任务 Reasoning",
                          )}
                          value={options[key]}
                          disabled={busy || !model || advanced}
                          onChange={(event) =>
                            update(key, event.target.value as ThinkingChoice)
                          }
                        >
                          <option value="task_default">{t("任务默认")}</option>
                          {options[key] !== "task_default" &&
                            !model?.thinkingLevels.includes(options[key]) && (
                              <option value={options[key]} disabled>
                                {options[key]}
                              </option>
                            )}
                          {model?.thinkingLevels.map((level) => (
                            <option key={level}>{level}</option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
                <details className="config-details">
                  <summary>{t("更多任务参数")}</summary>
                  <div className="parameter-grid">
                    <label className="config-field">
                      <span>Temperature</span>
                      <input
                        data-model-field="temperature"
                        disabled={busy}
                        aria-label="Temperature"
                        aria-invalid={!!fieldErrors.temperature}
                        aria-describedby={
                          fieldErrors.temperature
                            ? `${fieldId}-temperature`
                            : undefined
                        }
                        type="number"
                        min="0"
                        max="2"
                        step="0.1"
                        value={options.temperature ?? ""}
                        onChange={(event) =>
                          update(
                            "temperature",
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                          )
                        }
                      />
                      {fieldErrors.temperature && (
                        <span
                          id={`${fieldId}-temperature`}
                          className="field-error"
                          role="alert"
                        >
                          {fieldErrors.temperature}
                        </span>
                      )}
                    </label>
                    <label className="config-field">
                      <span>{t("最大输出 token")}</span>
                      <input
                        data-model-field="maxTokens"
                        disabled={busy}
                        aria-label={t("最大输出 token")}
                        aria-invalid={!!fieldErrors.maxTokens}
                        aria-describedby={
                          fieldErrors.maxTokens
                            ? `${fieldId}-maxTokens`
                            : undefined
                        }
                        type="number"
                        min="1"
                        max="2000000"
                        value={options.maxTokens ?? ""}
                        onChange={(event) =>
                          update(
                            "maxTokens",
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                          )
                        }
                      />
                      {fieldErrors.maxTokens && (
                        <span
                          id={`${fieldId}-maxTokens`}
                          className="field-error"
                          role="alert"
                        >
                          {fieldErrors.maxTokens}
                        </span>
                      )}
                    </label>
                    <label className="config-field">
                      <span>{t("传输方式")}</span>
                      <select
                        value={options.transport}
                        disabled={busy}
                        onChange={(event) =>
                          update(
                            "transport",
                            event.target.value as PiOptions["transport"],
                          )
                        }
                      >
                        {["auto", "sse", "websocket", "websocket-cached"].map(
                          (item) => (
                            <option key={item}>{item}</option>
                          ),
                        )}
                      </select>
                    </label>
                    <label className="config-field">
                      <span>{t("缓存偏好")}</span>
                      <select
                        value={options.cacheRetention}
                        disabled={busy}
                        onChange={(event) =>
                          update(
                            "cacheRetention",
                            event.target.value as PiOptions["cacheRetention"],
                          )
                        }
                      >
                        {["none", "short", "long"].map((item) => (
                          <option key={item}>{item}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </details>
                <details className="config-details">
                  <summary>{t("高级 API 参数")}</summary>
                  <label className="config-field">
                    <span>Pi API options JSON</span>
                    <textarea
                      aria-label="Pi API options JSON"
                      data-model-field="apiJson"
                      disabled={busy}
                      aria-invalid={!!fieldErrors.apiJson}
                      aria-describedby={
                        fieldErrors.apiJson ? `${fieldId}-apiJson` : undefined
                      }
                      className="code-input"
                      rows={7}
                      value={apiJson}
                      onChange={(event) => {
                        setApiJson(event.target.value);
                        setFieldErrors((old) => ({ ...old, apiJson: "" }));
                        setError("");
                      }}
                    />
                  </label>
                  {fieldErrors.apiJson && (
                    <span id={`${fieldId}-apiJson`} className="field-error">
                      {fieldErrors.apiJson}
                    </span>
                  )}
                  {advanced && (
                    <p className="auth-state">{t("Reasoning 由 JSON 控制")}</p>
                  )}
                </details>
                <button
                  className="primary full-width"
                  disabled={
                    busy ||
                    refreshingCatalog ||
                    !selectedMatchesEditor ||
                    !model?.compatible ||
                    !name.trim() ||
                    view?.auth !== "signed_in"
                  }
                  type="submit"
                  aria-busy={busy}
                >
                  {t(editingConnectionId ? "保存连接" : "保存并使用")}
                  {busy ? <CircleNotch className="spin" /> : <Check />}
                </button>
              </form>
            )}
            {error && <Feedback error>{error}</Feedback>}
            <footer className="setup-footer">
              {step > (editingConnectionId ? 1 : 0) && (
                <button
                  className="text-button"
                  disabled={
                    busy || refreshingCatalog || view?.auth === "logging_in"
                  }
                  onClick={() => {
                    setStep(step - 1);
                    setError("");
                  }}
                >
                  {t("上一步")}
                </button>
              )}
              <button
                className="text-button"
                disabled={busy || refreshingCatalog}
                onClick={() => close(false)}
              >
                {t("取消")}
              </button>
            </footer>
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmDialog
          title={t("移除模型连接")}
          confirmLabel={t("移除")}
          busy={busy}
          error={error}
          onClose={() => {
            if (!busy) {
              setRemoving(undefined);
              setError("");
            }
          }}
          onConfirm={async () => {
            if (
              await action(() =>
                bridge.removeModelConnection({ connectionId: removing }),
              )
            )
              setRemoving(undefined);
          }}
        >
          {
            view?.connections.find((connection) => connection.id === removing)
              ?.name
          }
        </ConfirmDialog>
      )}
    </section>
  );
}
const CheckCircleIcon = () => <Check />;
