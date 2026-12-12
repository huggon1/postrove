import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { BotAccountStore } from "../../src/main/integrations/bots/account-store";
import { BotConnection } from "../../src/main/integrations/bots/connection";
import { TelegramService } from "../../src/main/integrations/telegram/service";
import { TelegramStore } from "../../src/main/integrations/telegram/store";
import { scratch } from "./fixtures";

test(
  "Feishu startup returns before verification and contains failures, retries and late replies",
  { timeout: 5000 },
  async (t) => {
    const root = await scratch(t);
    const store = new BotAccountStore(join(root, "feishu.json"));
    const identity = {
      accountId: "fixture",
      botId: "fixture",
      name: "Fixture",
    };
    let credentials: string | null = "fictional";
    const attempts: AbortSignal[] = [];
    let reply = Promise.withResolvers<typeof identity>();
    const connected = Promise.withResolvers<() => void>();
    let sockets = 0;
    const bot = new BotConnection<string>({
      channel: "feishu",
      store,
      credentials: {
        get: () => credentials,
        save: async (value) => {
          credentials = value;
        },
      },
      adapter: () => ({
        verify(signal) {
          assert.ok(signal);
          attempts.push(signal);
          return reply.promise;
        },
        connect(_receive, state) {
          sockets++;
          state("connected");
          connected.resolve(() => state("failed"));
          return () => {
            sockets--;
          };
        },
        normalize: () => undefined,
        send: async () => {},
      }),
      submit: async () => {},
      protect: async (value) => value,
      reveal: async (value) => value,
      changed: () => {},
    });
    t.after(() => bot.shutdown());

    assert.equal(bot.start(), undefined);
    bot.start();
    await setImmediate();
    assert.equal(attempts.length, 1);
    assert.equal(bot.status().status, "connecting");
    reply.reject(new Error("offline"));
    await setImmediate();
    assert.equal(bot.status().status, "failed");
    assert.ok(bot.status().lastError);

    reply = Promise.withResolvers<typeof identity>();
    bot.start();
    reply.resolve(identity);
    const failSocket = await connected.promise;
    assert.equal(bot.status().status, "connected");
    assert.equal(bot.status().lastError, undefined);
    assert.equal(sockets, 1);
    failSocket();
    await setImmediate();
    assert.equal(bot.status().status, "failed");
    assert.ok(bot.status().lastError);
    await bot.clear();
    assert.equal(sockets, 0);

    for (const stop of ["clear", "shutdown"] as const) {
      credentials = "fictional";
      reply = Promise.withResolvers<typeof identity>();
      bot.start();
      await setImmediate();
      const stopping = bot[stop]();
      assert.equal(attempts.at(-1)?.aborted, true);
      // Even an adapter that resolves after cancellation must never open a socket.
      reply.resolve({ ...identity, name: "late" });
      await stopping;
      assert.equal(sockets, 0);
      assert.equal(store.snapshot().accounts.fixture.identity.name, "Fixture");
    }
    bot.start();
    await setImmediate();
    assert.equal(attempts.length, 4);
  },
);

test(
  "Telegram cancels delayed startup and pending polling without restarting after shutdown",
  { timeout: 5000 },
  async (t) => {
    const root = await scratch(t);
    const token = Promise.withResolvers<string>();
    const polling = Promise.withResolvers<AbortSignal>();
    let requests = 0;
    const telegram = new TelegramService(
      new TelegramStore(join(root, "telegram.json")),
      () => token.promise,
      { encrypt: async (value) => value, decrypt: async (value) => value },
      { submit: async () => {} },
      async (_url, init) => {
        requests++;
        const signal = init?.signal;
        assert.ok(signal);
        polling.resolve(signal);
        return new Promise<Response>((_, reject) => {
          signal.throwIfAborted();
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        });
      },
    );
    assert.equal(telegram.start(), undefined);
    const stopping = telegram.stop();
    token.resolve("fictional");
    await stopping;
    assert.equal(requests, 0);

    telegram.start();
    const signal = await polling.promise;
    await telegram.shutdown();
    assert.equal(signal.aborted, true);
    assert.equal((await telegram.status()).status, "disconnected");
    telegram.start();
    await setImmediate();
    assert.equal(requests, 1);
  },
);
