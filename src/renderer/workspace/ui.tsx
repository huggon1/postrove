import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type Ref,
  type ReactNode,
} from "react";
import { usePopover } from "./use-popover";
import { DotsThree, User, X } from "@phosphor-icons/react";
import { advisorById, type AdvisorId } from "../../shared/advisor-contracts";
import { t, useLanguage } from "../i18n";

export function Avatar({
  id,
  small = false,
  languageBadge = true,
}: {
  id?: AdvisorId;
  small?: boolean;
  languageBadge?: boolean;
}) {
  const person = id && advisorById(id);
  return (
    <span
      aria-hidden="true"
      className={`avatar ${person ? { x: "grok", xiaohongshu: "diandian", youtube: "gemini", reddit: "reddit" }[person.platform] : "me"} ${small ? "small" : ""}`}
    >
      {person ? (
        { x: "G", xiaohongshu: "点", youtube: "✦", reddit: "R" }[
          person.platform
        ]
      ) : (
        <User weight="fill" />
      )}
      {languageBadge && person && (
        <span className="avatar-language">
          {person.language === "en" ? "en" : "中"}
        </span>
      )}
    </span>
  );
}
export function advisorName(id: AdvisorId) {
  const advisor = advisorById(id);
  return `${t(advisor.name) + (advisor.platform === "youtube" ? " · YouTube" : "")} · ${t(advisor.language === "en" ? "英文" : "中文")}`;
}
export function IconButton({
  label,
  tooltip = false,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tooltip?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  const tooltipId = useId();
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={tooltip ? undefined : label}
      aria-describedby={tooltip ? tooltipId : undefined}
      {...props}
    >
      {children}
      {tooltip && (
        <span id={tooltipId} role="tooltip" className="icon-tooltip">
          {label}
        </span>
      )}
    </button>
  );
}
// Non-modal work panes keep the history and adjacent reading surface reachable.
export function DocumentPane({
  label,
  className,
  children,
  onClose,
}: {
  label: string;
  className: string;
  children: ReactNode;
  onClose(): void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const pane = ref.current!;
    const trigger = document.activeElement as HTMLElement | null;
    pane.focus({ preventScroll: true });
    return () => {
      if (trigger?.isConnected && !trigger.closest("[inert]"))
        trigger.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector("dialog[open], :popover-open") ||
        ref.current !== document.querySelector(".desk-panes > :last-child")
      )
        return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose]);
  return (
    <section
      role="dialog"
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      className={`modal pane ${className}`}
    >
      <div className="dialog-frame">{children}</div>
    </section>
  );
}

export function MoreMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const menu = usePopover();
  const id = useId();
  return (
    <div className="more-menu" ref={menu.root}>
      <IconButton
        ref={menu.trigger}
        aria-expanded={menu.open}
        aria-controls={menu.open ? id : undefined}
        label={label}
        onClick={() => menu.setOpen(!menu.open)}
      >
        <DotsThree weight="bold" />
      </IconButton>
      {menu.open && (
        <div
          role="group"
          aria-label={label}
          id={id}
          popover="manual"
          className="more-options"
          ref={(node) => {
            menu.panel.current = node;
            if (node?.isConnected && !node.matches(":popover-open"))
              node.showPopover();
          }}
          style={menu.style}
          onClick={(e) => {
            if ((e.target as Element).closest("button:enabled"))
              menu.close(true);
          }}
          onKeyDown={(e) => {
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key))
              return;
            const choices = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button:enabled",
              ),
            );
            const i = choices.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            choices[
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? choices.length - 1
                  : (i + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
                    choices.length
            ]?.focus();
            e.preventDefault();
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const openModals = new Set<HTMLDialogElement>();
let savedBodyOverflow = "";
export function Modal({
  label,
  className = "",
  children,
  onClose,
}: {
  label: string;
  className?: string;
  children: ReactNode;
  onClose(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPointer = useRef(false);
  useEffect(() => {
    const dialog = ref.current!,
      focus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    const initial =
      dialog.querySelector<HTMLElement>(
        '[data-initial-focus], input:not(:disabled):not([type="checkbox"]), textarea:not(:disabled), select:not(:disabled)',
      ) ?? dialog.querySelector<HTMLElement>("[data-modal-close]");
    if (!dialog.querySelector("[autofocus]")) initial?.focus();
    if (!openModals.size) savedBodyOverflow = document.body.style.overflow;
    openModals.add(dialog);
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      openModals.delete(dialog);
      if (!openModals.size) document.body.style.overflow = savedBodyOverflow;
      if (focus?.isConnected) focus.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && backdropPointer.current) onClose();
        backdropPointer.current = false;
      }}
      onPointerDown={(event) => {
        backdropPointer.current = event.target === ref.current;
      }}
      onPointerUp={(event) => {
        backdropPointer.current &&= event.target === ref.current;
      }}
      onPointerCancel={() => {
        backdropPointer.current = false;
      }}
    >
      <div className="dialog-frame">{children}</div>
    </dialog>
  );
}
export function ModalHeader({
  title,
  onClose,
  children,
  leading,
  closeDisabled = false,
}: {
  title: string;
  children?: ReactNode;
  leading?: ReactNode;
  onClose(): void;
  closeDisabled?: boolean;
}) {
  return (
    <header className="modal-top">
      <div className="modal-title">
        {leading}
        <h2>{title}</h2>
      </div>
      <div className="modal-header-actions">
        {children}
        <IconButton
          label={t("关闭")}
          data-modal-close
          onClick={onClose}
          disabled={closeDisabled}
        >
          <X />
        </IconButton>
      </div>
    </header>
  );
}
// Share the locale formatters for list rows. Explicit schedule zones stay distinct.
function timeFormats(language: string, timeZone?: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { timeZone, ...options }).format;
  return {
    title: format({
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    }),
    date: format({ month: "short", day: "numeric" }),
    clock: format({
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: timeZone ? "h23" : undefined,
    }),
  };
}
const formats = new Map<string, ReturnType<typeof timeFormats>>();
export function Time({
  value,
  timeZone,
}: {
  value: string;
  timeZone?: string;
}) {
  const language = useLanguage();
  const key = language + ":" + (timeZone ?? "");
  if (!formats.has(key)) formats.set(key, timeFormats(language, timeZone));
  const fmt = formats.get(key)!;
  const date = new Date(value);
  return (
    <time dateTime={value} title={fmt.title(date)}>
      {fmt.date(date)} · {fmt.clock(date)}
    </time>
  );
}
export const isRunning = (state?: string) =>
  !!state && ["pending", "queued", "running"].includes(state);
export function stateLabel(state?: string) {
  return t(
    (
      {
        queued: "排队中",
        pending: "等待中",
        running: "进行中",
        completed: "已完成",
        partial: "部分完成",
        empty: "暂无引用",
        failed: "失败",
        stopped: "已停止",
        cancelled: "已停止",
      } as Record<string, string>
    )[state ?? ""] ?? "等待中",
  );
}
