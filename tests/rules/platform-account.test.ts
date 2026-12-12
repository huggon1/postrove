import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readingDiagnostic } from "../../src/shared/reading-diagnostics";
import { XhsAuth } from "../../src/main/services/xhs-auth";
import {
  accountSession,
  accountSites,
  loginSites,
  signedIn,
  savedAccountsSchema,
} from "../../src/main/services/platform-account";

test("account session fingerprints follow only the selected platform authentication cookie", () => {
  const cookies = [
    { name: "auth_token", value: "fictional-first", domain: ".x.com" },
    { name: "ct0", value: "fictional-csrf", domain: ".x.com" },
    { name: "web_session", value: "fictional-xhs", domain: ".xiaohongshu.com" },
  ];
  const original = accountSession("x", cookies);
  assert.match(original, /^[a-f0-9]{64}$/);
  assert.equal(
    original,
    accountSession(
      "x",
      cookies.map((c) =>
        c.name === "web_session" ? { ...c, value: "other-account" } : c,
      ),
    ),
  );
  assert.notEqual(
    original,
    accountSession(
      "x",
      cookies.map((c) =>
        c.name === "auth_token" ? { ...c, value: "other-account" } : c,
      ),
    ),
  );
  assert.equal(
    savedAccountsSchema.safeParse({
      x: {
        session: original,
        account: { name: "Example", handle: "@example" },
      },
    }).success,
    true,
  );
  assert.equal(
    savedAccountsSchema.safeParse({
      x: { session: original, account: { name: "", token: "fictional" } },
    }).success,
    false,
  );
});

test("session checks use the same platform domains and credentials as account fingerprints", () => {
  for (const site of loginSites) {
    const { home, cookies } = accountSites[site];
    const active = cookies.map(([name]) => ({
      name,
      domain: new URL(home).hostname,
      expires: -1,
    }));
    assert.equal(signedIn(site, active), true);
    assert.equal(signedIn(site, active.slice(1)), false);
    assert.equal(
      signedIn(
        site,
        active.map((c) => ({ ...c, domain: c.domain + ".invalid" })),
      ),
      false,
    );
    assert.equal(
      signedIn(
        site,
        active.map((c) => ({ ...c, expires: 0 })),
      ),
      false,
    );
  }
  assert.equal(
    signedIn("x", [{ name: "auth_token", domain: ".x.com", expires: -1 }]),
    false,
  );
  assert.equal(
    signedIn("gemini", [{ name: "SID", domain: ".google.com", expires: -1 }]),
    true,
  );
});

test("the optional note reader scopes cookies and cannot reuse a stale login after a failed sync", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-cookies-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const reader = new XhsAuth(root, root, () => {});
  const file = join(root, "cookies.json");
  const cookie = {
    name: "web_session",
    value: "fictional",
    domain: ".xiaohongshu.com",
    path: "/",
    expires: -1,
    secure: true,
    httpOnly: true,
    sameSite: "Lax" as const,
  };
  await reader.importBrowserCookies([
    cookie,
    { ...cookie, domain: "notxiaohongshu.com" },
    { ...cookie, domain: "xiaohongshu.com.invalid" },
  ]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), [cookie]);
  await reader.importBrowserCookies([]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), []);
  await rm(file);
  await mkdir(file);
  await assert.rejects(reader.importBrowserCookies([cookie]));
  await assert.rejects(reader.connect(), {
    diagnostic: readingDiagnostic("component_unavailable", "readiness"),
  });
  await rm(file, { recursive: true });
  await reader.importBrowserCookies([cookie]);
  await assert.rejects(reader.connect(), {
    diagnostic: readingDiagnostic("component_missing", "readiness"),
  });
});
