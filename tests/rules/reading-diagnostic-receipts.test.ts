import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import { forwardingFixture, settled } from "./forwarding-fixtures";
import { partialArticle } from "./reading-fixtures";
import { ForwardingStore } from "../../src/main/services/forwarding/store";
import { type ForwardingWorkerHandle } from "../../src/main/services/forwarding/service";
import {
  ReadingFailure,
  readingDiagnostic,
} from "../../src/shared/reading-diagnostics";

test("typed source failures reach durable task receipts without a login inference", async (t) => {
  const diagnostic = readingDiagnostic("component_missing", "readiness");
  const { service, file } = await forwardingFixture(t, {
    collectMaterials: async () => {
      throw new ReadingFailure(diagnostic, "Component missing");
    },
    language: () => "en",
  });
  const id = await service.submit("https://example.org/fixture");
  const detail = await settled(service, id, 300);
  assert.deepEqual(detail.task.diagnostic, diagnostic);
  assert.deepEqual(service.list()[0].diagnostic, diagnostic);
  assert.doesNotMatch(detail.task.message!, /login|sign.in/i);
  await service.shutdown();
  const restored = new ForwardingStore(file);
  await restored.open();
  assert.deepEqual(restored.snapshot().tasks[0].diagnostic, diagnostic);
});

test("partial reading receipt preserves source, completed chunks, and unfinished processing action", async (t) => {
  const url = "https://example.org/partial";
  const material = partialArticle(url, "complete");
  const diagnostic = readingDiagnostic(
    "network_failed",
    "translation",
    { transportCode: "ECONNRESET" },
    true,
  );
  class Worker extends EventEmitter implements ForwardingWorkerHandle {
    kill() {}
    postMessage(raw: unknown) {
      const command = raw as {
        taskId: string;
        resultId: string;
        outputLanguage: string;
      };
      const updated = {
        ...structuredClone(material),
        diagnostic,
        issue: "Translation failed",
      };
      queueMicrotask(() => {
        this.emit("message", {
          type: "material",
          taskId: command.taskId,
          resultId: command.resultId,
          material: updated,
        });
        this.emit("message", {
          type: "result",
          taskId: command.taskId,
          resultId: command.resultId,
          draft: {
            materials: [updated],
            source: material.source,
            outputLanguage: command.outputLanguage,
          },
          failure: {
            materialId: "main",
            stage: "translation",
            message: "Translation failed",
            readingDiagnostic: diagnostic,
          },
        });
      });
    }
  }
  const { service } = await forwardingFixture(t, {
    collectMaterials: async () => [structuredClone(material)],
    spawn: () => new Worker(),
  });
  const id = await service.submit(url);
  const detail = await settled(service, id, 300);
  assert.equal(detail.task.failureStage, "translation");
  assert.deepEqual(detail.task.diagnostic, diagnostic);
  assert.deepEqual(detail.task.materials![0].source, material.source);
  assert.deepEqual(detail.task.materials![0].chunks, material.chunks);
  assert.ok(detail.task.diagnostic!.actions.includes("resume_processing"));
  assert.ok(detail.task.report);
});
