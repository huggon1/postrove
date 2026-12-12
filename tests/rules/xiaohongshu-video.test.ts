import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { scratch } from "./fixtures";
import { videoAttempt, publishReading } from "./video-fixtures";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { failProcessing, partialChunks } from "./reading-fixtures";
import {
  XiaohongshuVideoReader,
  type XhsVideoDependencies,
} from "../../src/main/services/xiaohongshu-video";
import type { SpeechResult } from "../../src/shared/speech-contracts";
import { sourceSchema } from "../../src/shared/source-contracts";
import { readingDiagnostic } from "../../src/shared/reading-diagnostics";
const id = "abcdef1234567890abcdef12",
  url = `https://www.xiaohongshu.com/explore/${id}?xsec_token=fictional-access`;
const metadata = {
  id,
  title: "Fictional spoken note",
  description: "Written description\n\nhttps://example.org/creator-material",
  uploader: "Fixture",
  duration: 12,
  images: [{ url: "https://example.test/cover.jpg", alt: "Video cover" }],
};
const speech: SpeechResult = {
  status: "completed",
  provenance: "application_asr",
  backend: "whisper.cpp",
  runtimeVersion: "fixture",
  model: "fixture",
  modelSha256: "a".repeat(64),
  language: "auto",
  duration: 12,
  totalChunks: 1,
  chunks: [
    {
      index: 0,
      start: 0,
      end: 12,
      state: "speech",
      detectedLanguage: "zh",
      segments: [
        { id: "speech-0-0", start: 1, end: 3, text: "  这是口述内容。" },
      ],
    },
  ],
  segments: [{ id: "speech-0-0", start: 1, end: 3, text: "  这是口述内容。" }],
};
async function fixture(
  t: TestContext,
  overrides: Partial<XhsVideoDependencies> = {},
) {
  const root = await scratch(t);
  let reads = 0,
    downloads = 0;
  const reader = new XiaohongshuVideoReader(root, {
    media: {
      available: async () => true,
      read: async () => {
        reads++;
        return {
          note: { id, url, requestUrl: url },
          metadata,
          cookies: "guest",
          media: {
            url: "https://sns-video-bd.xhscdn.com/fixture.mp4",
            allowedHosts: ["sns-video-bd.xhscdn.com"],
            headers: {},
          },
        };
      },
    },
    acquire: async () => {
      downloads++;
      return { path: join(root, "fixture.mp4") };
    },
    speech: { transcribe: async () => speech },
    ...overrides,
  });
  return {
    reader,
    root,
    ...videoAttempt(reader, url, root, `xiaohongshu/${id}`),
    reads: () => reads,
    downloads: () => downloads,
  };
}
test("XHS video composes written text, cover and ASR with separate provenance", async (t) => {
  const f = await fixture(t);

  const result = await f.content();
  assert.match(result.source.markdown!, /Written description/);
  assert.match(result.source.markdown!, /这是口述内容/);
  assert.equal(result.source.images.length, 1);
  assert.match(result.source.markdown!, /Fixture/);
  assert.deepEqual(result.references, [
    {
      url: "https://example.org/creator-material",
      title: "https://example.org/creator-material",
    },
  ]);
  assert.equal(result.source.sourceUrl, url);
  const evidence = result.source.evidence!;
  assert.ok("provenance" in evidence);
  assert.equal(evidence.provenance.source, "application_asr");
  assert.equal(evidence.language, "zh");
  assert.equal(evidence.visualCoverage, "unknown");
  assert.equal(evidence.segments[0].text, speech.segments[0].text);
  assert.equal(evidence.segments[0].url, url);
  assert.equal(evidence.segments[0].start, 1);
  assert.equal(evidence.transcriptCoverage, "complete");
  assert.equal(result.source.completeness, "partial");
  const shortSource = {
    ...result.source,
    sourceUrl: "https://xhslink.com/o/fictional",
    resolvedSourceUrl: url,
  };
  assert.equal(sourceSchema.safeParse(shortSource).success, true);
  assert.equal(
    sourceSchema.safeParse({
      ...shortSource,
      sourceUrl: "https://evil.test/fictional",
    }).success,
    false,
  );
  assert.equal(
    sourceSchema.safeParse({
      ...shortSource,
      resolvedSourceUrl: url.replace(id, "b".repeat(24)),
    }).success,
    false,
  );
  const again = await f.read();
  assert.deepEqual(again, result);
  assert.equal(f.reads(), 1);
  assert.equal(f.downloads(), 1);
  assert.deepEqual(JSON.parse(await f.file("transcription.json")), speech);
});
test("XHS public evidence keeps bounded times while raw ASR retains recognizer estimates", async (t) => {
  const segments = speech.segments.map((segment) => ({
    ...segment,
    end: speech.duration!,
    recognizerEnd: speech.duration! + 0.5,
  }));
  const recognized = {
    ...speech,
    chunks: speech.chunks.map((chunk) => ({ ...chunk, segments })),
    segments,
  };
  const f = await fixture(t, {
    speech: {
      transcribe: async (request) => {
        await request.onProgress?.({ ...recognized, status: "partial" });
        return recognized;
      },
    },
  });

  const result = await f.content();
  assert.deepEqual(result.source.evidence?.segments, [
    {
      id: "segment-1",
      start: recognized.segments[0].start,
      end: recognized.segments[0].end,
      text: recognized.segments[0].text,
      url,
    },
  ]);
  assert.equal(result.source.evidence?.transcriptCoverage, "complete");
  const raw = JSON.parse(await f.file("transcription.json"));
  assert.equal(raw.segments[0].recognizerEnd, 12.5);
  assert.deepEqual(raw, recognized);
});
test("XHS silent or music fixture records zero recognized speech segments and retains page content", async (t) => {
  const f = await fixture(t, {
    speech: {
      transcribe: async () => ({
        ...speech,
        segments: [],
        chunks: [
          { index: 0, start: 0, end: 12, state: "no_speech", segments: [] },
        ],
      }),
    },
  });

  const result = await f.content();
  assert.equal(result.source.evidence, undefined);
  assert.match(result.source.completenessNote, /zero_segments/);
  assert.match(result.source.markdown!, /Written description/);
  assert.equal(result.source.images.length, 1);
  const state = JSON.parse(await f.file("reader-attempt.json"));
  assert.equal(state.speechStatus, "completed");
  assert.equal(state.visualCoverage, "unknown");
});
test("XHS media rejection retains same-note metadata and the original source stage", async (t) => {
  const f = await fixture(t, {
    media: {
      available: async () => true,
      read: async () => ({
        note: { id, url, requestUrl: url },
        metadata,
        cookies: "absent",
        issue: "access_parameters_invalid",
      }),
    },
  });

  const result = await f.content();
  assert.match(result.source.completenessNote, /access_parameters_invalid/);
  assert.equal(result.diagnostic?.stage, "access");
  assert.deepEqual(result.diagnostic?.actions, ["provide_access_link"]);
  assert.deepEqual((await f.read()).diagnostic, result.diagnostic);
  assert.equal(f.downloads(), 0);
  assert.match(result.source.markdown!, /Written description/);
});
test("XHS observed login and verification challenges retain their specific causes", async (t) => {
  for (const accessIssue of [
    "login_required",
    "verification_required",
  ] as const) {
    const f = await fixture(t, {
      context: async () => ({ fallback: metadata, accessIssue }),
    });

    const result = await f.content();
    assert.equal(result.diagnostic?.code, accessIssue);
    assert.equal(result.diagnostic?.stage, "access");
    assert.match(result.source.completenessNote, new RegExp(accessIssue));
    assert.equal(f.reads(), 0);
    assert.equal(f.downloads(), 0);
  }
});
test("XHS missing ASR model is separate from website access and skips the media download", async (t) => {
  const f = await fixture(t, {
    speech: {
      check: async () => ({
        backend: "whisper.cpp",
        runtime: "ready",
        model: "missing",
        issue: "model_missing",
      }),
      transcribe: async () => {
        throw new Error("should_not_run");
      },
    },
  });

  const result = await f.content();
  assert.equal(result.diagnostic?.stage, "readiness");
  assert.deepEqual(result.diagnostic?.actions, ["setup_component"]);
  assert.equal(result.diagnostic?.evidence?.failureCode, "model_missing");
  assert.match(result.source.completenessNote, /model_missing/);
  assert.equal(f.downloads(), 0);
});

