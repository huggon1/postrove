import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { ReadingMaterial } from "../../src/shared/reading-contracts";
import { ExecutionFailure } from "../../src/shared/task-failure";
import {
  runReadingJob,
  type ReadingDependencies,
} from "../../src/worker/jobs/forwarding/reading";
import type {
  ForwardingJobCommand,
  ForwardingJobEventContract,
} from "../../src/worker/jobs/forwarding/contracts";
import { modelConfig } from "./fixtures";

export function partialChunks(
  translated = "第一段",
): ReadingMaterial["chunks"] {
  return [
    { index: 0, original: "First", translated, complete: true },
    { index: 1, original: "Second", translated: "", complete: false },
  ];
}

export function partialArticle(
  url: string,
  completeness: "complete" | "partial",
): ReadingMaterial {
  return {
    id: "main",
    role: "main",
    url,
    title: "Fictional article",
    state: "partial",
    summary: "",
    chunks: partialChunks(),
    source: {
      sourceUrl: url,
      platform: "web",
      title: "Fictional article",
      sourceIdentity: "Fixture",
      fetchedAt: new Date().toISOString(),
      markdown: "First\n\nSecond",
      contentBlocks: [{ type: "text", text: "First\n\nSecond" }],
      images: [],
      completeness,
      completenessNote:
        completeness === "complete" ? "Fixture" : "Page text only",
    },
  };
}

export async function resumeReading(
  material: ReadingMaterial,
  deps: Partial<ReadingDependencies>,
  command: Omit<ForwardingJobCommand, "resume"> = {
    taskId: randomUUID(),
    resultId: randomUUID(),
    sourceUrl: material.url,
    outputLanguage: "en",
  },
) {
  const events: ForwardingJobEventContract[] = [];
  await runReadingJob(
    { ...command, config: modelConfig(), resume: { materials: [material] } },
    (event) => events.push(event),
    new AbortController().signal,
    {
      collect: async () => {
        throw new Error("Unexpected source recollection");
      },
      ...deps,
    },
  );
  const result = events.findLast((event) => event.type === "result");
  assert.ok(result?.type === "result");
  assert.equal(result.taskId, command.taskId);
  assert.equal(result.resultId, command.resultId);
  return result;
}

export async function failProcessing(
  saved: ReadingMaterial,
  stage: "translation" | "summary",
  translation: string,
) {
  const result = await resumeReading(saved, {
    translate: async () => {
      if (stage === "translation") throw new ExecutionFailure("model_network");
      return { text: translation, truncated: false };
    },
    summarize: async () => {
      throw new ExecutionFailure("model_network");
    },
  });
  assert.equal(result.failure?.stage, stage);
  const diagnostic = result.failure.readingDiagnostic;
  assert.equal(diagnostic?.stage, stage);
  assert.equal(diagnostic.code, "network_failed");
  assert.ok(diagnostic.actions.includes("resume_processing"));
  return result.draft.materials[0];
}
