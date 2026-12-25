import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { request } from "node:http";
import os from "node:os";
import path from "node:path";
import { text as readBody } from "node:stream/consumers";
import { after, before, test } from "node:test";
import { parse } from "parse5";
import { buildHomepage } from "../../scripts/homepage/build.mjs";
import { previewServer } from "../../scripts/homepage/serve.mjs";
import { copy, repo } from "../../website/content.js";
import { languageFromPath, languageURL, legacyLanguageURL } from "../../website/routes.js";

const root = "https://huggon1.github.io/postrove/";
const pages = { en: "index.html", "zh-CN": "zh-CN/index.html" };
const urls = { en: root, "zh-CN": root + "zh-CN/", "x-default": root };
let output, preview;

before(async () => {
  output = await mkdtemp(path.join(os.tmpdir(), "postrove-homepage-"));
  await buildHomepage({ outputDirectory: output });
  preview = await previewServer(output);
  preview.listen(0, "127.0.0.1");
  await once(preview, "listening");
});
after(async () => {
  if (preview?.listening) await new Promise((resolve) => preview.close(resolve));
  if (output) await rm(output, { recursive: true, force: true });
});

async function http(pathname, method = "GET", headers = {}) {
  const req = request({ hostname: "127.0.0.1", port: preview.address().port, path: pathname, method, headers });
  req.end();
  const [response] = await once(req, "response");
  return { status: response.statusCode, headers: response.headers, body: await readBody(response) };
}

const file = (name) => readFile(path.join(output, name));
const page = async (name) => parse((await file(name)).toString());
const attr = (node, name) => node?.attrs?.find((a) => a.name === name)?.value;
function* walk(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* walk(child);
}
const tags = (node, tag) => [...walk(node)].filter((el) => el.tagName === tag);
const find = (node, key, value) => [...walk(node)].find((el) => attr(el, key) === value);
function text(node) {
  if (node.nodeName === "#text") return node.value;
  if (["script", "style"].includes(node.tagName)) return "";
  return (node.childNodes ?? []).map(text).join(" ").replace(/\s+/g, " ").trim();
}

