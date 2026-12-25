import assert from "node:assert/strict";
import test from "node:test";
import {
  videoMaterial,
  transcript,
  chapters,
  videoSamples,
} from "../fixtures/reading-video";
import { readingMaterialSchema } from "../../src/shared/reading-contracts";
import { chapterTime } from "../../src/shared/video-reading";
import {
  readChapters,
  readingChunks,
  speechInput,
} from "../../src/worker/jobs/forwarding/video-reading";

for (const platform of Object.keys(
  videoSamples,
) as (keyof typeof videoSamples)[]) {
  test(
    platform + " keeps original evidence and renders only the chapter range",
    () => {
      const m = videoMaterial(platform);
      const source = m.source!;
      m.chunks = readingChunks(source, source.markdown!, 4096);
      const chunk = m.chunks[0];
      assert.equal(m.chunks.length, 1);
      assert.deepEqual(chunk.speech, { first: 0, last: 7 });
      assert.equal(chunk.original, transcript.join("\n"));
      const result = readChapters(
        m,
        chunk.speech!,
        JSON.stringify({ chapters }),
      )!;
      assert.equal(result.chapters.length, 2);
      assert.ok(result.text.includes("0:48–1:36"));
      assert.ok(!result.text.includes("0:12"));
      const time = chapterTime(source.evidence!, chapters[1]);
      if (platform === "xiaohongshu") assert.equal(time.url, undefined);
      else
        assert.ok(
          time.url!.endsWith(platform === "youtube" ? "&t=48s" : "?p=2&t=48"),
        );
      assert.equal(source.evidence!.segments.length, 8);
      Object.assign(chunk, {
        translated: result.text,
        chapters: result.chapters,
        complete: true,
      });
      assert.equal(readingMaterialSchema.safeParse(m).success, true);
      chunk.chapters![0].last = 4;
      assert.equal(readingMaterialSchema.safeParse(m).success, false);
    },
  );
}

test("reject invalid chapter coverage, invented URLs, missing settings and re-split captions", () => {
  const m = videoMaterial();
  for (const bad of [
    [chapters[0]],
    [{ ...chapters[0], last: 4 }, chapters[1]],
    [{ ...chapters[0], last: 2 }, chapters[1]],
    [chapters[0], { ...chapters[1], last: 8 }],
    [
      chapters[0],
      { ...chapters[1], body: chapters[1].body.replace("400", "800") },
    ],
    [
      chapters[0],
      {
        ...chapters[1],
        body: chapters[1].body + " [here](https://fixture.example.test)",
      },
    ],
    transcript.map((body, i) => ({
      first: i,
      last: i,
      title: "A",
      summary: "B",
      body,
    })),
  ])
    assert.equal(
      readChapters(m, { first: 0, last: 7 }, JSON.stringify({ chapters: bad })),
      undefined,
    );
});

test("one uninterrupted topic stays together and written resources remain separate", () => {
  const m = videoMaterial("youtube", transcript.slice(0, 4));
  const body = m.source!.markdown!.replace(
    "\n\n",
    "\n\n[参数表](https://fixture.example.test)\n\n",
  );
  const chunks = readingChunks(m.source!, body, 4096);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[1].original, "[参数表](https://fixture.example.test)");
  assert.equal(
    readChapters(
      m,
      chunks[0].speech!,
      JSON.stringify({ chapters: [chapters[0]] }),
    )?.chapters.length,
    1,
  );
});

test("long interviews preserve every line once across batches and provide boundary context", () => {
  const lines = Array.from({ length: 800 }, (_, i) => transcript[i % 8]);
  const m = videoMaterial("bilibili", lines);
  m.chunks = readingChunks(m.source!, m.source!.markdown!, 800);
  assert.ok(m.chunks.length > 10);
  assert.equal(m.chunks.map((c) => c.original).join("\n"), lines.join("\n"));
  assert.equal(readingMaterialSchema.safeParse(m).success, true);
  const second = m.chunks[1].speech!;
  const prompt = JSON.parse(speechInput(m, second));
  assert.equal(prompt.trackKind, "automatic");
  assert.equal(prompt.transcriptCoverage, "unknown");
  assert.equal(prompt.before, lines[second.first - 1]);
  assert.equal(prompt.after, lines[second.last + 1]);
  assert.equal(
    chapterTime(m.source!.evidence!, { first: 300, last: 305 }).label,
    "1:00:00–1:01:12",
  );
});
