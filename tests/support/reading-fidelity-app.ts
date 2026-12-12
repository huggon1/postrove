import { app } from "electron";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { piTraceContext } from "../../src/worker/pi-trace-context";
import { runReadingJob } from "../../src/worker/jobs/forwarding/reading";
import type { ForwardingJobEventContract } from "../../src/worker/jobs/forwarding/contracts";

// Isolate the model SDK imports from Chrome's main-process test driver.
app.setPath("userData", process.env.POSTROVE_TEST_DATA!);
(globalThis as any).translateReadingFixture = async (endpoint: string) => {
  const taskId = randomUUID(),
    resultId = randomUUID();
  const body =
    '# Source\n\nUse `--style` exactly.\n\n```sh\nnode run.mjs --topic "RAG in 40 seconds"\n```\n\n[简体中文](https://reading.example.test/chinese)';
  const events: ForwardingJobEventContract[] = [];
  await piTraceContext.run(
    { traceRoot: join(app.getPath("userData"), "traces"), taskId },
    () =>
      runReadingJob(
        {
          taskId,
          resultId,
          sourceUrl: "https://reading.example.test/",
          outputLanguage: "zh-CN",
          config: {
            method: "generic_api",
            modelId: "fixture",
            api: "openai-completions",
            baseUrl: endpoint,
            credential: "fictional",
          },
        },
        (event) => events.push(event),
        new AbortController().signal,
        {
          collect: async () => [
            {
              id: "main",
              role: "main",
              url: "https://reading.example.test/",
              title: "Faithful fixture",
              state: "pending",
              summary: "",
              chunks: [],
              source: {
                sourceUrl: "https://reading.example.test/",
                platform: "web",
                sourceIdentity: "Fixture",
                fetchedAt: new Date().toISOString(),
                markdown: body,
                contentBlocks: [{ type: "text", text: body }],
                images: [],
                completeness: "complete",
                completenessNote: "Fixture complete text",
              },
            },
          ],
        },
      ),
  );
  return events;
};