test("XHS readiness-blocked attempts resume once the local model becomes ready", async (t) => {
  let ready = false;
  const f = await fixture(t, {
    speech: {
      check: async () => ({
        backend: "whisper.cpp",
        runtime: "ready",
        model: ready ? "ready" : "missing",
        ...(ready ? {} : { issue: "model_missing" }),
      }),
      transcribe: async () => speech,
    },
  });

  const signal = new AbortController().signal;
  const first = await f.read(signal);
  assert.equal(first.diagnostic?.stage, "readiness");
  assert.equal(f.reads(), 1);
  assert.deepEqual(await f.read(signal), first);
  assert.equal(f.reads(), 1);
  ready = true;
  const resumed = await f.content(signal);
  assert.equal(resumed.diagnostic, undefined);
  assert.match(resumed.source.markdown!, /Written description/);
  assert.match(resumed.source.markdown!, /这是口述内容/);
  assert.equal(resumed.source.images.length, 1);
  assert.equal(resumed.source.evidence?.segments.length, 1);
  assert.equal(f.downloads(), 1);
  assert.equal(f.reads(), 2);
});

test("XHS resource retry keeps metadata and earlier speech when later media access fails", async (t) => {
  let resumed = false;
  const priorSpeech: SpeechResult = {
    ...speech,
    status: "partial",
    issue: { code: "model_missing" },
  };
  const f = await fixture(t, {
    context: async () => {
      if (resumed) throw new Error("download_failed");
      return {};
    },
    speech: {
      check: async () => ({
        backend: "whisper.cpp",
        runtime: "ready",
        model: "ready",
      }),
      transcribe: async () => priorSpeech,
    },
  });

  const first = await f.content();
  assert.equal(first.diagnostic?.stage, "readiness");
  const raw = await f.file("transcription.json");
  resumed = true;
  const result = await f.content();
  assert.match(result.source.markdown!, /Written description/);
  assert.match(result.source.markdown!, /这是口述内容/);
  assert.equal(result.source.images.length, 1);
  assert.equal(result.source.evidence?.transcriptCoverage, "partial");
  assert.equal(result.diagnostic?.evidence?.failureCode, "download_failed");
  assert.equal(await f.file("transcription.json"), raw);
  assert.equal(result.references.length, 1);
});

