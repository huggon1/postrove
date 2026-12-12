import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApplicationUpdates } from "../../src/main/services/application-updates";
import { ExecutionGate } from "../../src/main/services/execution-gate";
import { createUpdateDriver } from "../../src/main/services/update-driver";

test("Windows updates select the EXE, recheck staged bytes and force restart without macOS staging", async () => {
  const root = await mkdtemp(join(tmpdir(), "postrove-update-driver-"));
  const path = join(root, "update.exe"),
    original = Buffer.from("fictional installer bytes");
  const sha512 = createHash("sha512").update(original).digest("base64");
  const emitter = new EventEmitter();
  let installArgs: unknown[] = [];
  const transport = Object.assign(emitter, {
    async checkForUpdates() {
      return {
        isUpdateAvailable: true,
        updateInfo: {
          version: "1.0.1",
          releaseDate: "2026-01-01",
          files: [
            { url: "mac.zip", size: 999, sha512 },
            { url: "windows.exe", size: original.length, sha512 },
          ],
        },
      };
    },
    async downloadUpdate() {
      return [path];
    },
    quitAndInstall(...args: unknown[]) {
      installArgs = args;
    },
  }) as unknown as Parameters<typeof createUpdateDriver>[1];
  const native = Object.assign(new EventEmitter(), {
    checkForUpdates() {
      throw Error("Windows entered macOS staging");
    },
  });
  const driver = createUpdateDriver(
    "win32",
    transport,
    native as unknown as Parameters<typeof createUpdateDriver>[2],
  );
  try {
    assert.equal((await driver.check())?.size, original.length);
    await assert.rejects(driver.prepareInstall(), /missing/);
    await writeFile(path, original);
    await driver.download(new AbortController().signal, () => {});
    await driver.prepareInstall();
    assert.equal(emitter.listenerCount("download-progress"), 0);
    await writeFile(path, "altered bytes");
    await assert.rejects(driver.prepareInstall(), /checksum/);
    await writeFile(path, original);
    await driver.prepareInstall();
    const listeners = emitter.listeners("error");
    const install = transport.quitAndInstall;
    let reset = false;
    transport.quitAndInstall = () => {
      emitter.emit("error", Error("Private installer path"));
      reset = true; // BaseUpdater resets its attempt flag after emitting.
    };
    assert.throws(driver.quitAndInstall, /Windows installer rejected/);
    assert.equal(reset, true);
    assert.deepEqual(emitter.listeners("error"), listeners);
    transport.quitAndInstall = () => {
      throw Error("Direct rejection");
    };
    assert.throws(driver.quitAndInstall, /Direct rejection/);
    assert.deepEqual(emitter.listeners("error"), listeners);
    transport.quitAndInstall = install;
    emitter.emit("error", Error("Unrelated operation"));
    driver.quitAndInstall();
    assert.deepEqual(emitter.listeners("error"), listeners);
    assert.deepEqual(installArgs, [true, true]);
    assert.equal(transport.autoDownload, false);
    assert.equal(transport.autoInstallOnAppQuit, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("macOS stages through the native updater and propagates validation failure", async () => {
  let checks = 0;
  const native = Object.assign(new EventEmitter(), {
    checkForUpdates() {
      checks++;
      queueMicrotask(() => native.emit("error", Error("Invalid signature")));
    },
  });
  const transport = new EventEmitter() as unknown as Parameters<
    typeof createUpdateDriver
  >[1];
  const driver = createUpdateDriver(
    "darwin",
    transport,
    native as unknown as Parameters<typeof createUpdateDriver>[2],
  );
  await assert.rejects(
    driver.prepareInstall(),
    /Native update validation failed/,
  );
  assert.equal(checks, 1);
  native.checkForUpdates = () => {
    checks++;
    queueMicrotask(() => native.emit("update-downloaded"));
  };
  await driver.prepareInstall();
  await driver.prepareInstall();
  assert.equal(checks, 2);
  assert.equal(native.listenerCount("update-downloaded"), 0);
});

test("a rejected native install resumes queued work and allows an explicit retry", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-install-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const receipt = () =>
    JSON.parse(readFileSync(join(root, "application-update.json"), "utf8"));
  const gate = new ExecutionGate();
  const accepted = Promise.withResolvers<void>();
  const requests: unknown[] = [];
  let visible = "";
  let checks = 0;
  const updates = new ApplicationUpdates({
    version: "1.0.0",
    root,
    gate,
    changed() {
      visible = updates.view().state;
    },
    driver: {
      check: async () => ({ version: "1.0.1", notes: "" }),
      download: async () => {},
      async prepareInstall() {
        checks++;
      },
      quitAndInstall() {
        requests.push({
          checks,
          paused: gate.paused,
          jobs: gate.jobs,
          receipt: receipt(),
        });
        if (requests.length === 1) throw Error("Native installer rejected");
        accepted.resolve();
      },
    },
  });
  t.after(() => updates.close());
  await updates.check();
  await updates.download();
  const search = { kind: "search", id: "a", label: "Search" } as const;
  const finishSearch = gate.tryEnter(search)!;
  await updates.install(true);
  const queued = gate.enter(
    { kind: "parsing", id: "b", label: "Reading" },
    new AbortController().signal,
  );
  assert.equal(checks, 0);
  finishSearch();
  const finishReading = await queued;
  assert.ok(finishReading);
  const marker = { from: "1.0.0", to: "1.0.1" };
  const request = { checks: 1, paused: true, jobs: [], receipt: marker };
  assert.deepEqual(requests, [request]);
  assert.equal(visible, "failed");
  assert.equal(updates.view().failure, "install");
  assert.deepEqual(receipt(), {});
  finishReading();
  const fresh = gate.tryEnter(search);
  assert.ok(fresh);
  fresh();
  await updates.install(false);
  await accepted.promise;
  assert.deepEqual(requests, [request, { ...request, checks: 2 }]);
  assert.deepEqual(receipt(), marker);
  assert.equal(gate.tryEnter(search), undefined);
});