for (const [language, name] of Object.entries(pages)) {
  const c = copy[language];
  const url = urls[language];
  const en = language === "en";

  test(`${language} serves product and setup information before scripts run`, async () => {
    const doc = await page(name);
    const app = find(doc, "id", "app");
    assert.equal(attr(tags(doc, "html")[0], "lang"), language);
    assert.equal(tags(app, "main").length, 1);
    assert.equal(tags(app, "h1").length, 1);
    const body = text(app);
    for (const scene of c.scenes) assert.ok(body.includes(scene.description), scene.id);
    const toggle = find(app, "id", "language-toggle");
    assert.equal(toggle.tagName, "a");
    assert.equal(new URL(attr(toggle, "href"), url).href, urls[en ? "zh-CN" : "en"]);
    const ids = [...walk(doc)].map((el) => attr(el, "id")).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length);

    const answers = tags(find(app, "id", "getting-started"), "details");
    assert.equal(answers.length, 3);
    for (const answer of answers) assert.equal(attr(answer, "open"), "");
    const [setup, providers, storage] = answers.map(text);
    assert.ok(setup.includes("Google Chrome"));
    assert.ok(setup.includes(en ? "Background models" : "后台模型"));
    assert.equal(attr(tags(answers[0], "a")[0], "href"), "#source-demo");
    for (const provider of ["Grok", "Gemini", "YouTube", "Reddit"]) assert.ok(providers.includes(provider));
    const facts = en ? ["stored on your computer", "questions and materials", "configured model"] : ["保存在本机", "问题和材料", "配置的模型"];
    for (const fact of facts) assert.ok(storage.includes(fact), fact);
  });

  test(`${language} separates published installers from the source demo`, async () => {
    const doc = await page(name);
    const downloads = tags(doc, "a").filter((el) => attr(el, "href") === repo + "/releases/latest");
    assert.equal(downloads.length, 2);
    for (const link of downloads) assert.match(text(link), en ? /release/i : /发行版/);
    const caption = find(doc, "class", "caption");
    assert.match(text(caption), /0\.2\.5/);
    assert.equal(attr(tags(caption, "a")[0], "href"), repo + "/releases/tag/v0.2.5");

    const demo = find(find(doc, "class", "hero-copy"), "id", "source-demo");
    assert.equal(demo.tagName, "details");
    assert.equal(attr(demo, "open"), undefined);
    assert.match(text(tags(demo, "summary")[0]), en ? /source/i : /源码/);
    assert.match(text(demo), /Node\.js 24/);
    assert.match(text(demo), /package\.json/);
    assert.equal(tags(demo, "code")[0].childNodes[0].value, `npm ci\nnpm run demo -- --language ${language}`);
  });

  test(`${language} metadata describes its own canonical URL and reciprocal alternates`, async () => {
    const doc = await page(name);
    assert.equal(text(tags(doc, "title")[0]), c.title);
    assert.equal(attr(find(doc, "name", "description"), "content"), c.description);
    const canonical = tags(doc, "link").filter((el) => attr(el, "rel") === "canonical");
    assert.deepEqual(canonical.map((el) => attr(el, "href")), [url]);
    for (const [lang, target] of Object.entries(urls)) {
      const link = find(doc, "hreflang", lang);
      assert.equal(attr(link, "rel"), "alternate");
      assert.equal(attr(link, "href"), target);
    }
    assert.equal(attr(find(doc, "property", "og:url"), "content"), url);
    const schema = find(doc, "type", "application/ld+json");
    const graph = JSON.parse(schema.childNodes[0].value)["@graph"];
    assert.ok(graph.some((item) => item["@type"] === "WebSite" && item.url === root));
    const app = graph.find((item) => item["@type"] === "SoftwareApplication");
    assert.equal(app.name, "Postrove");
    assert.equal(app.url, url);
    assert.equal(app.description, c.description);
    assert.equal(app.downloadUrl, "https://github.com/huggon1/postrove/releases/latest");
    assert.equal(app.screenshot, root + `assets/screenshots/reading-${language}.png`);
    for (const property of ["aggregateRating", "review", "offers"]) assert.equal(app[property], undefined);
  });

  test(`${language} Open Graph and Twitter use the same localized 2:1 cover`, async () => {
    const doc = await page(name);
    const meta = (key) => attr(find(doc, key.startsWith("og:") ? "property" : "name", key), "content");
    const cover = `media/postrove-${language}.png`;
    const png = await file(cover);
    assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 640]);
    assert.equal(meta("twitter:card"), "summary_large_image");
    assert.equal(meta("og:image:type"), "image/png");
    assert.equal(meta("og:image:width"), "1280");
    assert.equal(meta("og:image:height"), "640");
    for (const key of ["og", "twitter"]) {
      assert.equal(meta(`${key}:image`), root + cover);
      assert.equal(meta(`${key}:image:alt`), c.title);
      assert.equal(meta(`${key}:title`), c.title);
      assert.equal(meta(`${key}:description`), c.intro);
    }
  });

  test(`${language} links, figures, tour and film resolve under the Pages project prefix`, async () => {
    const doc = await page(name);
    const video = tags(doc, "video")[0];
    assert.equal(attr(video, "preload"), "none");
    assert.equal(attr(video, "autoplay"), undefined);
    assert.equal(attr(video, "poster"), undefined);
    assert.ok(tags(video, "track").every((track) => attr(track, "default") === undefined));
    const eager = tags(doc, "img").filter((img) => attr(img, "loading") !== "lazy");
    assert.deepEqual(new Set(eager.map((img) => new URL(attr(img, "src"), url).href)),
      new Set([root + "assets/postrove-mark.svg", root + "assets/folio.webp"]));
    const layers = tags(tags(find(doc, "class", "folio"), "template")[0].content, "img");
    assert.equal(layers.length, 6);
    for (const layer of layers) {
      const asset = new URL(attr(layer, "src"), url).pathname;
      assert.match(asset, /^\/postrove\/media\/.*\.webp$/);
      assert.ok((await file(asset.slice("/postrove/".length))).length);
    }
    assert.deepEqual(tags(video, "track").map((el) => attr(el, "srclang")), ["en", "zh-CN"]);
    const film = attr(tags(video, "source")[0], "src");
    const edition = en ? "postrove.mp4" : "postrove-zh-CN.mp4";
    assert.equal(new URL(film, url).href, root + "assets/film/" + edition);
    assert.equal(attr(find(doc, "class", "video-fallback"), "href"), film);
    assert.equal(attr(find(doc, "id", "play-video"), "href"), film);
    const scenes = tags(doc, "a").map((el) => attr(el, "data-scene")).filter(Boolean);
    assert.deepEqual(scenes, ["topics", "topic", "compare", "reading"]);

    for (const el of walk(doc)) {
      for (const key of ["href", "src", "poster", "data-poster"]) {
        const value = attr(el, key);
        if (!value) continue;
        const dest = new URL(value, url);
        if (dest.origin !== new URL(root).origin) continue;
        assert.ok(dest.pathname.startsWith("/postrove/"), value);
        let target = decodeURIComponent(dest.pathname.slice("/postrove/".length));
        if (!target || target.endsWith("/")) target += "index.html";
        assert.ok((await stat(path.join(output, target))).isFile(), target);
        if (el.tagName === "a" && dest.hash) {
          const linked = target === name ? doc : await page(target);
          assert.ok(find(linked, "id", decodeURIComponent(dest.hash.slice(1))), value);
        }
      }
    }
  });

  test(`${language} links the checked-in explorer, its other edition and offline exports`, async () => {
    const directory = en ? "architecture/" : "architecture/zh-CN/";
    const expected = root + directory;
    const link = tags(await page(name), "a").find((el) => text(el) === c.architectureLink);
    assert.equal(new URL(attr(link, "href"), url).href, expected);
    const map = await page("architecture/" + name);
    assert.equal(attr(tags(map, "html")[0], "lang"), language);
    assert.equal(attr(find(map, "rel", "canonical"), "href"), expected);
    for (const [lang, target] of Object.entries(urls))
      assert.equal(attr(find(map, "hreflang", lang), "href"), target.replace(root, root + "architecture/"));

    const [home, other] = tags(tags(map, "header")[0], "a");
    assert.equal(new URL(attr(home, "href"), expected).href, url);
    assert.equal(new URL(attr(other, "href"), expected).href, root + (en ? "architecture/zh-CN/" : "architecture/"));
    const github = repo + "/blob/main/";
    for (const source of tags(tags(map, "footer")[0], "a"))
      assert.ok(attr(source, "href").startsWith(github + "docs/"));
    const contract = (doc) => JSON.parse(find(doc, "id", "detail-contract").childNodes[0].value);
    const original = parse(await readFile(new URL("../../docs/architecture/" + name, import.meta.url), "utf8"));
    assert.deepEqual(contract(map), { ...contract(original), root: github });
    assert.ok(tags(map, "script").every((el) => !attr(el, "src")));
    for (const asset of ["overview.svg", "overview.mmd"]) {
      const src = new URL("../../docs/" + directory + asset, import.meta.url);
      assert.deepEqual(await file(directory + asset), await readFile(src));
    }
  });

  test(`${language} press kit contains every exported 1080 × 1440 PNG`, async () => {
    const zip = await file(`exports/postrove-cards-${language}.zip`);
    assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
    assert.equal(zip.readUInt16LE(zip.length - 12), c.scenes.length);
    let start = zip.readUInt32LE(zip.length - 6);
    for (const [i, scene] of c.scenes.entries()) {
      const entry = `${String(i + 1).padStart(2, "0")}-${scene.id}.png`;
      const png = await file(`exports/${language}/${entry}`);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1440]);
      assert.equal(zip.subarray(start + 46, start + 46 + entry.length).toString(), entry);
      const offset = zip.readUInt32LE(start + 42) + 30 + entry.length;
      assert.ok(png.equals(zip.subarray(offset, offset + png.length)), entry);
      start += 46 + entry.length;
    }
  });
}

