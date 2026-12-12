import { test } from "node:test";
import assert from "node:assert/strict";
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
    const active = cookies.map(([name]) => ({ name, domain: new URL(home).hostname, expires: -1 }));
    assert.equal(signedIn(site, active), true);
    assert.equal(signedIn(site, active.slice(1)), false);
    assert.equal(signedIn(site, active.map(c => ({...c, domain: c.domain + ".invalid"}))), false);
    assert.equal(signedIn(site, active.map(c => ({...c, expires: 0}))), false);
  }
  assert.equal(signedIn("x", [{name: "auth_token", domain: ".x.com", expires: -1}]), false);
  assert.equal(signedIn("gemini", [{name: "SID", domain: ".google.com", expires: -1}]), true);
});
