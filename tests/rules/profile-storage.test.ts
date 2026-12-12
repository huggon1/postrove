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
import { randomUUID } from "node:crypto";
import { RecordDeletions } from "../../src/main/services/record-deletions";
import { join } from "node:path";
import { BotInbox, botView } from "../../src/main/integrations/bots/inbox";
import { BotAccountStore } from "../../src/main/integrations/bots/account-store";
import {
  telegramInboxRepository,
  telegramView,
} from "../../src/main/integrations/telegram/inbox-repository";
import { TelegramCredentialStore } from "../../src/main/integrations/telegram/credential-store";
import { legacySecretReader } from "../../src/main/storage/legacy-secret";
import {
  migrateQueuedIntegrationSecrets,
  readLocalIntegrationSecret,
} from "../../src/main/storage/local-integration-secret";
import { ModelStore } from "../../src/main/storage/model-store";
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

test("legacy credentials require an explicit import, ordinary restarts call no OS storage", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-local-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const model = join(root, "model.enc"),
    bot = join(root, "bot.enc"),
    queue = join(root, "telegram.json");
  const token = "12345:" + "z".repeat(25);
  const legacy = Buffer.from("fictional").toString("base64");
  await writeFile(model, "opaque");
  await writeFile(
    bot,
    JSON.stringify({ version: 1, encryptedBotToken: legacy }),
  );
  const store = new TelegramStore(queue);
  await store.update((s) =>
    s.queuedForwarding.push({
      taskId: crypto.randomUUID(),
      resultId: crypto.randomUUID(),
      sourceUrl: "https://example.org",
      telegramMessageKey: "first",
      xhsAccessTokenCiphertext: legacy,
      state: "queued",
      queuedAt: new Date().toISOString(),
    }),
  );
  const original = await readFile(queue);
  let calls = 0;
  const system = {
    isEncryptionAvailable() {
      calls++;
      return true;
    },
    getSelectedStorageBackend: () => "fixture",
    decryptString: () => token,
  };
  let lookups = 0;
  const resolveStorage = () => {
    lookups++;
    return system;
  };
  const normal = legacySecretReader(resolveStorage, {});
  assert.equal(
    legacySecretReader(resolveStorage, {
      POSTROVE_IMPORT_LEGACY_SECRETS: "1",
      POSTROVE_EVAL_DENY_KEYCHAIN: "1",
    }),
    undefined,
  );
  assert.equal(normal, undefined);
  assert.equal(await new ModelStore(model, normal).load(), null);
  assert.equal(
    await new TelegramCredentialStore(bot, normal).getBotToken(),
    undefined,
  );
  await migrateQueuedIntegrationSecrets(queue, "telegram", normal);
  assert.equal(calls, 0);
  assert.equal(await readFile(model, "utf8"), "opaque");
  assert.deepEqual(await readFile(queue), original);
  const explicit = legacySecretReader(resolveStorage, {
    POSTROVE_IMPORT_LEGACY_SECRETS: "1",
  });
  assert.equal(lookups, 0);
  assert.equal(
    await new TelegramCredentialStore(bot, explicit).getBotToken(),
    token,
  );
  await migrateQueuedIntegrationSecrets(queue, "telegram", explicit);
  const backup = (await readdir(root)).find((f) => f.endsWith(".legacy"))!;
  assert.deepEqual(await readFile(join(root, backup)), original);
  await store.open();
  assert.equal(
    readLocalIntegrationSecret(
      store.snapshot().queuedForwarding[0].xhsAccessTokenCiphertext!,
    ),
    token,
  );
  assert.equal(await new TelegramCredentialStore(bot).getBotToken(), token);
  assert.equal(calls, 2);
});

test("model cleanup retires only the exact encrypted file it imported", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-legacy-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const model = join(root, "model.enc");
  const connection = {
    method: "generic_api",
    api: "openai-completions",
    baseUrl: "http://127.0.0.1:1",
    modelId: "fixture",
    apiKey: "fictional",
  } as const;
  await writeFile(model, "opaque");
  const normal = new ModelStore(model);
  await normal.save(connection);
  const migrated = async () => true;
  await normal.retire(migrated);
  await normal.retire(migrated);
  assert.equal(await readFile(model, "utf8"), "opaque");
  const explicit = new ModelStore(model, () => JSON.stringify(connection));
  assert.deepEqual(await explicit.load(), connection);
  await writeFile(model, "replacement");
  await explicit.retire(migrated);
  assert.equal(await readFile(model, "utf8"), "replacement");
  assert.deepEqual(await explicit.load(), connection);
  await explicit.retire(migrated);
  assert.deepEqual(await readdir(root), ["model.migrated.json"]);
});

