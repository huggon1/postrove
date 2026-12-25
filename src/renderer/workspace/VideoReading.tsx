import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import { chapterTime } from "../../shared/video-reading";
import type { ReadingMaterial } from "../../shared/reading-contracts";
import { Markdown } from "../components/Primitives";
import { t } from "../i18n";
import { bridge } from "../bridge";

export function VideoReading({ material }: { material: ReadingMaterial }) {
  const [skim, setSkim] = useState(false);
  const [exceptions, setExceptions] = useState<number[]>([]);
  const source = material.source!;
  const chapters = material.chunks.flatMap((c) => c.chapters ?? []);
  const notes = material.chunks
    .filter((c) => !c.speech)
    .map((c) => c.translated || c.original)
    .join("\n\n");
  return (
    <>
      {chapters.length > 1 && (
        <button
          className="text-button chapter-mode"
          onClick={() => {
            setSkim(!skim);
            setExceptions([]);
          }}
        >
          {t(skim ? "展开全部正文" : "只看分段摘要")}
        </button>
      )}
      {material.chunks.map((chunk) => {
        if (!chunk.speech) return null;
        if (!chunk.chapters)
          return chunk.translated ? (
            <Markdown key={chunk.index}>{chunk.translated}</Markdown>
          ) : null;
        return chunk.chapters.map((chapter) => {
          const { first, title, summary, body } = chapter;
          const { label, url } = chapterTime(source.evidence!, chapter);
          const expanded = skim === exceptions.includes(first);
          return (
            <section
              className="video-chapter"
              data-first={first}
              data-last={chapter.last}
              key={first}
            >
              <div className="chapter-heading">
                <h2>
                  <button
                    aria-expanded={expanded}
                    onClick={() =>
                      setExceptions((current) =>
                        current.includes(first)
                          ? current.filter((v) => v !== first)
                          : [...current, first],
                      )
                    }
                  >
                    {expanded ? <CaretDown /> : <CaretRight />}
                    {title}
                  </button>
                </h2>
                {url ? (
                  <a
                    href={url}
                    onClick={(event) => {
                      event.preventDefault();
                      void bridge.openRepositoryLink(url);
                    }}
                  >
                    {label}
                  </a>
                ) : (
                  <span>{label}</span>
                )}
              </div>
              <p className="chapter-summary">{summary}</p>
              {expanded && <Markdown images={source.images}>{body}</Markdown>}
            </section>
          );
        });
      })}
      {notes && (
        <div className="video-notes">
          <Markdown images={source.images}>{notes}</Markdown>
        </div>
      )}
    </>
  );
}

// Map the visible chapter to actual subtitle links, including identical links
// for platforms without timestamp seeking.
export function videoAnchors(root: HTMLElement, original: boolean) {
  return original
    ? [
        ...root.querySelectorAll<HTMLAnchorElement>(
          ".markdown p > a:first-child",
        ),
      ]
        .filter((a) => /^\d+:\d\d$/.test(a.textContent ?? ""))
        .map((element, first) => ({ element, first, last: first }))
    : [...root.querySelectorAll<HTMLElement>(".video-chapter")].map(
        (element) => ({
          element,
          first: Number(element.dataset.first),
          last: Number(element.dataset.last),
        }),
      );
}
