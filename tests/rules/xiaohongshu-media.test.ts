import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { videoRuntime } from "./video-fixtures";
import { scratch } from "./fixtures";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  XiaohongshuMediaReader,
  XhsMediaError,
  classifyXhsFailure,
  normalizeXhsVideoMetadata,
  resolveXhsNote,
  xhsCookieFile,
  xhsNoteIdentity,
  runXhsProcess,
  type XhsCookie,
  type XhsProcessRunner,
} from "../../src/main/services/xiaohongshu-media";
import { normalizeXhsDetail } from "../../src/platforms/adapters/xhs";

const id = "abcdef1234567890abcdef12";
const url = `https://www.xiaohongshu.com/explore/${id}`;
const full = `${url}?xsec_token=fictional-access&xsec_source=pc_share`;
const note = xhsNoteIdentity(full)!;
const metadata = {
  id,
  title: "Fictional video",
  description: "The written description",
  uploader_id: "fictional-author",
  thumbnails: [{ url: "https://sns-webpic.example.test/cover.jpg" }],
  formats: [
    {
      url: "https://sns-video-bd.xhscdn.com/fictional.mp4",
      duration: 12,
      acodec: "aac",
    },
  ],
};
const cookie: XhsCookie = {
  name: "a1",
  value: "fictional-guest-cookie",
  domain: ".xiaohongshu.com",
  path: "/",
  expires: -1,
  secure: true,
};
async function fixture(t: TestContext, run: XhsProcessRunner) {
  const { runtimeRoot, evidenceRoot: directory } = await videoRuntime(t);
  const reader = new XiaohongshuMediaReader(runtimeRoot, run);
  type Input = Parameters<typeof reader.read>[0];
  const read = (
    options: Partial<Pick<Input, "cookies" | "fallback" | "signal">> = {},
  ) =>
    reader.read({
      url: full,
      directory,
      signal: new AbortController().signal,
      ...options,
    });
  return { reader, directory, read };
}
test("XHS request identity retains full share parameters across supported note routes", () => {
  for (const path of ["explore", "discovery/item", "search_result"]) {
    const result = xhsNoteIdentity(
      `https://xiaohongshu.com/${path}/${id}?xsec_token=fictional-access&xsec_source=pc_share#ignored`,
    );
    assert.equal(result?.id, id);
    assert.equal(result?.url, url);
    assert.equal(result?.requestUrl, full);
  }
  for (const raw of [
    url.replace("https:", "http:"),
    url.replace("www.xiaohongshu.com", "evil.test"),
    `https://user@www.xiaohongshu.com/explore/${id}`,
    `${url}:bad`,
    url.replace(id, "another-id"),
  ])
    assert.equal(xhsNoteIdentity(raw), undefined);
});
test("XHS share short links resolve only through known share hosts", async () => {
  const seen: string[] = [];
  const fetcher = (async (input: URL | RequestInfo, options: RequestInit) => {
    seen.push(String(input));
    assert.equal(options.redirect, "manual");
    return new Response(null, {
      status: 302,
      headers: {
        location: seen.length === 1 ? "https://xhslink.cn/o/fictional" : full,
      },
    });
  }) as typeof fetch;
  assert.equal(
    (
      await resolveXhsNote(
        "https://xhslink.com/a/fictional",
        new AbortController().signal,
        fetcher,
      )
    ).requestUrl,
    full,
  );
  assert.equal(seen.length, 2);
  await assert.rejects(
    resolveXhsNote(
      "https://xhslink.com/fictional",
      new AbortController().signal,
      (async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.test/" },
        })) as typeof fetch,
    ),
    /identity_changed/,
  );
});
test("XHS short-link loops and cancellation have bounded outcomes", async () => {
  let calls = 0;
  await assert.rejects(
    resolveXhsNote(
      "https://xhslink.com/fictional",
      new AbortController().signal,
      (async () => {
        calls++;
        return new Response(null, {
          status: 302,
          headers: { location: "/fictional" },
        });
      }) as typeof fetch,
    ),
    /source_unavailable/,
  );
  assert.equal(calls, 5);
  await assert.rejects(resolveXhsNote(full, AbortSignal.abort()), /Cancelled/);
});
test("XHS cookies keep guest transport separate and exclude unrelated or malformed credentials", () => {
  const text = xhsCookieFile([
    cookie,
    { ...cookie, domain: "evilxiaohongshu.com", value: "unrelated" },
    { ...cookie, value: "line\ninjection" },
    { ...cookie, expires: 1, value: "expired" },
  ]);
  assert.match(text, /fictional-guest-cookie/);
  assert.doesNotMatch(text, /unrelated|injection|expired/);
});
test("XHS metadata validates identity, selects audio-bearing CDN media and strips request credentials", () => {
  const result = normalizeXhsVideoMetadata(
    {
      ...metadata,
      http_headers: {
        Cookie: "secret",
        Authorization: "secret",
        "User-Agent": "Fixture",
      },
      formats: [
        { url: "https://evil.test/media.mp4", acodec: "aac" },
        { url: "https://sns-video-bd.xhscdn.com/silent.mp4", acodec: "none" },
        ...metadata.formats,
      ],
    },
    note,
  );
  assert.equal(result.metadata.duration, 12);
  assert.equal(result.metadata.description, metadata.description);
  assert.equal(result.media?.url, metadata.formats[0].url);
  assert.deepEqual(result.media?.allowedHosts, ["sns-video-bd.xhscdn.com"]);
  assert.equal(result.media?.headers.Referer, full);
  assert.equal(result.media?.headers.Cookie, undefined);
  assert.throws(
    () => normalizeXhsVideoMetadata({ ...metadata, id: "b".repeat(24) }, note),
    /identity_changed/,
  );
});
test("XHS metadata-only results keep written content and covers", () => {
  const result = normalizeXhsVideoMetadata({ ...metadata, formats: [] }, note);
  assert.equal(result.media, undefined);
  assert.equal(result.metadata.images.length, 1);
  assert.equal(result.metadata.title, metadata.title);
});

