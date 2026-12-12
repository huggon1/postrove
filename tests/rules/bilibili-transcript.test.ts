import test, { type TestContext } from "node:test";
import { videoAttempt, videoRuntime, publishReading } from "./video-fixtures";
import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  BilibiliTranscriptReader,
  normalizeSrt,
  selectBilibiliTrack,
} from "../../src/main/services/bilibili-transcript";
import { youtubeRuntimeVersion } from "../../src/main/services/youtube-transcript";
import {
  bilibiliJsonUrl,
  bilibiliReadSession,
} from "../../src/main/services/video-session";
import {
  videoIdentity,
  videoMatchesUrl,
} from "../../src/shared/video-contracts";
import { sourceSchema } from "../../src/shared/source-contracts";

const bvid = "BV1234567890",
  url = `https://www.bilibili.com/video/${bvid}?p=2`;
const srt =
  "1\r\n00:00:01,125 --> 00:00:03,000\r\n原文第一行\r\n第二行\r\n\r\n2\r\n00:00:05,000 --> 00:00:06,500\r\nNext caption.\r\n";
async function fixture(
  t: TestContext,
  options: {
    noSubs?: boolean;
    login?: boolean;
    sessionSubs?: boolean;
    wrongIdentity?: boolean;
    mismatchCid?: boolean;
    failExtractor?: boolean;
    subtitleUrl?: string;
    cover?: string;
  } = {},
) {
  const { root, runtimeRoot, evidenceRoot, manifest } = await videoRuntime(t);
  const calls: string[][] = [],
    requests: string[] = [];
  const reader = new BilibiliTranscriptReader(
    runtimeRoot,
    evidenceRoot,
    async (_exec, args, _dir, signal) => {
      calls.push(args);
      if (signal.aborted) throw new Error("Cancelled");
      if (options.failExtractor)
        throw new Error("temporary signed URL must stay private");
      return JSON.stringify({
        id: options.wrongIdentity ? "BV9999999999_p2" : `${bvid}_p2`,
        subtitles:
          options.noSubs || options.sessionSubs
            ? { danmaku: [{ ext: "xml", data: "chat" }] }
            : { "ai-zh": [{ ext: "srt", data: srt }] },
        formats: [{ url: "https://private.test/signed" }],
      });
    },
  );
  const session = {
    getJson: async (address: string, signal: AbortSignal) => {
      requests.push(address);
      if (signal.aborted) throw new Error("Cancelled");
      if (address.includes("/view?"))
        return {
          code: 0,
          data: {
            bvid,
            aid: 123,
            title: "Fixture video",
            owner: { name: "Fixture creator" },
            desc: "Source description\n\nhttps://example.org/material",
            pic: options.cover ?? "http://i0.hdslb.com/bfs/archive/fixture.jpg",
            pages: [
              { page: 1, cid: 456, duration: 10 },
              { page: 2, cid: 789, duration: 8, part: "Selected part" },
            ],
          },
        };
      if (address.includes("/v2?"))
        return {
          code: 0,
          data: {
            cid: options.mismatchCid ? 456 : 789,
            need_login_subtitle: options.login,
            subtitle: {
              subtitles: options.sessionSubs
                ? [
                    {
                      lan: "zh-CN",
                      subtitle_url:
                        options.subtitleUrl ??
                        "//aisubtitle.hdslb.com/bfs/subtitle/fixture.json?access=private",
                    },
                  ]
                : [],
            },
          },
        };
      return { body: [{ from: 1.125, to: 3, content: "Session subtitle" }] };
    },
  };
  return {
    root,
    reader,
    calls,
    requests,
    session,
    manifest,
    ...videoAttempt(reader, url, evidenceRoot, `bilibili/${bvid}-p2`, session),
  };
}

test("Bilibili SRT keeps source order, original text, selected part and safe timestamps", () => {
  const video = videoIdentity(url)!;
  const segments = normalizeSrt(srt, video, 8);
  assert.equal(segments[0].text, "原文第一行\n第二行");
  assert.equal(segments[0].url, `${url}&t=1`);
  assert.equal(segments[1].end, 6.5);
  assert.throws(() => normalizeSrt(srt, video, 1), /invalid_caption_time/);
  assert.throws(
    () => normalizeSrt("1\n00:00:03,000 --> 00:00:01,000\nBad", video),
    /invalid_caption_time/,
  );
  assert.equal(
    selectBilibiliTrack({
      subtitles: { danmaku: [{ ext: "xml", data: "Chat" }] },
    }),
    undefined,
  );
});

