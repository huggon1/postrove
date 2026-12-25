(() => {
  const $ = (selector) => document.querySelector(selector);
  const t = (en, zh) => document.documentElement.lang === "en" ? en : zh;
  const data = JSON.parse($("#detail-contract").textContent);
  const { nodes, experts, captures, routes, skills, tools, operations } = data;
  const dialog = $("#detail-sheet");
  const body = $("#detail-body");
  const title = $("#detail-title");
  const back = $("#detail-back");
  const history = [];
  let current, packet, trigger;
  let expert = experts.find((item) => item.language === document.documentElement.lang) || experts[0];
  let capture = { ...captures[0] };

  // Export from the initial DOM before adding interaction or temporary URLs.
  const download = (id, type, text) => {
    $("#download-" + id).href = URL.createObjectURL(new Blob([text], { type }));
  };
  const map = $(".map");
  download("html", "text/html", "<!doctype html>\n" + document.documentElement.outerHTML);
  download("svg", "image/svg+xml", new XMLSerializer().serializeToString(map));
  download("mermaid", "text/plain", data.mmd);
  map.setAttribute("role", "group");
  for (const group of map.querySelectorAll("[data-open]")) {
    group.setAttribute("role", "button");
    group.setAttribute("tabindex", "0");
    group.setAttribute("aria-haspopup", "dialog");
    group.setAttribute("aria-label", nodes[group.dataset.open].title);
    group.onkeydown = (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open(group);
      }
    };
  }

  for (const source of document.querySelectorAll(".map [data-open], .quick button")) {
    const { open: id } = source.dataset;
    const paths = map.querySelectorAll(`[data-edge~="${id}"], [data-open="${id}"]`);
    const highlight = () => {
      const active = source.matches(":focus-visible, :hover");
      for (const item of paths) item.classList.toggle("active", active);
    };
    source.onmouseenter = source.onmouseleave = source.onfocus = source.onblur = highlight;
  }

  const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const code = (value) => `<pre>${esc(typeof value === "string" ? value : JSON.stringify(value, null, 2))}</pre>`;
  const section = (label, html) => `<h3>${esc(label)}</h3>${html}`;
  const detail = (label, html) => `<details><summary>${esc(label)}</summary>${html}</details>`;
  const button = (id, name) => `<button data-open="${esc(id)}">${esc(name || nodes[id]?.title || (id === "browser-action" ? "browser" : id))}</button>`;
  const links = (ids) => `<div class="chips">${ids.map((id) => button(id)).join("")}</div>`;
  const file = (path) => `<a class="file" href="${data.root}${esc(path)}">${esc(path)} ↗</a>`;
  const reading = (s) => data.reading.includes(s.name);
  const names = (items) => items.map((item) => item.name);
  const browserTool = (id) => id === "browser" ? "browser-action" : id;
  const select = (label, items, active) =>
    `<label for="${current}-example">${label}<select id="${current}-example">${items.map((item) =>
      `<option value="${esc(item.id)}"${item.id === active.id ? " selected" : ""}>${esc(item.label)}</option>`).join("")}</select></label>`;
  const toggle = (id, label) =>
    `<label><input type="checkbox" id="${id}"${capture[id] ? " checked" : ""}>${label}</label>`;

  function prompts(value) {
    packet = value;
    return `<div class="actions"><strong>${t("Sample startup packet", "启动配置示例")}</strong>
      <button class="copy-packet">${t("Copy JSON", "复制 JSON")}</button><span role="status" class="copy-status"></span></div>` +
      detail("SYSTEM", code(value.system)) + detail("USER", code(value.user));
  }

  function browserAgent() {
    const search = current === "bridge";
    const { notes, video } = capture;
    const selected = search ? expert : capture;
    const catalog = skills.filter((s) => search ? s.name === expert.skill : reading(s));
    const registered = search ? expert.tools : data.captureTools[notes ? (video ? "both" : "notes") : (video ? "video" : "basic")];
    const user = search ? expert.user :
      (capture.id === "youtube-discovered" ? data.reference : data.capture).replaceAll("{url}", capture.url);
    const form = search
      ? select(t("Expert", "示例专家"), experts, expert)
      : select(t("Capture scenario", "采集场景"), captures, capture) +
        `<fieldset><legend>${t("Available readers", "可用读取器")}</legend>${toggle("notes", t("Xiaohongshu notes", "小红书图文"))}${toggle("video", t("Video transcripts", "视频文稿"))}</fieldset>`;
    const next = expert.platform === "xiaohongshu" ? data.noteContinuation : data.continuation.replaceAll("{platform}", expert.platform);
    return form + code(search ? { expert: selected.id, connection: selected.connectionId } : selected.url) +
      section(t("Registered tools", "已注册工具"), links(registered.map(browserTool))) +
      section(t("Available Skills", "可见 Skill"), links(names(catalog))) +
      prompts({ system: data.browserSystem, user, tools: registered, skills: catalog }) +
      (search ? detail(t("After saving the answer", "保存回答后，同一会话继续提取引用"), code(next)) : "") +
      section(t("Returns", "返回"), code(search ? "platformPrompt · replyCaptureId" : "materials[] · sourceCaptureIds · completeness"));
  }

  function extra(id) {
    switch (id) {
      case "bridge":
      case "capture": return browserAgent();
      case "source-policy": return routes.map((r) =>
        section(`${r.name} · v${r.revision}`, `<p>${esc(r.identity)}</p><p lang="en">${esc(r.enhancement.en)}</p><p lang="zh-CN">${esc(r.enhancement["zh-CN"])}</p>`) +
        code({ route: r.id, connection: r.connectionId, languages: r.languages }) + button(r.skill)
      ).join("");
      case "config": return section(t("Expert → connection", "专家 → 连接"), code(Object.fromEntries(experts.map((e) => [e.id, e.connectionId])))) +
        detail(t("Example extension", "扩展示例"), code({ connection: "gemini-web", routes: ["youtube-gemini", "<target>-gemini"] }));
      case "skill": return section(nodes.bridge.title, links(names(skills.filter((s) => !reading(s))))) +
        section(nodes.capture.title, links(names(skills.filter(reading))));
      case "content": return section(t("Operations", "处理操作"), `<div class="chips">${Object.entries(operations).map(([key, [name]]) => button(key, name)).join("")}</div>`);
      case "storage": return section(t("Published files", "发布文件"), code(
        "<profile>/results/\n" +
        "├─ search/<taskId>/\n" +
        "│  ├─ result.md · input.json · manifest.json\n" +
        "│  ├─ sources/<candidateId>.md\n" +
        "│  └─ assets/*\n" +
        "└─ reading/<attemptId>/\n" +
        "   ├─ result.md · input.json · manifest.json\n" +
        "   ├─ sources/material-<index>.md\n" +
        "   ├─ assets/*\n" +
        "   └─ evidence/<platform>/<resource>/*\n\n" +
        "results/<kind>/latest.md · latest.json"
      )) + `<p>${t("Each package keeps the input snapshot and a manifest of identities, status and checksums. Reading evidence can include metadata, captions and timed segments. Each latest.json identifies its run.",
        "每份结果含输入快照与记录身份、状态和校验值的清单。阅读证据可包含元数据、字幕和时间片段。每类的 latest.json 记录相应任务身份。")}</p>`;
      default: return "";
    }
  }

  const schema = (name) => detail(t("Tool parameters", "工具参数"), code(data.inputs[name]));
  const expansion = () => Array.from(body.querySelectorAll("details"), (item) => item.open);
  function render(id, expanded = []) {
    current = id;
    const node = nodes[id];
    const skill = skills.find((s) => s.name === id);
    const [name, output, prompt] = operations[id] || [];
    title.textContent = node?.title || name || (id === "browser-action" ? "browser" : id);
    back.hidden = !history.length;
    let html, related, path;
    if (node) {
      html = `<p>${esc(node.summary)}</p>` + extra(id);
      related = node.related;
      path = node.file;
    } else if (prompt) {
      html = code(id) +
        (id === "structure_content" ? section(t("Browser tool input", "浏览器工具输入"), code({ captureId: "body-1" })) + schema(id) : "") +
        section(t("Returns", "返回"), code(output)) +
        prompts({ ...prompt, tools: [], skills: [] });
      related = id === "structure_content" ? ["content", "bridge", "capture"] : ["content"];
      path = "src/worker/content/capabilities.ts";
    } else if (skill) {
      html = `<p lang="en">${esc(skill.description)}</p>` + section("load_platform_skill", code({ name: id })) +
        detail(t("Full guide", "完整指南"), code(data.guides[id]));
      related = ["load_platform_skill", reading(skill) ? "capture" : "bridge", "skill"];
      path = "src/platforms/browser/skills/" + id + "/SKILL.md";
    } else {
      const [summary, input, out] = tools[id];
      const tool = id === "browser-action" ? "browser" : id;
      const caller = history.at(-1)?.current;
      const catalog = caller === "bridge" ? [expert.skill] : caller === "capture" ? data.reading : names(skills);
      const guide = catalog.includes(caller) ? caller : catalog[0];
      const example = id === "load_platform_skill" ? { name: guide } : input;
      const params = id === "load_platform_skill" ? detail(t("Available Skills", "可见 Skill"), links(catalog)) : schema(tool);
      html = `<p>${esc(summary)}</p>` + section(t("Example input", "输入示例"), code(example)) + params +
        section(t("Returns", "返回"), code(out));
      related = [];
      if (expert.tools.includes(tool)) related.push("bridge");
      if (data.captureTools.both.includes(tool)) related.push("capture");
      if (id === "load_platform_skill") related.push("skill");
      path = "src/platforms/browser/tools.ts";
    }
    body.innerHTML = html + section(t("Related", "相关节点"), links(related)) + file(path);
    body.querySelectorAll("details").forEach((item, i) => { item.open = !!expanded[i]; });
  }

  function open(source) {
    if (dialog.open) history.push({ current, source: source.dataset.open, offset: dialog.scrollTop, expanded: expansion() });
    else trigger = source;
    render(source.dataset.open);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  document.addEventListener("click", (event) => {
    const source = event.target.closest("[data-open]");
    if (source) open(source);
  });
  body.onchange = ({ target }) => {
    if (target.id === "bridge-example") expert = experts.find((e) => e.id === target.value);
    if (target.id === "capture-example") capture = { ...captures.find((c) => c.id === target.value) };
    if (target.type === "checkbox") capture[target.id] = target.checked;
    render(current, expansion());
    $("#" + target.id).focus({ preventScroll: true });
  };
  body.onclick = async ({ target }) => {
    if (!target.matches(".copy-packet")) return;
    const status = $(".copy-status");
    const text = JSON.stringify(packet, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = t("Copied", "已复制");
    } catch {
      status.innerHTML = t("Select and copy the JSON.", "请手动复制 JSON。") + code(text);
      getSelection().selectAllChildren(status.lastElementChild);
    }
  };
  back.onclick = () => {
    const state = history.pop();
    render(state.current, state.expanded);
    dialog.scrollTop = state.offset;
    (body.querySelector(`[data-open="${CSS.escape(state.source)}"]`) || title).focus({ preventScroll: true });
  };
  $("#detail-close").onclick = () => dialog.close();
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  };
  dialog.onclose = () => {
    history.length = 0;
    trigger?.focus({ preventScroll: true });
  };
})();