test("XHS observed HTTP CDN streams and covers use HTTPS and select an audio-bearing format", () => {
  const result = normalizeXhsVideoMetadata(
    {
      ...metadata,
      thumbnails: [
        { url: "http://sns-webpic-qc.xhscdn.com/cover.jpg?image=fictional" },
      ],
      formats: [
        {
          url: "http://sns-video-v6.xhscdn.com/video.m4s?token=fictional",
          audio_channels: 0,
          filesize: 1,
        },
        {
          url: "http://sns-video-v6.xhscdn.com/unknown.mp4",
          acodec: "unknown",
          filesize: 2,
        },
        {
          url: "http://sns-video-v6.xhscdn.com/spoken.mp4?token=fictional",
          acodec: "aac",
          audio_channels: 2,
          filesize: 30,
        },
      ],
    },
    note,
  );
  assert.equal(
    result.media?.url,
    "https://sns-video-v6.xhscdn.com/spoken.mp4?token=fictional",
  );
  assert.deepEqual(result.media?.allowedHosts, ["sns-video-v6.xhscdn.com"]);
  assert.equal(
    result.metadata.images[0].url,
    "https://sns-webpic-qc.xhscdn.com/cover.jpg?image=fictional",
  );
});

test("XHS CDN upgrading rejects credentialed, ported and unrelated HTTP addresses", () => {
  for (const address of [
    "http://user@sns-video-v6.xhscdn.com/media.mp4",
    "http://sns-video-v6.xhscdn.com:8080/media.mp4",
    "http://sns-video-v6.xhscdn.com:80/media.mp4",
    "https://sns-video-v6.xhscdn.com:443/media.mp4",
    "http://evil.test/media.mp4",
    "http://evilxhscdn.com/media.mp4",
  ]) {
    const result = normalizeXhsVideoMetadata(
      {
        ...metadata,
        thumbnails: [{ url: address }],
        formats: [{ url: address, acodec: "aac" }],
      },
      note,
    );
    assert.equal(result.media, undefined);
    assert.deepEqual(result.metadata.images, []);
  }
});
test("XHS failure classification requires an observed access challenge", () => {
  assert.equal(classifyXhsFailure("HTTP Error 403"), "extraction_failed");
  assert.equal(
    classifyXhsFailure("Unable to extract initial state"),
    "extraction_failed",
  );
  assert.equal(classifyXhsFailure("Login required to view"), "login_required");
  assert.equal(classifyXhsFailure("安全验证"), "verification_required");
  assert.equal(
    classifyXhsFailure("xsec_token expired"),
    "access_parameters_invalid",
  );
  assert.equal(classifyXhsFailure("300031"), "source_unavailable");
});
test("XHS extractor uses the pinned runtime, full URL and ephemeral profile cookies", async (t) => {
  const f = await fixture(t, async (_executable, args, directory) => {
    assert.equal(args.at(-1), full);
    assert.equal(args.at(-2), "--");
    const file = args[args.indexOf("--cookies") + 1];
    assert.equal(file, join(directory, "cookies.txt"));
    assert.match(await readFile(file, "utf8"), /fictional-guest-cookie/);
    if (process.platform !== "win32")
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    return JSON.stringify({
      ...metadata,
      http_headers: { Cookie: "secret" },
      nested: { cookies: "secret" },
    });
  });

  assert.equal(await f.reader.available(), true);
  const result = await f.read({ cookies: [cookie] });
  assert.equal(result.cookies, "guest");
  assert.equal(result.issue, undefined);
  assert.ok(result.media);
  assert.deepEqual(await readdir(f.directory), ["metadata.json"]);
  assert.doesNotMatch(
    await readFile(join(f.directory, "metadata.json"), "utf8"),
    /secret/,
  );
});
test("XHS failed media extraction retains same-note page metadata without inferring sign-in", async (t) => {
  const f = await fixture(t, async () => {
    throw new XhsMediaError("extraction_failed");
  });

  const fallback = normalizeXhsVideoMetadata(metadata, note).metadata;
  const result = await f.read({
    fallback,
    cookies: [{ ...cookie, name: "web_session" }],
  });
  assert.equal(result.metadata?.description, metadata.description);
  assert.equal(result.issue, "extraction_failed");
  assert.equal(result.cookies, "account_session_present");
  assert.deepEqual(await readdir(f.directory), []);
});
test("XHS output budgets and identity mismatches preserve only the verified fallback", async (t) => {
  for (const [raw, expected] of [
    ["x".repeat(8 * 1024 * 1024 + 1), "output_budget"],
    [JSON.stringify({ ...metadata, id: "b".repeat(24) }), "identity_changed"],
  ]) {
    const f = await fixture(t, async () => raw);

    const result = await f.read();
    assert.equal(result.issue, expected);
    assert.equal(result.metadata, undefined);
    assert.equal(result.media, undefined);
    assert.deepEqual(await readdir(f.directory), []);
  }
});
for (const sample of [
  {
    name: "sparse extractor metadata retains the verified page text and cover",
    raw: { id, formats: metadata.formats },
    images: 1,
  },
  {
    name: "blank or abbreviated extractor fields keep fuller matching page metadata",
    raw: {
      ...metadata,
      title: "  ",
      description: "The written",
      uploader: "\n",
      uploader_id: "",
      thumbnails: [{ url: "https://example.test/alternate.jpg" }],
    },
    images: 2,
  },
])
  test(`XHS ${sample.name}`, async (t) => {
    const f = await fixture(t, async () => JSON.stringify(sample.raw));
    const fallback = normalizeXhsVideoMetadata(metadata, note).metadata;
    const result = await f.read({ fallback });
    assert.equal(result.metadata?.title, metadata.title);
    assert.equal(result.metadata?.description, metadata.description);
    assert.equal(result.metadata?.uploader, metadata.uploader_id);
    assert.equal(result.metadata?.images.length, sample.images);
    assert.ok(result.media);
  });