test("language routing keeps query context and anchors on legacy requests", () => {
  for (const base of ["https://example.test/", root]) {
    const source = `${base}?from=readme&lang=zh-CN#download`;
    const chinese = `${base}zh-CN/?from=readme#download`;
    assert.equal(legacyLanguageURL(source), chinese);
    assert.equal(languageURL(source, "zh-CN"), chinese);
    assert.equal(languageURL(chinese, "en"), `${base}?from=readme#download`);
    assert.equal(languageFromPath(new URL(chinese).pathname), "zh-CN");
    assert.equal(languageFromPath(new URL(`${base}zh-CN/index.html`).pathname), "zh-CN");
    assert.equal(legacyLanguageURL(`${base}zh-CN/?lang=en#download`), `${base}#download`);
    assert.equal(legacyLanguageURL(`${base}?lang=unknown`), null);
    const state = "?view=reading&reply=reddit&version=original#tour";
    assert.equal(languageURL(base + state, "zh-CN"), base + "zh-CN/" + state);
  }
});

test("the sitemap includes both product and architecture editions and excludes the press kit", async () => {
  const sitemap = (await file("sitemap.xml")).toString();
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
  assert.deepEqual(locations, [root, root + "zh-CN/", root + "architecture/", root + "architecture/zh-CN/"].sort());
  assert.equal(attr(find(await page("cards.html"), "name", "robots"), "content"), "noindex");
});

