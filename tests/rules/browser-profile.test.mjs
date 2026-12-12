import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { platformProfile } from "../../src/main/runtime/platform-profile.ts";
import { PlatformBrowser } from "../../src/main/services/platform-browser.ts";
import { sessionDirectory } from "../../skills/postrove-browser/scripts/session.mjs";

test("the app and browser skill select the same isolated profile without touching the old login", async (t) => {
  const profile = await mkdtemp(join(tmpdir(), "postrove-profile-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const root = join(profile, "platform-browser");
  const shared = join(root, "shared");
  const initial = await platformProfile(profile, "darwin", {});
  assert.equal(await sessionDirectory(root, "darwin"), shared);
  assert.equal(initial.browser, root);
  await mkdir(shared, { recursive: true });
  await mkdir(initial.reader);
  await writeFile(join(initial.reader, "cookies.json"), "fictional-old-reader");
  const records = {
    "native-chrome-profile.json": '{"version":1}',
    "postrove-session-status.json": JSON.stringify({
      cookies: ["auth_token", "ct0"].map((name) => ({
        name,
        domain: ".x.com",
        expires: -1,
      })),
    }),
    "postrove-cdp-endpoint.json": "fictional-old-endpoint",
  };
  for (const [name, data] of Object.entries(records))
    await writeFile(join(shared, name), data);
  await assert.rejects(sessionDirectory(root, "darwin"));
  const local = await platformProfile(profile, "darwin", {});
  assert.notEqual(local.reader, initial.reader);
  assert.equal(
    await sessionDirectory(root, "darwin"),
    join(local.browser, "shared"),
  );
  const browser = new PlatformBrowser(local.browser, () => {}, undefined, {
    isolated: local.isolated,
  });
  assert.equal((await browser.status("x")).signedIn, false);
  assert.equal(await browser.searchSignInRequired("x"), true);
  const optIn = { POSTROVE_USE_NATIVE_CHROME: "1" };
  assert.deepEqual(await platformProfile(profile, "darwin", optIn), initial);
  assert.equal(await sessionDirectory(root, "darwin", {}), shared);
  await assert.rejects(
    sessionDirectory(root, "darwin", { POSTROVE_EVAL_DENY_KEYCHAIN: "1" }),
  );
  assert.deepEqual(
    await platformProfile(profile, "darwin", {
      ...optIn,
      POSTROVE_EVAL_DENY_KEYCHAIN: "1",
    }),
    local,
  );
  assert.deepEqual(await platformProfile(profile, "win32", {}), initial);
  assert.equal(await sessionDirectory(root, "win32"), shared);
  assert.equal(
    await readFile(join(initial.reader, "cookies.json"), "utf8"),
    "fictional-old-reader",
  );
  assert.deepEqual((await readdir(shared)).sort(), Object.keys(records).sort());
  for (const [name, data] of Object.entries(records))
    assert.equal(await readFile(join(shared, name), "utf8"), data);
  await rm(join(shared, "native-chrome-profile.json"));
  assert.deepEqual(await platformProfile(profile, "darwin", {}), local);
  await writeFile(join(local.browser, "session.json"), '{"isolated":"other"}');
  await assert.rejects(sessionDirectory(root, "darwin"));
});

test("unfinished native launches never become local profiles or skill targets", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "postrove-interrupted-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  for (const file of [
    "postrove-cdp-endpoint.json",
    "previous-browser-session.json",
  ]) {
    const profile = join(base, file);
    const root = join(profile, "platform-browser");
    const shared = join(root, "shared");
    await mkdir(shared, { recursive: true });
    await writeFile(join(shared, file), "fictional");
    await assert.rejects(sessionDirectory(root, "darwin"));
    const session = await platformProfile(profile, "darwin", {});
    assert.equal(session.browser, join(root, "local"));
    assert.equal(
      await sessionDirectory(root, "darwin"),
      join(root, "local", "shared"),
    );
    const previous = await platformProfile(profile, "darwin", {
      POSTROVE_USE_NATIVE_CHROME: "1",
    });
    assert.equal(previous.browser, root);
    assert.equal(await sessionDirectory(root, "darwin", {}), shared);
    assert.deepEqual(await readdir(shared), [file]);
    assert.equal(await readFile(join(shared, file), "utf8"), "fictional");
  }
});

test("local endpoints remain reusable while unmigrated native sites are isolated", async (t) => {
  const profile = await mkdtemp(join(tmpdir(), "postrove-local-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const root = join(profile, "platform-browser");
  const shared = join(root, "shared");
  await mkdir(shared, { recursive: true });
  await writeFile(join(shared, "local-chrome-profile.json"), '{"version":1}');
  await writeFile(join(shared, "postrove-cdp-endpoint.json"), "fictional");
  assert.equal((await platformProfile(profile, "darwin", {})).browser, root);
  assert.equal(await sessionDirectory(root, "darwin"), shared);
  await mkdir(join(root, "x"));
  await writeFile(join(root, "x", "previous-browser-session.json"), "[]");
  assert.equal(
    (await platformProfile(profile, "darwin", {})).browser,
    join(root, "local"),
  );
});
