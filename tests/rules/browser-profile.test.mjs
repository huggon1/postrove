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
  assert.equal(await sessionDirectory(root, "darwin"), shared);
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
