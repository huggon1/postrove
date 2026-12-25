import { loadNearby } from "./images.js";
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
    if (!video.poster) {
      video.poster = video.dataset.poster;
      const tracks = [...video.textTracks];
      const local = tracks.find((track) => track.language === document.documentElement.lang);
      if (local && !tracks.some((track) => track.mode === "showing")) local.mode = "showing";
    }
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

function remember(key, value, section) {
  const url = new URL(location.href);
  url.searchParams.set(key, value);
  url.hash = section;
  history.replaceState(history.state, "", url);
  updateLanguageLink();
}

function examples() {
  const query = new URLSearchParams(location.search);
  const members = [...document.querySelectorAll(".topic details")];
  const reply = query.get("reply");
  if (reply === "none" || members.some((m) => m.className === reply))
    members.forEach((m) => { m.open = m.className === reply; });
  for (const member of members)
    member.querySelector("summary").addEventListener("click", () =>
      remember("reply", member.open ? "none" : member.className, "example-topic"));
  for (const option of document.querySelectorAll(".versions input")) {
    if (option.value === query.get("version")) option.checked = true;
    option.addEventListener("change", () => remember("version", option.value, "example-reader"));
  }

  const screen = document.querySelector(".screen");
  const preview = new Image(2200, 1520);
  preview.id = "app-preview";
  preview.alt = "";
  preview.decoding = "async";
  screen.prepend(preview);
  const controls = [...document.querySelectorAll("[data-scene]")];
  function select(control) {
    preview.dataset.src = screen.href = control.href;
    screen.setAttribute("aria-labelledby", control.id + " tour-zoom");
    controls.forEach((item) => item.setAttribute("aria-current", String(item === control)));
  }
  select(controls.find((item) => item.dataset.scene === query.get("view")) ||
    controls.find((item) => item.getAttribute("aria-current") === "true"));
  loadNearby([preview]);
  controls.forEach((control) => control.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    select(control);
    preview.src = control.href;
    remember("view", control.dataset.scene, "tour");
  }));
}

function moveSlips() {
  const folder = document.querySelector(".folio");
  const motion = matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)");
  if (!motion.matches || navigator.connection?.saveData) return;
  // A complete still stays visible until all six moving layers have decoded.
  folder.addEventListener("pointerenter", async () => {
    const layers = document.importNode(folder.querySelector("template").content, true);
    try {
      await Promise.all([...layers.children].map((image) => image.decode()));
      folder.replaceChildren(layers);
    } catch { /* Retain the still if a layer is unavailable. */ }
  }, { once: true });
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
  const demo = document.querySelector("#source-demo");
  const syncSection = () => {
    if (location.hash === "#source-demo") demo.open = true;
    updateLanguageLink();
  };
  syncSection();
  window.addEventListener("hashchange", syncSection);
  demo.addEventListener("toggle", () => {
    if (demo.open === (location.hash === "#source-demo")) return;
    history.replaceState(history.state, "", demo.open ? "#source-demo" : location.pathname + location.search);
    updateLanguageLink();
  });
  examples();
  moveSlips();
}
