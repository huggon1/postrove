import { languageFromPath, languageURL, legacyLanguageURL } from "./routes.js";

function updateLanguageLink() {
  const other = languageFromPath(location.pathname) === "en" ? "zh-CN" : "en";
  document.querySelector("#language-toggle").href = languageURL(location.href, other);
}

function watchFilm() {
  const dialog = document.querySelector("#film");
  if (!dialog.showModal) return;
  const video = dialog.querySelector("video");
  const open = () => {
    video.poster ||= video.dataset.poster;
    dialog.showModal();
  };
  const close = () => {
    video.pause();
    if (location.hash === "#film") {
      const url = new URL(location.href);
      url.hash = "";
      history.replaceState(history.state, "", url);
      updateLanguageLink();
    }
  };
  const openFromURL = () => {
    if (location.hash === "#film" && !dialog.open) open();
    else if (location.hash !== "#film" && dialog.open) dialog.close();
  };
  openFromURL();
  window.addEventListener("hashchange", openFromURL);
  dialog.addEventListener("close", close);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  const fallback = () => { dialog.querySelector(".video-fallback").hidden = false; };
  video.addEventListener("error", (event) => {
    if (event.target.matches("video,source")) fallback();
  }, true);
  document.querySelector("#play-video").addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
    video.play().catch((error) => {
      if (error.name === "NotSupportedError") fallback();
    });
  });
}

function appTour() {
  const preview = document.querySelector("#app-preview");
  const controls = document.querySelectorAll("[data-scene]");
  controls.forEach((control) => control.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    preview.src = preview.parentElement.href = control.href;
    preview.alt = control.textContent;
    controls.forEach((item) => item.setAttribute("aria-current", String(item === control)));
  }));
}

function moveSlips() {
  const folder = document.querySelector(".folio");
  const motion = matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)");
  folder.addEventListener("pointermove", (event) => {
    if (!motion.matches) return;
    const rect = folder.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    folder.dataset.active = y > 0.6 ? "" :
      x < 0.31 ? "x" : x > 0.69 ? "reddit" : y < 0.24 ? "rednote" : "youtube";
  });
  folder.addEventListener("pointerleave", () => delete folder.dataset.active);
}

const legacy = legacyLanguageURL(location.href);
if (legacy) location.replace(legacy);
else {
  watchFilm();
  updateLanguageLink();
  window.addEventListener("hashchange", updateLanguageLink);
  appTour();
  moveSlips();
}
