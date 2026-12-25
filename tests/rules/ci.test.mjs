import test from "node:test";
import assert from "node:assert/strict";
import { load } from "js-yaml";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkTier, verifyResults } from "../../scripts/checks/ci.mjs";

const workflow = (name) =>
  load(
    readFileSync(
      new URL("../../.github/workflows/" + name + ".yml", import.meta.url),
      "utf8",
    ),
  );
const script = fileURLToPath(
  new URL("../../scripts/checks/ci.mjs", import.meta.url),
);
test("dev checks once on Linux and main requires full coverage", () => {
  const { on, jobs } = workflow("checks");
  assert.deepEqual(on.pull_request.branches, ["dev", "main"]);
  assert.equal(on.push, undefined);
  assert.deepEqual(on.pull_request.types, [
    "opened",
    "synchronize",
    "reopened",
    "edited",
  ]);
  for (const name of ["pages", "speech-runtime"]) {
    const triggers = workflow(name).on;
    assert.deepEqual(triggers.pull_request.branches, ["main"]);
    if (triggers.push) assert.deepEqual(triggers.push.branches, ["main"]);
  }
  assert.deepEqual(jobs.gate.needs, [
    "static",
    "application",
    "windows",
    "windows_package",
  ]);
  assert.equal(
    jobs.static.name,
    "${{ github.base_ref == 'dev' && 'CI gate' || 'static' }}",
  );
  assert.equal(
    jobs.gate.name,
    "${{ github.base_ref == 'dev' && 'Regression summary' || 'CI gate' }}",
  );
  assert.equal(jobs.gate.if, "always() && github.base_ref != 'dev'");
  for (const [baseRef, expected] of [
    ["dev", "static"],
    ["main", "full"],
  ]) {
    assert.equal(checkTier({ eventName: "pull_request", baseRef }), expected);
    assert.equal(
      checkTier({ eventName: "pull_request", baseRef, scope: "quick" }),
      expected,
    );
  }
  assert.throws(() => checkTier({ eventName: "push" }));
  assert.throws(() =>
    checkTier({ eventName: "pull_request", baseRef: "unknown" }),
  );
});

test("manual checks default to full and support explicit smoke runs", () => {
  const manual = (scope) =>
    checkTier({ eventName: "workflow_dispatch", scope });
  assert.equal(manual(), "full");
  assert.equal(manual("quick"), "quick");
  assert.equal(manual("full"), "full");
  assert.throws(() => manual("unknown"));
});

function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), "postrove-ci-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
      cwd,
      encoding: "utf8",
    }).trim();
  const write = (file, text = file) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  };
  const commit = () => {
    git("add", "--all");
    git(
      "-c",
      "user.name=CI",
      "-c",
      "user.email=ci@example.invalid",
      "commit",
      "-qm",
      "fixture",
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "-qb", "main");
  write("src/main.ts");
  const base = commit();
  git("update-ref", "refs/remotes/origin/main", base);
  return { cwd, git, write, commit, base };
}

test("CI gate rejects failed, cancelled, missing and unexpectedly skipped required jobs", () => {
  for (const tier of ["static", "quick", "full"]) {
    const jobs = {
      static: { result: "success" },
      application: { result: tier === "static" ? "skipped" : "success" },
      windows: { result: tier === "full" ? "success" : "skipped" },
      windows_package: { result: tier === "full" ? "success" : "skipped" },
    };
    assert.doesNotThrow(() => verifyResults(tier, jobs));
    for (const name of Object.keys(jobs)) {
      for (const result of [
        "failure",
        "cancelled",
        "timed_out",
        "skipped",
        "success",
      ]) {
        if (result === jobs[name].result) continue;
        assert.throws(() =>
          verifyResults(tier, { ...jobs, [name]: { result } }),
        );
      }
      const missing = { ...jobs };
      delete missing[name];
      assert.throws(() => verifyResults(tier, missing));
    }
  }
  assert.throws(() => verifyResults("", {}));
  assert.throws(() => verifyResults("full", null));
});