test("Bilibili explicitly queries captions, validates part/CID, and retains its immutable attempt", async (t) => {
  const f = await fixture(t);

  const { attempt } = f;
  const signal = new AbortController().signal;
  const result = await f.content(signal);
  const evidence = result.source.evidence!;
  assert.match(result.source.markdown!, /Source description/);
  assert.match(result.source.markdown!, /## Selected part/);
  assert.equal(
    result.source.images[0].url,
    "https://i0.hdslb.com/bfs/archive/fixture.jpg",
  );
  assert.deepEqual(result.references, [
    {
      url: "https://example.org/material",
      title: "https://example.org/material",
    },
  ]);
  assert.ok("video" in evidence);
  assert.equal(evidence.video.cid, "789");
  assert.equal(evidence.provenance.source, "platform_captions");
  assert.equal(evidence.provenance.kind, "automatic");
  assert.equal(
    videoMatchesUrl(evidence.video, "https://www.bilibili.com/video/av123?p=2"),
    true,
  );
  assert.equal(
    videoMatchesUrl(evidence.video, "https://www.bilibili.com/video/av123?p=1"),
    false,
  );
  assert.equal(
    sourceSchema.safeParse({
      ...result.source,
      sourceUrl: "https://www.bilibili.com/video/av123?p=2",
      sourceKey: "bilibili:video:av123:p:2",
    }).success,
    true,
  );
  assert.equal(f.calls.length, 1);
  assert.ok(
    f.calls[0].includes("--write-subs") &&
      f.calls[0].includes("--dump-single-json"),
  );
  assert.ok(f.calls[0].includes("all,-danmaku"));
  assert.equal(f.calls[0].at(-1), url);
  assert.equal(f.requests.length, 1);
  assert.equal(await f.file("captions.srt"), srt);
  assert.deepEqual(
    await f.reader.read(`${url}&t=3`, attempt, signal, f.session),
    result,
  );
  assert.equal(f.calls.length, 1);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(f.read(stop.signal), /Cancelled/);
  assert.deepEqual(await f.read(signal), result);
  const { manifest } = await publishReading(
    f.root,
    f.reader.evidenceRoot,
    attempt,
    url,
    "completed",
    result.source,
  );
  assert.equal(manifest.evidence[0].video.cid, "789");
  assert.equal(manifest.evidence[0].provenance.source, "platform_captions");
  assert.ok(
    manifest.evidenceFiles.some((file: { path: string }) =>
      file.path.endsWith("/captions.srt"),
    ),
  );
  const metadata = await f.file("metadata.json");
  assert.doesNotMatch(metadata, /private.test|signed/);
});

for (const scenario of [
  { login: true, expected: "need_login_subtitle", code: "login_required" },
  {
    login: false,
    expected: "bilibili_subtitles_unavailable",
    code: "captions_missing",
  },
])
  test(`Bilibili keeps ${scenario.expected} distinct from extraction and website login`, async (t) => {
    const f = await fixture(t, { noSubs: true, login: scenario.login });

    const signal = new AbortController().signal;
    const result = await f.content(signal);
    assert.match(result.source.markdown!, /Source description/);
    assert.equal(result.source.images.length, 1);
    assert.equal(result.source.evidence, undefined);
    assert.equal(result.diagnostic?.code, scenario.code);
    assert.equal(result.diagnostic?.stage, "captions");
    assert.deepEqual(await f.read(signal), result);
    assert.equal(f.calls.length, 1);
    assert.equal(f.requests.length, 2);
  });

test("Bilibili uses the application session subtitle endpoint after anonymous extraction fails", async (t) => {
  const f = await fixture(t, { sessionSubs: true, failExtractor: true });

  const result = await f.content();
  assert.equal(result.source.evidence?.trackKind, "unknown");
  assert.equal(result.source.evidence?.segments[0].text, "Session subtitle");
  assert.match(await f.file("captions.json"), /Session subtitle/);
  assert.doesNotMatch(
    await f.file("metadata.json"),
    /access=private|signed URL/,
  );
});

test("Bilibili rejects extractor/CID changes and subtitle destinations outside its source boundary", async (t) => {
  for (const options of [
    { wrongIdentity: true },
    { sessionSubs: true, mismatchCid: true },
    {
      sessionSubs: true,
      subtitleUrl: "https://evil.test/bfs/subtitle/fixture.json",
    },
  ]) {
    const f = await fixture(t, options);

    const result = await f.content();
    assert.equal(
      result.diagnostic?.evidence?.failureCode,
      "subtitleUrl" in options
        ? "transcript_access_url_rejected"
        : "transcript_identity_changed",
    );
    assert.equal(result.source.evidence, undefined);
    assert.match(result.source.markdown!, /Source description/);
    assert.equal(
      f.requests.some((url) => url.includes("evil.test")),
      false,
    );
  }
  assert.throws(() =>
    bilibiliJsonUrl("https://api.bilibili.com@evil.test/x/player/wbi/v2"),
  );
});

test("Bilibili session cookies remain in memory and scope requests to their actual host", async (t) => {
  const seen: { headers: { Cookie?: string } }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init: (typeof seen)[number]) => {
      seen.push(init);
      return new Response('{"code":0,"data":{}}');
    },
  );

  const session = bilibiliReadSession({
    cookies: async (url: string) => {
      assert.equal(new URL(url).hostname, "api.bilibili.com");
      return [{ name: "SESSDATA", value: "fixture-private" }];
    },
  } as Parameters<typeof bilibiliReadSession>[0]);
  await session.getJson(
    "https://api.bilibili.com/x/player/wbi/v2?bvid=BV1234567890&cid=789",
    new AbortController().signal,
  );
  await session.getJson(
    "https://aisubtitle.hdslb.com/bfs/subtitle/fixture.json",
    new AbortController().signal,
  );
  assert.equal(seen[0].headers.Cookie, "SESSDATA=fixture-private");
  assert.equal(seen[1].headers.Cookie, undefined);
  const stop = new AbortController();
  stop.abort();
  const f = await fixture(t);
  await assert.rejects(f.read(stop.signal), /Cancelled/);
  assert.equal(f.calls.length, 0);
});

