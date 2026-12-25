import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function checkTier({ eventName, baseRef, scope = "auto" }) {
  if (eventName === "pull_request") {
    if (baseRef === "dev") return "static";
    if (baseRef === "main") return "full";
  }
  if (eventName === "workflow_dispatch") {
    if (scope === "quick") return "quick";
    if (scope === "auto" || scope === "full") return "full";
  }
  throw new Error("Unsupported check event or scope");
}

const isCommit = (value) =>
  typeof value === "string" &&
  /^[a-f\d]{40}$/i.test(value) &&
  !/^0+$/.test(value);

export function verifyResults(tier, jobs) {
  if (!["static", "quick", "full"].includes(tier))
    throw new Error("Check scope must complete before the CI gate can pass");
  const expected = {
    static: "success",
    application: tier === "static" ? "skipped" : "success",
    windows: tier === "full" ? "success" : "skipped",
    windows_package: tier === "full" ? "success" : "skipped",
  };
  const failures = Object.entries(expected)
    .filter(([job, result]) => jobs?.[job]?.result !== result)
    .map(
      ([job, result]) =>
        `${job}: expected ${result}, received ${jobs?.[job]?.result ?? "missing"}`,
    );
  if (failures.length) throw new Error(failures.join("\n"));
}

// A verifier can be retried without signing again. Check the package job
// itself so an unrelated Windows or upgrade failure does not invalidate it.
function verifyUpgradeSource(run, jobs) {
  const { GITHUB_REPOSITORY, PACKAGE_RUN_ID, GITHUB_SHA } = process.env;
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const release = ".github/workflows/release.yml";
  const source = run.head_sha;
  if (
    !isCommit(source) ||
    !isCommit(GITHUB_SHA) ||
    !GITHUB_REPOSITORY ||
    run.head_repository?.full_name !== GITHUB_REPOSITORY ||
    String(run.id) !== PACKAGE_RUN_ID ||
    run.path !== release ||
    run.status !== "completed" ||
    !(
      (run.event === "push" && run.head_branch === `v${version}`) ||
      (run.event === "workflow_dispatch" && run.head_branch === "main")
    )
  )
    throw new Error("Expected a completed Release run from this repository");
  if (
    !jobs.some(
      (job) =>
        job.run_id === run.id &&
        job.head_sha === source &&
        job.name === "macOS arm64 package" &&
        job.conclusion === "success",
    )
  )
    throw new Error("A successful signed package job is required");

  const git = (...args) => execFileSync("git", args, { stdio: "pipe" });
  // The release checkout already contains all of main. Never fetch an
  // arbitrary off-branch commit supplied by a previous workflow.
  try {
    git("merge-base", "--is-ancestor", source, "refs/remotes/origin/main");
  } catch {
    throw new Error("The package revision must be in main history");
  }
  if (
    git(
      "diff",
      "--name-only",
      source,
      GITHUB_SHA,
      "--",
      "src",
      "assets",
      "packaging",
      "electron-builder.yml",
      "scripts/app-build",
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      ".npmrc",
      ".gitattributes",
      "scripts/development/verify-upgrade.mjs",
      release,
    ).length
  )
    throw new Error(
      "Production inputs changed. Prepare fresh signed packages.",
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "scope") {
    const tier = checkTier({
      eventName: process.env.GITHUB_EVENT_NAME,
      baseRef: process.env.GITHUB_BASE_REF,
      scope: process.env.CI_SCOPE || "auto",
    });
    appendFileSync(process.env.GITHUB_OUTPUT, `tier=${tier}\n`);
    const summary = `Check scope: ${tier}`;
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  } else if (process.argv[2] === "gate") {
    verifyResults(process.env.CI_TIER, JSON.parse(process.env.CI_RESULTS));
    console.log(`CI gate passed: ${process.env.CI_TIER}`);
  } else if (process.argv[2] === "verify-upgrade-source") {
    verifyUpgradeSource(
      JSON.parse(readFileSync(process.argv[3], "utf8")),
      JSON.parse(readFileSync(0, "utf8")).jobs,
    );
  } else {
    throw new Error("Choose scope, gate or verify-upgrade-source");
  }
}
