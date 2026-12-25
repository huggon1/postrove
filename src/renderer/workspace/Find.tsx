import type { UiForwardingReport } from "../product-ui";
import {
  useEffect,
  type RefObject,
  useDeferredValue,
  useMemo,
  useState,
} from "react";
import { ArrowRight, MagnifyingGlass, X } from "@phosphor-icons/react";
import { t } from "../i18n";
import { IconButton, Modal } from "./ui";
import type { Workspace } from "./use-workspace";

type SearchScope = Pick<Workspace, "reports" | "library" | "follows">;
export type Destination = "topics" | "reading" | "schedules";

export interface SearchTarget {
  needle: string;
  anchor?: string;
  original?: boolean;
  excerpt?: string;
}

function hit(
  needle: string,
  text?: string,
  anchor?: string,
  original = false,
): SearchTarget | undefined {
  if (!needle) return { needle };
  if (!text) return;
  const i = text.toLowerCase().indexOf(needle);
  if (i < 0) return;
  return {
    needle,
    anchor,
    original,
    excerpt:
      (i > 30 ? "…" : "") +
      text.slice(Math.max(0, i - 30), i + 90).replace(/[#*`]/g, ""),
  };
}

export function readingMatch(item: UiForwardingReport, needle: string) {
  if (!needle) return { needle };
  if (item.title.toLowerCase().includes(needle)) return { needle: "" };
  const source = hit(needle, item.sourceUrl);
  if (source) return { ...source, needle: "", original: undefined };
  for (const m of item.materials ?? []) {
    const label = hit(needle, m.title, m.id) ?? hit(needle, m.summary, m.id);
    if (label) return label;
    for (const c of m.chunks) {
      const passage =
        hit(needle, c.translated, m.id) ?? hit(needle, c.original, m.id, true);
      if (passage) return passage;
    }
    const original = hit(needle, m.source?.markdown, m.id, true);
    if (original) return original;
  }
}

function topicMatch(topic: Workspace["reports"][number], needle: string) {
  if (!needle || topic.question.toLowerCase().includes(needle))
    return { needle };
  for (const s of topic.sections) {
    const reply =
      hit(needle, s.readingReply, s.sectionId) ??
      hit(needle, s.rawReply, s.sectionId, true);
    if (reply) return reply;
    for (const c of s.candidates) {
      const source =
        hit(needle, c.title, s.sectionId) ?? hit(needle, c.url, s.sectionId);
      if (source) return source;
    }
  }
}

function matches(workspace: SearchScope, query: string) {
  const results: {
    page: Destination;
    id: string;
    title: string;
    time: string;
    target: SearchTarget;
  }[] = [];
  const needle = query.trim().toLowerCase();
  function add(
    page: Destination,
    id: string,
    title: string,
    time: string,
    target?: SearchTarget,
  ) {
    if (target) results.push({ page, id, title, time, target });
  }
  for (const topic of workspace.reports)
    add(
      "topics",
      topic.reportId,
      topic.question,
      topic.createdAt,
      topicMatch(topic, needle),
    );
  for (const item of workspace.library)
    add(
      "reading",
      item.taskId,
      item.title,
      item.fetchedAt,
      readingMatch(item, needle),
    );
  for (const f of workspace.follows) {
    const title = f.name || f.question;
    add(
      "schedules",
      f.followId,
      title,
      f.createdAt,
      title.toLowerCase().includes(needle)
        ? { needle }
        : hit(needle, f.question),
    );
  }
  return results.sort((a, b) => b.time.localeCompare(a.time));
}

// Find in the rendered text without altering sanitized Markdown or link targets.
export function revealMatch(root: HTMLElement, target: SearchTarget) {
  const section =
    target.anchor &&
    root.querySelector<HTMLElement>(
      `[data-section="${CSS.escape(target.anchor)}"]`,
    );
  if (section) section.scrollIntoView({ block: "start" });
  const walk = document.createTreeWalker(section || root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.nodeValue ?? "";
    const i = text.toLowerCase().indexOf(target.needle);
    if (i < 0 || i + target.needle.length > text.length) continue;
    const range = new Range();
    range.setStart(n, i);
    range.setEnd(n, i + target.needle.length);
    const rect = range.getBoundingClientRect();
    if (!rect.height) continue;
    CSS.highlights.set("found", new Highlight(range));
    root.scrollTop +=
      rect.top - root.getBoundingClientRect().top - root.clientHeight * 0.34;
    break;
  }
}

export function useSearchJump(
  scroll: RefObject<HTMLDivElement | null>,
  target?: SearchTarget,
) {
  useEffect(() => {
    const root = scroll.current;
    if (!root || !target?.needle) return;
    const frame = requestAnimationFrame(() => revealMatch(root, target));
    return () => {
      cancelAnimationFrame(frame);
      CSS.highlights.delete("found");
    };
  }, [target]);
}

export function Find({
  sample,
  workspace,
  onClose,
  onOpen,
}: {
  workspace: SearchScope;
  sample: boolean;
  onClose(): void;
  onOpen(page: Destination, id: string, target: SearchTarget): void;
}) {
  const [value, setValue] = useState("");
  const [index, setIndex] = useState(0);
  const query = useDeferredValue(value);
  const results = useMemo(
    () => matches(workspace, query),
    [query, workspace.reports, workspace.library, workspace.follows],
  );
  const current = Math.min(index, results.length - 1);
  const open = (i: number) => {
    const hit = results[i];
    if (hit && value === query) onOpen(hit.page, hit.id, hit.target);
  };
  return (
    <Modal label={t("搜索")} className="finder" onClose={onClose}>
      <div className="find-input">
        <MagnifyingGlass />
        <input
          role="combobox"
          aria-label={t("搜索")}
          aria-expanded="true"
          aria-controls="results"
          aria-autocomplete="list"
          aria-activedescendant={current < 0 ? undefined : `result-${current}`}
          placeholder={
            sample ? t("搜索示例话题和来源") : t("搜索话题、阅读和定时消息")
          }
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setIndex(0);
            document.getElementById("results")?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (query === value) open(current);
              else {
                const hit = matches(workspace, value)[0];
                if (hit) onOpen(hit.page, hit.id, hit.target);
              }
            }
            if (!results.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const i =
                (current + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length;
              setIndex(i);
              document
                .getElementById(`result-${i}`)
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        <IconButton label={t("关闭")} onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div
        id="results"
        role="listbox"
        aria-label={t("搜索")}
        aria-busy={query !== value}
      >
        {results.map(({ page, title, target: { excerpt }, id }, i) => (
          <button
            key={page + id}
            role="option"
            tabIndex={-1}
            aria-selected={i === current}
            id={`result-${i}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => open(i)}
          >
            <small>
              {t(
                { topics: "话题", reading: "阅读", schedules: "定时发送" }[
                  page
                ],
              )}
            </small>
            <span>
              {title}
              {excerpt && <small>{excerpt}</small>}
            </span>
            <ArrowRight />
          </button>
        ))}
      </div>
      {!results.length && <p role="status">{t("没有找到内容")}</p>}
    </Modal>
  );
}