test("preview serves both languages at the root and the Pages mount", async () => {
  for (const prefix of ["", "/postrove"]) {
    for (const [language, suffix] of [["en", "/"], ["zh-CN", "/zh-CN/"]]) {
      const response = await http(prefix + suffix);
      assert.equal(response.status, 200);
      assert.match(response.headers["content-type"], /^text\/html/);
      assert.ok(response.body.includes(copy[language].intro));
      const route = prefix + "/architecture" + suffix;
      const explorer = await http(route);
      assert.equal(explorer.status, 200);
      assert.ok(explorer.body.includes(`<html lang="${language}">`));
      assert.equal((await http(route.slice(0, -1))).headers.location, route);
      assert.match((await http(route + "overview.mmd")).headers["content-type"], /^text\/plain/);
      assert.equal((await http(route + "build.mjs")).status, 404);
    }
    for (const route of ["/?lang=zh-CN", "/zh-CN"]) {
      const redirect = await http(prefix + route);
      assert.ok([301, 302, 307, 308].includes(redirect.status));
      assert.equal(redirect.headers.location, prefix + "/zh-CN/");
    }
  }
});

test("preview handles HEAD and malformed paths without serving unrelated files", async () => {
  const head = await http("/zh-CN/", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
  assert.ok(Number(head.headers["content-length"]) > 0);
  for (const [url, status] of [
    ["/missing-page", 404], ["/README.md", 404], ["/%2e%2e/README.md", 403],
    ["/%ZZ", 400], ["/assets%5cpostrove-icon.svg", 400],
  ]) assert.equal((await http(url)).status, status);
  const post = await http("/", "POST");
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, "GET, HEAD");
});

test("native film playback supports a header probe and seek ranges", async () => {
  const film = "/postrove/assets/film/postrove.mp4";
  const head = await http(film, "HEAD");
  const size = Number(head.headers["content-length"]);
  assert.equal(head.headers["content-type"], "video/mp4");
  assert.equal(head.headers["accept-ranges"], "bytes");
  for (const [range, start, end] of [
    ["bytes=0-1", 0, 1], ["bytes=-8", size - 8, size - 1], [`bytes=${size - 3}-`, size - 3, size - 1],
  ]) {
    const response = await http(film, "GET", { range });
    assert.equal(response.status, 206);
    assert.equal(response.headers["content-range"], `bytes ${start}-${end}/${size}`);
    assert.equal(Number(response.headers["content-length"]), end - start + 1);
  }
  assert.equal((await http(film, "GET", { range: `bytes=${size}-` })).status, 416);
});
