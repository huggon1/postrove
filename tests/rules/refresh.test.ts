import { test } from "node:test";
import assert from "node:assert/strict";
import { coalesce } from "../../src/renderer/refresh";

test("refresh publishes under sustained load and mutations wait for the next snapshot", async () => {
  const reads: (() => void)[] = [];
  const refresh = coalesce(() => new Promise((resolve) => reads.push(resolve)));
  const first = refresh();
  await Promise.resolve();
  const second = refresh();
  for (let n = 0; n < 200; n++) assert.equal(refresh(), second);
  assert.equal(reads.length, 1);
  reads[0]();
  await first;
  await Promise.resolve();
  assert.equal(reads.length, 2);
  const third = refresh();
  assert.notEqual(third, second);
  reads[1]();
  await second;
  await Promise.resolve();
  reads[2]();
  await third;
  assert.equal(reads.length, 3);
});

test("a failed snapshot does not block a queued refresh", async () => {
  let failed = false;
  const refresh = coalesce(async () => {
    if (!failed) {
      failed = true;
      throw new Error("offline");
    }
  });
  const first = refresh();
  const next = refresh();
  await assert.rejects(first, /offline/);
  await next;
  await refresh();
});