test("XHS committed page metadata survives a media adapter with missing metadata", async (t) => {
  const f = await fixture(t, {
    context: async () => ({ fallback: metadata }),
    media: {
      available: async () => true,
      read: async () => ({
        note: { id, url, requestUrl: url },
        cookies: "guest",
        issue: "extraction_failed",
      }),
    },
  });

  const result = await f.content();
  assert.match(result.source.markdown!, /Written description/);
  assert.equal(result.source.images.length, 1);
  assert.equal(result.references.length, 1);
});
test("XHS completed chunks survive a later speech failure", async (t) => {
  const partial = {
    ...speech,
    status: "partial" as const,
    issue: { code: "process_failed" as const },
  };
  const f = await fixture(t, {
    speech: {
      transcribe: async (request) => {
        await request.onProgress?.(partial);
        return partial;
      },
    },
  });

  const result = await f.content();
  assert.equal(result.source.evidence?.transcriptCoverage, "partial");
  assert.match(result.source.markdown!, /这是口述内容/);
  assert.match(result.source.completenessNote, /process_failed/);
  assert.equal(result.diagnostic?.stage, "transcription");
  assert.equal(result.diagnostic?.evidence?.failureCode, "process_failed");
});
test("XHS cancellation preserves the original metadata and completed speech checkpoint", async (t) => {
  const controller = new AbortController();
  const f = await fixture(t, {
    speech: {
      transcribe: async (request) => {
        await request.onProgress?.({ ...speech, status: "partial" });
        controller.abort();
        throw new Error("Cancelled");
      },
    },
  });

  await assert.rejects(f.read(controller.signal), /Cancelled/);
  const saved = JSON.parse(await f.file("source.json"));
  assert.match(saved.markdown, /Written description/);
  assert.match(saved.markdown, /这是口述内容/);
  assert.equal(saved.evidence.transcriptCoverage, "partial");
  const { directory: packaged } = await publishReading(
    f.root,
    f.root,
    f.attempt,
    url,
    "cancelled",
  );
  const exported = join(packaged, "evidence", "xiaohongshu", id);
  assert.match(
    await readFile(join(exported, "source.json"), "utf8"),
    /这是口述内容/,
  );
  assert.equal(
    JSON.parse(await readFile(join(exported, "reader-attempt.json"), "utf8"))
      .state,
    "cancelled",
  );
  assert.match(
    await readFile(join(exported, "source-metadata.json"), "utf8"),
    /Written description/,
  );
  const recovered = await f.content();
  assert.equal(f.reads(), 1);
});
test("XHS unrelated metadata, unknown failures and invalid attempt identities remain bounded", async (t) => {
  const f = await fixture(t, {
    context: async () => ({ fallback: { ...metadata, id: "b".repeat(24) } }),
  });

  const result = await f.read();
  assert.deepEqual(result, {
    outcome: "unavailable",
    reason: "xiaohongshu_identity_changed",
    diagnostic: readingDiagnostic("unknown", "source", {
      failureCode: "xiaohongshu_identity_changed",
    }),
  });
  assert.equal(f.reads(), 0);
  await assert.rejects(
    f.reader.read(url, "../escape", new AbortController().signal),
    /identity/,
  );
});

for (const stage of ["translation", "summary"] as const) {
  test(`XHS partial speech diagnosis survives a later ${stage} failure`, async (t) => {
    const f = await fixture(t, {
      speech: {
        transcribe: async () => ({
          ...speech,
          status: "partial",
          issue: { code: "process_failed" },
        }),
      },
    });

    const captured = await f.content();
    const saved = await failProcessing(
      {
        id: "main",
        role: "main",
        url,
        title: "Fixture",
        state: "partial",
        source: captured.source,
        diagnostic: captured.diagnostic,
        issue: "Saved speech process observation",
        summary: "",
        chunks: partialChunks("Saved first"),
      },
      stage,
      "Translated second",
    );
    assert.deepEqual(saved.diagnostic, captured.diagnostic);
    assert.equal(saved.chunks[0].translated, "Saved first");
    assert.match(saved.source!.markdown!, /这是口述内容/);
  });
}

test("XHS media transfer failure preserves the media stage independently of login", async (t) => {
  const f = await fixture(t, {
    acquire: async () => {
      throw new Error("download_failed");
    },
  });

  const result = await f.content();
  assert.equal(result.diagnostic?.stage, "media");
  assert.equal(result.diagnostic?.code, "unknown");
  assert.equal(result.diagnostic?.evidence?.failureCode, "download_failed");
});
