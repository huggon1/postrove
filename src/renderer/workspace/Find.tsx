import { useDeferredValue, useMemo, useState } from "react";
import { ArrowRight, MagnifyingGlass, X } from "@phosphor-icons/react";
import { t } from "../i18n";
import { IconButton, Modal } from "./ui";
import type { Workspace } from "./use-workspace";

export type Destination = "topics" | "reading" | "schedules";

function matches(workspace: Workspace, query: string) {
  const results: {
    page: Destination;
    id: string;
    title: string;
    time: string;
    excerpt: string;
  }[] = [];
  const needle = query.trim().toLowerCase();
  function add(
    page: Destination,
    id: string,
    title: string,
    time: string,
    texts: () => string[],
  ) {
    let excerpt = "";
    if (needle && !title.toLowerCase().includes(needle)) {
      const match = texts().find((s) => s?.toLowerCase().includes(needle));
      if (!match) return;
      const i = match.toLowerCase().indexOf(needle);
      excerpt =
        (i > 30 ? "…" : "") +
        match.slice(Math.max(0, i - 30), i + 90).replace(/[#*\x60]/g, "");
    }
    results.push({ page, id, title, time, excerpt });
  }
  for (const topic of workspace.reports)
    add("topics", topic.reportId, topic.question, topic.createdAt, () =>
      topic.sections.flatMap((s) => [
        s.readingReply || "",
        s.rawReply,
        ...s.candidates.flatMap((c) => [c.title, c.url]),
      ]),
    );
  for (const item of workspace.library)
    add("reading", item.taskId, item.title, item.fetchedAt, () => [
      item.summary,
      item.sourceUrl,
      ...(item.materials ?? []).flatMap((m) => [
        m.title ?? "",
        m.summary ?? "",
        m.source?.markdown ?? "",
        ...m.chunks.flatMap((c) => [c.original, c.translated ?? ""]),
      ]),
    ]);
  for (const follow of workspace.follows)
    add(
      "schedules",
      follow.followId,
      follow.name || follow.question,
      follow.createdAt,
      () => [follow.question],
    );
  return results.sort((a, b) => b.time.localeCompare(a.time));
}

export function Find({
  workspace,
  onClose,
  onOpen,
}: {
  workspace: Workspace;
  onClose(): void;
  onOpen(page: Destination, id: string): void;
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
    if (hit && value === query) onOpen(hit.page, hit.id);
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
          placeholder={t("搜索话题、阅读和定时消息")}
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
                if (hit) onOpen(hit.page, hit.id);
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
        {results.map(({ page, title, excerpt, id }, i) => (
          <button
            key={id}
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