test("Bilibili active cancellation retains captured metadata and classified attempt state", async (t) => {
  const f = await fixture(t);

  const running = Promise.withResolvers<void>();
  const reader = new BilibiliTranscriptReader(
    join(f.root, "runtime"),
    f.reader.evidenceRoot,
    async (_exe, _args, _directory, signal) => {
      running.resolve();
      return new Promise<string>((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(new Error("Cancelled")), {
          once: true,
        }),
      );
    },
  );
  const stop = new AbortController();
  const result = reader.read(url, f.attempt, stop.signal, f.session);
  await running.promise;
  stop.abort();
  await assert.rejects(result, /Cancelled/);
  assert.equal(
    JSON.parse(await f.file("reader-attempt.json")).reason,
    "cancelled",
  );
  assert.equal(JSON.parse(await f.file("metadata.json")).video.cid, "789");
});

test("Bilibili HTTP failures retain the observed status independently of login", async (t) => {
  const { fetchBilibiliJson } =
    await import("../../src/main/services/video-session");
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("denied", { status: 403 }),
  );
  await assert.rejects(
    fetchBilibiliJson(
      "https://api.bilibili.com/x/web-interface/view?bvid=BV1234567890",
      new AbortController().signal,
    ),
    /^Error: bilibili_http_403$/,
  );
});

test("Bilibili unavailable state preserves the original failing stage", async (t) => {
  const f = await fixture(t, { noSubs: true, login: true });

  await f.read();
  const state = JSON.parse(await f.file("reader-attempt.json"));
  assert.equal(state.stage, "captions");
  const sourceId = randomUUID();
  await f.reader.read(url, sourceId, new AbortController().signal, {
    getJson: async () => ({ code: -403 }),
  });
  const sourceState = JSON.parse(
    await readFile(
      join(
        f.reader.evidenceRoot,
        sourceId,
        "bilibili",
        `${bvid}-p2/reader-attempt.json`,
      ),
      "utf8",
    ),
  );
  assert.equal(sourceState.stage, "source");
  assert.equal(sourceState.reason, "bilibili_api_-403");
});

test("Bilibili retains metadata during missing runtime and resumes the same attempt after preparation", async (t) => {
  const f = await fixture(t);

  const { manifest } = f;
  await rm(manifest);
  const first = await f.content();
  assert.equal(first.diagnostic?.stage, "readiness");
  assert.equal(first.source.evidence, undefined);
  assert.match(first.source.markdown!, /Fixture creator/);
  assert.match(first.source.markdown!, /Selected part/);
  assert.equal(first.source.images.length, 1);
  assert.equal(first.references.length, 1);
  assert.equal(f.calls.length, 0);
  await writeFile(manifest, JSON.stringify(youtubeRuntimeVersion));
  const resumed = await f.content();
  assert.equal(resumed.diagnostic, undefined);
  assert.equal(resumed.source.evidence?.segments.length, 2);
  assert.equal(f.calls.length, 1);
});

test("Bilibili subtitle endpoint failure keeps the verified description, cover and references", async (t) => {
  const f = await fixture(t, { noSubs: true });

  const result = await f.reader.read(
    url,
    randomUUID(),
    new AbortController().signal,
    {
      getJson: (address, signal) =>
        address.includes("/v2?")
          ? Promise.reject(new Error("bilibili_http_503"))
          : f.session.getJson(address, signal),
    },
  );
  assert.equal(result.outcome, "content");
  assert.match(result.source.markdown!, /Source description/);
  assert.equal(result.source.images.length, 1);
  assert.equal(result.references.length, 1);
  assert.equal(result.source.evidence, undefined);
  assert.equal(result.diagnostic?.evidence?.httpStatus, 503);
});

test("Bilibili public covers stay within source image hosts", async (t) => {
  for (const cover of [
    "https://user@i0.hdslb.com/cover.jpg",
    "https://evil.test/cover.jpg",
    "https://i0.hdslb.com:8080/cover.jpg",
  ]) {
    const f = await fixture(t, { cover });

    const result = await f.content();
    assert.deepEqual(result.source.images, []);
  }
});