test("CI rejects focused desktop tests in smoke, sharded macOS and Windows runs", () => {
  const { jobs } = workflow("checks");
  for (const [job, expected] of [
    [jobs.application, ["test:smoke", "test:e2e"]],
    [jobs.windows, ["test:e2e"]],
  ]) {
    const runs = job.steps
      .map(({ run }) => run)
      .filter((run) => /^npm run test:(smoke|e2e)\b/.test(run));
    assert.deepEqual(
      runs.map((command) => command.split(" ")[2]),
      expected,
    );
    for (const command of runs) assert.match(command, / -- .*--forbid-only\b/);
  }
});

test("manual reuse accepts a signed pair even when a later verifier failed", (t) => {
  const { cwd, git, write, commit } = repository(t);
  const jobs = workflow("release").jobs;
  const validation = jobs.validate.steps.find((step) =>
    step.run?.includes("verify-upgrade-source"),
  );
  assert.equal(
    validation?.if,
    "github.event_name == 'workflow_dispatch' && inputs.package_run_id != ''",
  );
  assert.match(validation.run, /\/jobs/);
  assert.equal(
    jobs.package.if,
    "github.event_name == 'push' || inputs.package_run_id == ''",
  );
  assert.equal(jobs.package.environment, "release-signing");
  write("package.json", JSON.stringify({ version: "1.2.3" }));
  const base = commit();
  write("docs/review.md");
  const target = commit();
  git("update-ref", "refs/remotes/origin/main", target);
  const repositoryName = "example/test";
  const run = {
    id: 123,
    head_sha: base,
    head_repository: { full_name: repositoryName },
    path: ".github/workflows/release.yml",
    status: "completed",
    event: "workflow_dispatch",
    head_branch: "main",
    conclusion: "failure",
  };
  const signed = {
    name: jobs.package.name,
    conclusion: "success",
    run_id: run.id,
    head_sha: base,
  };
  const verify = (changes = {}, packages = [signed], sha = target) => {
    const metadata = ".git/run.json";
    write(metadata, JSON.stringify({ ...run, ...changes }));
    execFileSync(
      process.execPath,
      [script, "verify-upgrade-source", metadata],
      {
        cwd,
        stdio: "pipe",
        input: JSON.stringify({ jobs: packages }),
        env: {
          ...process.env,
          GITHUB_REPOSITORY: repositoryName,
          PACKAGE_RUN_ID: String(run.id),
          GITHUB_SHA: sha,
        },
      },
    );
  };
  verify();
  verify({ event: "push", head_branch: "v1.2.3", conclusion: "success" });
  for (const change of [
    { id: 999 },
    { event: "pull_request" },
    { event: "push", head_branch: "v1.2.4" },
    { head_branch: "dev" },
    { status: "in_progress" },
    { path: ".github/workflows/checks.yml" },
    { head_repository: { full_name: "other/test" } },
  ])
    assert.throws(() => verify(change), /Release run/);
  for (const change of [
    { name: jobs.windows.name },
    { conclusion: "failure" },
    { run_id: 999 },
    { head_sha: target },
  ])
    assert.throws(
      () => verify({}, [{ ...signed, ...change }]),
      /signed package/,
    );

  git("checkout", "-qb", "unmerged");
  write("docs/other.md");
  const outside = commit();
  assert.throws(
    () => verify({ head_sha: outside }, [{ ...signed, head_sha: outside }]),
    /main history/,
  );
  for (const path of [
    "tsconfig.json",
    ".github/workflows/release.yml",
    "scripts/development/verify-upgrade.mjs",
    "package.json",
  ]) {
    git("checkout", "--detach", "-q", target);
    write(path, JSON.stringify({ version: "1.2.4" }));
    const changed = commit();
    git("update-ref", "refs/remotes/origin/main", changed);
    assert.throws(
      () => verify({}, [signed], changed),
      /Production inputs changed/,
      path,
    );
  }
});