test("XHS cancellation drains the injected extractor and removes temporary cookies", async (t) => {
  const controller = new AbortController();
  const f = await fixture(t, async (_executable, _args, _directory, signal) => {
    controller.abort();
    assert.equal(signal.aborted, true);
    throw new Error("Cancelled");
  });

  await assert.rejects(
    f.read({ signal: controller.signal, cookies: [cookie] }),
    /Cancelled/,
  );
  assert.deepEqual(await readdir(f.directory), []);
});
test("XHS image/text normalization retains the existing body and image order", () => {
  const source = normalizeXhsDetail(
    {
      data: {
        note: {
          type: "normal",
          title: "Image note",
          desc: "Body",
          imageList: [
            { urlDefault: "https://example.test/one.jpg" },
            { urlDefault: "https://example.test/two.jpg" },
          ],
        },
      },
    },
    id,
  );
  assert.equal(source.sourceUrl, url);
  assert.equal(source.images.length, 2);
  assert.deepEqual(
    source.contentBlocks
      .filter((block) => block.type === "image")
      .map((block) => block.imageId),
    ["xhs-image-0", "xhs-image-1"],
  );
});

test("XHS native cancellation drains the extractor process tree before settling", async (t) => {
  const root = await scratch(t);
  const controller = new AbortController();
  const pidFile = join(root, "child.pid");
  const script =
    "const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: 'ignore'}); require('node:fs').writeFileSync(process.argv[1], String(child.pid)); setInterval(() => {}, 1000);";
  const operation = runXhsProcess(
    process.execPath,
    ["-e", script, pidFile],
    root,
    controller.signal,
  ).then(
    () => undefined,
    (error) => error as Error,
  );
  try {
    let pid = 0;
    for (let count = 0; count < 100 && !pid; count++) {
      pid = Number(await readFile(pidFile, "utf8").catch(() => "0"));
      if (!pid) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(pid > 0, "Controlled extractor child started");
    controller.abort();
    assert.match((await operation)?.message ?? "", /Cancelled/);
    let alive = true;
    for (let count = 0; count < 100 && alive; count++) {
      try {
        process.kill(pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch (error) {
        assert.equal((error as NodeJS.ErrnoException).code, "ESRCH");
        alive = false;
      }
    }
    assert.equal(alive, false, "Extractor descendants exited");
  } finally {
    controller.abort();
    await operation;
  }
});
