import assert from "node:assert/strict";
import test from "node:test";
import { readingDiagnostic } from "../../src/shared/reading-diagnostics";
import {
  failProcessing,
  partialArticle,
  resumeReading,
} from "./reading-fixtures";

const captionIssue = readingDiagnostic("captions_missing", "captions");
const material = () => ({
  ...partialArticle("https://example.org/article", "partial"),
  diagnostic: captionIssue,
  issue: "No native captions",
});

for (const stage of ["translation", "summary"] as const) {
  test(`a ${stage} failure keeps its recovery action alongside an earlier caption issue`, async () => {
    const saved = await failProcessing(material(), stage, "第二段");
    assert.deepEqual(saved.diagnostic, captionIssue);
    assert.equal(saved.source?.markdown, "First\n\nSecond");
    assert.equal(saved.chunks[0].translated, "第一段");
  });
}

test("truncated translation retains the source issue and reports its processing failure", async () => {
  const result = await resumeReading(material(), {
    translate: async () => ({ text: "部分第二段", truncated: true }),
    summarize: async () => "Introduction",
  });
  assert.deepEqual(result.draft.materials[0].diagnostic, captionIssue);
  assert.match(result.draft.materials[0].issue!, /No native captions/);
  assert.equal(result.failure?.readingDiagnostic?.stage, "translation");
  assert.ok(
    result.failure?.readingDiagnostic?.actions.includes("resume_processing"),
  );
  assert.equal(result.draft.materials[0].chunks[1].translated, "部分第二段");
  assert.equal(result.draft.materials[0].chunks[1].complete, false);
});
