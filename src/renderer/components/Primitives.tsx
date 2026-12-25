import { Modal, IconButton } from "../workspace/ui";
import { X } from "@phosphor-icons/react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { t, useLanguage } from "../i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
let diagramSequence = 0;
const emptyImages: { url: string; cachedUrl?: string }[] = [];
export function Markdown({
  children,
  images = emptyImages,
  linkAction,
}: {
  children: string;
  linkAction?: (url: string) => ReactNode;
  images?: { url: string; cachedUrl?: string }[];
}) {
  const language = useLanguage();
  const inline = !!linkAction;
  const [slots, setSlots] = useState<{ url: string; host: HTMLElement }[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(
    null,
  );
  useLayoutEffect(() => {
    const content = DOMPurify.sanitize(
      marked.parse(children, { async: false }),
      {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: [
          "p",
          "br",
          "strong",
          "em",
          "del",
          "ul",
          "ol",
          "li",
          "blockquote",
          "pre",
          "code",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
          "hr",
          "a",
          "img",
        ],
        ALLOWED_ATTR: ["href", "src", "alt", "title", "class"],
        ALLOWED_URI_REGEXP: /^https:\/\//i,
      },
    );
    // Resolve a cached image before the browser can request the remote original.
    for (const image of content.querySelectorAll("img")) {
      const stored = images.find(
        (item) => item.url === image.getAttribute("src"),
      );
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      if (stored?.cachedUrl) image.src = stored.cachedUrl;
      if (!image.closest("a") && image.hasAttribute("src")) {
        image.tabIndex = 0;
        image.setAttribute("role", "button");
        image.setAttribute(
          "aria-label",
          [t("放大图片"), image.alt].filter(Boolean).join(" · "),
        );
        image.onclick = () =>
          setPreview({ src: image.getAttribute("src")!, alt: image.alt });
        image.onkeydown = (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            image.click();
          }
        };
      }
    }
    // The renderer, never source HTML, owns the action beside a citation.
    if (inline) {
      const seen = new Set<string>();
      const anchors = [
        ...content.querySelectorAll<HTMLAnchorElement>("a[href]"),
      ];
      setSlots(
        anchors.flatMap((link) => {
          const url = link.getAttribute("href")!;
          if (seen.has(url)) return [];
          seen.add(url);
          const host = document.createElement("span");
          link.after(host);
          return [{ url, host }];
        }),
      );
    }
    const codes = [...content.querySelectorAll("code.language-mermaid")];
    root.current!.replaceChildren(content);
    let active = true;
    if (codes.length)
      void import("mermaid").then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "neutral",
          htmlLabels: false,
        });
        for (const code of codes) {
          try {
            const { svg } = await mermaid.render(
              `reading-diagram-${++diagramSequence}`,
              code.textContent ?? "",
            );
            if (active && code.parentElement)
              code.parentElement.innerHTML = DOMPurify.sanitize(svg, {
                USE_PROFILES: { svg: true, svgFilters: true },
              });
          } catch {
            /* The source diagram remains readable as code. */
          }
        }
      });
    return () => {
      active = false;
    };
  }, [children, images, inline, language]);
  return (
    <>
      <div
        className="markdown"
        ref={root}
        onClick={(event) => {
          const link = (event.target as Element).closest("a");
          if (link) {
            event.preventDefault();
            void window.postrove.openRepositoryLink(link.href);
          }
        }}
      />
      {linkAction &&
        slots.map(({ url, host }) => createPortal(linkAction(url), host, url))}
      {preview && (
        <Modal
          label={t("放大图片")}
          className="image-preview"
          onClose={() => setPreview(null)}
        >
          <IconButton
            data-modal-close
            label={t("关闭")}
            onClick={() => setPreview(null)}
          >
            <X />
          </IconButton>
          <img
            referrerPolicy="no-referrer"
            src={preview.src}
            alt={preview.alt}
          />
        </Modal>
      )}
    </>
  );
}
