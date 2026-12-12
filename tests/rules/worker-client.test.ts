import assert from "node:assert/strict";
import { EventEmitter, getEventListeners } from "node:events";
import test from "node:test";
import { z } from "zod";
import { ContentService } from "../../src/main/services/content-service";
import { workerReply } from "../../src/main/services/model-worker-client";

test("one-shot workers release once and never commit late successes", async () => {
  for (const mode of ["success", "abort", "timeout", "invalid", "exit"]) {
    const controller = new AbortController();
    let killed = 0;
    const sent: string[] = [];
    const worker = Object.assign(new EventEmitter(), {
      pid: 1,
      stdout: null,
      stderr: null,
      postMessage(type: unknown) {
        sent.push(type === "start" ? "start" : "cancel");
        if (type !== "start")
          queueMicrotask(() => worker.emit("message", "late"));
      },
      kill: () => ++killed === 1,
    });
    const answer = workerReply(
      worker,
      "start",
      controller.signal,
      10,
      z.string(),
      "failed",
    );
    if (mode === "abort") controller.abort();
    if (mode === "success") worker.emit("message", "ok");
    if (mode === "invalid") worker.emit("message", false);
    if (mode === "exit") worker.emit("exit", 1);
    if (mode === "success") assert.equal(await answer, "ok");
    else
      await assert.rejects(answer, mode === "abort" ? /cancelled/ : /failed/);
    assert.equal(getEventListeners(controller.signal, "abort").length, 0);
    assert.equal(killed, 1);
    assert.equal(sent.length, mode === "abort" || mode === "timeout" ? 2 : 1);
  }
});

test("cancelling the next content waiter cannot strand the following request", async () => {
  const slots = [
    Promise.withResolvers<never>(),
    Promise.withResolvers<never>(),
  ];
  let started = 0;
  const service = new ContentService(
    () => slots[started++]?.promise ?? Promise.reject(new Error("next")),
  );
  const controllers = Array.from({ length: 4 }, () => new AbortController());
  const all = Promise.allSettled(
    controllers.map(({ signal }) =>
      service.execute(
        { operation: "prepare_reading", text: "example" },
        signal,
      ),
    ),
  );
  assert.equal(started, 2);
  slots[0].reject(new Error("released"));
  queueMicrotask(() => controllers[2].abort());
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(started, 3);
  slots[1].reject(new Error("released"));
  assert.ok((await all).every((r) => r.status === "rejected"));
});
