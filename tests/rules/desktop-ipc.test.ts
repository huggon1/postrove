import { test } from "node:test";
import assert from "node:assert/strict";
import type { IpcMainInvokeEvent } from "electron";
import { requestHandler } from "../../src/main/ipc";

test("desktop actions require the original main frame and exact payload before dispatch", async () => {
  const url = "file:///fictional/index.html",
    mainFrame = { url };
  const event = (senderFrame: unknown = mainFrame) =>
    ({ sender: { mainFrame }, senderFrame }) as IpcMainInvokeEvent;
  const errors = {
    invalid: "wrong frame",
    arguments: "wrong arity",
    failed: "operation failed",
  };
  let calls = 0;
  const run = requestHandler(
    url,
    (provider, credentials) => {
      calls++;
      if (credentials === "invalid") throw new Error("do not expose");
      return provider;
    },
    errors,
  );
  for (const frame of [null, { url }])
    assert.deepEqual(await run(event(frame), "reader", {}), {
      ok: false,
      message: errors.invalid,
    });
  mainFrame.url = "file:///other/index.html";
  assert.deepEqual(await run(event(), "reader", {}), {
    ok: false,
    message: errors.invalid,
  });
  mainFrame.url = url;
  for (const args of [[], ["reader"], ["reader", {}, {}]])
    assert.deepEqual(await run(event(), ...args), {
      ok: false,
      message: errors.arguments,
    });
  assert.equal(calls, 0);
  assert.deepEqual(await run(event(), "reader", "invalid"), {
    ok: false,
    message: errors.failed,
  });
  assert.deepEqual(await run(event(), "reader", {}), {
    ok: true,
    value: "reader",
  });
});