test("one inaccessible legacy link never stalls later receipts on either inbox format", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-inbox-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const telegram = new TelegramStore(join(root, "telegram.json"));
  const accounts = new BotAccountStore(join(root, "accounts.json"));
  const accountId = "fixture";
  await accounts.identity({ accountId, name: "fixture", botId: "fixture" });
  for (const channel of ["telegram", "feishu"] as const) {
    const repo =
      channel === "telegram"
        ? telegramInboxRepository(telegram)
        : accounts.inbox(accountId);
    const status = () =>
      channel === "telegram"
        ? telegram.snapshot((s) => telegramView(s).status)
        : accounts.snapshot((s) => botView(s.accounts[accountId].inbox).status);
    await repo.update((s) => s.authorizedChatIds.push("1"));
    const submitted: string[] = [],
      sent: string[] = [];
    const inbox = new BotInbox(repo, {
      origin: { channel, accountId },
      protect: async (v) => v,
      reveal: async (v) => readLocalIntegrationSecret(v),
      send: async (_chat, _text, key) => {
        sent.push(key);
      },
      submit: async ({ origin }) => {
        submitted.push(origin.messageKey);
      },
    });
    for (const [index, key] of ["old", "new"].entries())
      await inbox.receive({
        key,
        chatId: "1",
        messageId: index + 1,
        updateId: index,
        title: key,
        link: {
          ok: true,
          sourceUrl: "https://example.org",
          xhsAccessToken: key === "old" ? "opaque" : undefined,
        },
      });
    assert.equal(status().queued, 2);
    assert.equal(status().pendingAcknowledgements, 2);
    await inbox.drain();
    await inbox.drain();
    assert.deepEqual(submitted, ["new"]);
    assert.deepEqual(sent, ["new"]);
    assert.equal(status().queued, 1);
    assert.equal(status().pendingAcknowledgements, 1);
    assert.equal(JSON.stringify(status()).includes("opaque"), false);
  }
  await assert.rejects(
    telegramInboxRepository(telegram).update(
      (s) => s.authorizedChatIds.push("invalid"),
      99,
    ),
  );
  await telegram.open();
  assert.equal(telegram.snapshot().updateOffset, 2);
  assert.equal(
    telegram.snapshot().queuedForwarding[0].telegramMessageKey,
    "old",
  );
});

test("bulk cleanup uses one owner snapshot and failed stops preserve independent visibility", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-removal-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const taskId = randomUUID(),
    reportId = randomUUID();
  const tasks = new Map(
    Array.from(
      { length: 500 },
      () => [randomUUID() as string, "completed"] as const,
    ),
  );
  const all = new Map<string, string>(tasks);
  all.set(taskId, "running");
  let snapshots = 0,
    stops = 0;
  const journal = new RecordDeletions(
    join(root, "removed.json"),
    () => {},
    () => {
      snapshots++;
      return {
        tasks: all,
        search: new Map([[reportId, taskId]]),
        parsed: new Map(),
      };
    },
    async () => {
      if (++stops === 1) throw new Error("stop failed");
    },
  );
  await journal.open();
  const removed = await journal.delete("ended");
  assert.equal(removed?.records.length, 500);
  assert.equal(snapshots, 1);
  const record = { kind: "search" as const, id: reportId };
  await assert.rejects(journal.delete([record]), /stop failed/);
  assert.equal(journal.hidden("search", reportId), false);
  const [first, duplicate] = await Promise.all([
    journal.delete([record, record]),
    journal.delete([record]),
  ]);
  assert.equal(first?.records.length, 1);
  assert.equal(duplicate, undefined);
  assert.equal(stops, 2);
  await journal.undo(removed!.operationId);
  assert.equal(journal.hidden("task", removed!.records[0].id), false);
  assert.equal(journal.hidden("search", reportId), true);
  assert.equal(journal.hidden("task", taskId), false);
});
