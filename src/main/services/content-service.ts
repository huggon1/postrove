import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import type { ContentRequest } from "../../shared/content-contracts";
import type { ModelExecutionConfig } from "../../shared/model-contracts";
import { forkWorker, workerReply } from "./model-worker-client";

const response = z.discriminatedUnion("type", [
  z.object({ type: z.literal("result"), value: z.string() }),
  z.object({ type: z.literal("failed"), message: z.string() }),
]);

type ContentLease = {
  config: ModelExecutionConfig;
  release(): Promise<void>;
};
export class ContentService {
  private active = 0;
  private waiting = new Set<() => void>();
  constructor(
    private acquire: () => Promise<ContentLease>,
    private traceRoot?: string,
  ) {}
  async execute(
    input: ContentRequest,
    signal: AbortSignal,
    bound?: ContentLease,
    taskId: string = randomUUID(),
  ): Promise<string> {
    while (this.active >= 2) {
      signal.throwIfAborted();
      const slot = Promise.withResolvers<void>();
      const wake = () => slot.resolve();
      this.waiting.add(wake);
      signal.addEventListener("abort", wake, { once: true });
      await slot.promise;
      this.waiting.delete(wake);
      signal.removeEventListener("abort", wake);
    }
    signal.throwIfAborted();
    this.active++;
    let lease: ContentLease | undefined;
    try {
      lease = bound ?? (await this.acquire());
      signal.throwIfAborted();
      const result = await workerReply(
        forkWorker(
          join(__dirname, "../worker/content-worker.mjs"),
          lease.config,
        ),
        {
          type: "content",
          config: lease.config,
          input,
          taskId,
          traceRoot: this.traceRoot,
        },
        signal,
        180_000,
        response,
        "content_processing_failed",
      );
      if (result.type === "failed") throw new Error(result.message);
      return result.value;
    } finally {
      try {
        if (!bound) await lease?.release();
      } finally {
        this.active--;
        // Recheck every waiter. A cancelled first waiter cannot take the only wakeup.
        for (const wake of this.waiting) wake();
      }
    }
  }
}
