import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TelegramStore } from "../../src/main/integrations/telegram/store";

test("profile commits isolate caller state, skip failed writes and preserve their queue", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-commit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "telegram.json");
  const store = new TelegramStore(file);
  await store.open();
  await mkdir(file);
  await assert.rejects(
    store.update((s) => {
      s.updateOffset = 1;
    }),
  );
  assert.deepEqual(await readdir(root), ["telegram.json"]);
  assert.equal(store.snapshot().updateOffset, 0);
  await rm(file, { recursive: true });
  const chats = ["1"];
  const first = store.update((s) => {
    s.authorizedChatIds = chats;
    s.updateOffset++;
  });
  const invalid = store.update((s) => {
    s.updateOffset = -1;
  });
  const last = store.update((s) => {
    s.updateOffset++;
  });
  await Promise.all([first, assert.rejects(invalid), last]);
  chats.push("2");
  store.snapshot().authorizedChatIds.push("3");
  assert.deepEqual(store.snapshot().authorizedChatIds, ["1"]);
  assert.equal(store.snapshot().updateOffset, 2);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), store.snapshot());
  if (process.platform !== "win32")
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  await writeFile(file, "{invalid");
  await assert.rejects(store.open());
  assert.equal(await readFile(file, "utf8"), "{invalid");
});
