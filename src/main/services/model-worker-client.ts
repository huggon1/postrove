import * as electron from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import type { ModelExecutionConfig } from "../../shared/model-contracts";
import { ExecutionFailure, failureCodeSchema } from "../../shared/task-failure";
import { createWorkerEnvironment } from "./worker-environment";
import type { RuntimeLayout } from "./runtime-layout";

// Browser, reading, content and connection checks honor the same opt-in for
// ambient credentials. No child may block on unconsumed output pipes.
export function forkWorker(
  path: string,
  config?: ModelExecutionConfig,
  layout?: RuntimeLayout,
) {
  const ambient = config?.method === "pi" && config.useEnvironment;
  const env = createWorkerEnvironment(process.env, layout, undefined, ambient);
  const worker = electron.utilityProcess.fork(path, [], { stdio: "pipe", env });
  worker.stdout?.resume();
  worker.stderr?.resume();
  return worker;
}

// Only for workers with a single terminal reply. Let cancellation drain logs,
// but a late success must never replace a cancellation or timeout.
export async function workerReply<T>(
  worker: Pick<Electron.UtilityProcess, "once" | "postMessage" | "kill">,
  command: unknown,
  signal: AbortSignal,
  timeoutMs: number,
  schema: z.ZodType<T>,
  failed: string,
): Promise<T> {
  const reply = Promise.withResolvers<unknown>();
  let drain: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (drain) return;
    drain = setTimeout(() => reply.resolve(undefined), 35_000);
    try {
      worker.postMessage({ type: "cancel" });
    } catch {
      reply.resolve(undefined);
    }
  };
  const timeout = setTimeout(cancel, timeoutMs);
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", cancel, { once: true });
    worker.once("message", reply.resolve);
    worker.once("exit", () => reply.resolve(undefined));
    worker.postMessage(command);
    const value = await reply.promise;
    if (signal.aborted) throw new Error("cancelled");
    const parsed = schema.safeParse(value);
    if (drain || !parsed.success) throw new Error(failed);
    return parsed.data;
  } finally {
    clearTimeout(timeout);
    clearTimeout(drain);
    signal.removeEventListener("abort", cancel);
    worker.kill();
  }
}

const checked = z
  .object({
    type: z.literal("checked"),
    success: z.boolean(),
    failureCode: failureCodeSchema.optional(),
  })
  .strict();
export async function checkModel(
  config: ModelExecutionConfig,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const result = await workerReply(
    forkWorker(join(__dirname, "../worker/model-worker.mjs"), config),
    { type: "check", sessionId: randomUUID(), config },
    signal,
    45_000,
    checked,
    "模型工作进程未完成",
  );
  if (!result.success)
    throw new ExecutionFailure(result.failureCode ?? "model_rejected");
}
