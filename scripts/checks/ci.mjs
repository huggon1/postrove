import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function isDocumentationOrHomepage(file) {
  return (
    file.startsWith("docs/") ||
    /^(?:.*\/)?README(?:\.[\w-]+)?\.md$/.test(file) ||
    file === "AGENTS.md" ||
    /^tests\/[^/]+\.md$/.test(file) ||
    file.startsWith("website/") ||
    file.startsWith("scripts/homepage/") ||
    /^(?:assets\/screenshots|scripts\/film)\//.test(file) ||
    /^assets\/film\/(?:poster\.jpg|teaser(?:-zh-CN)?\.webp)$/.test(file)
  );
}

export function checkTier({
  eventName,
  baseRef,
  ref,
  changedFiles,
  labels = [],
  scope = "auto",
}) {
  let tier;
  if (eventName === "pull_request" && ["dev", "main"].includes(baseRef))
    tier = baseRef === "main" ? "full" : "quick";
  else if (
    eventName === "push" &&
    ["refs/heads/dev", "refs/heads/main"].includes(ref)
  )
    tier = "quick";
  else if (eventName === "workflow_dispatch") {
    if (!["auto", "quick", "full"].includes(scope))
      throw new Error(`Unsupported manual check scope: ${scope}`);
    if (scope !== "auto") return scope;
    tier = "full";
  } else {
    throw new Error(`Unsupported check event: ${eventName} ${baseRef || ref}`);
  }

  if (eventName === "pull_request") {
    if (labels.includes("ci:full")) return "full";
    if (labels.includes("ci:skip-app")) return "static";
  }
  return changedFiles?.every(isDocumentationOrHomepage) ? "static" : tier;
}

const isCommit = (value) =>
  typeof value === "string" &&
  /^[a-f\d]{40}$/i.test(value) &&
  !/^0+$/.test(value);

// Read the whole Git diff, including both sides of a rename. Missing history
// makes scope selection fall back to application checks in the CLI below.
export function readChangedFiles({ eventName, event, sha, ref }, cwd) {
  if (!isCommit(sha)) throw new Error("Missing checkout revision");
  let from;
  if (eventName === "pull_request") {
    from = event.pull_request?.base?.sha;
    if (!isCommit(from)) throw new Error("Missing PR base revision");
  } else if (eventName === "push") {
    from = event.before;
    if (!isCommit(from)) throw new Error("Missing push base revision");
  } else if (eventName === "workflow_dispatch") {
    from = ref === "refs/heads/main" ? `${sha}^` : "refs/remotes/origin/main";
  } else {
    throw new Error(`Unsupported diff event: ${eventName}`);
  }
  const revisions =
    eventName === "workflow_dispatch" && ref !== "refs/heads/main"
      ? [`${from}...${sha}`]
      : [from, sha];
  return execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", ...revisions, "--"],
    { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  )
    .split("\0")
    .filter(Boolean);
}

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
    const event = JSON.parse(
      readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"),
    );
    let changedFiles;
    try {
      changedFiles = readChangedFiles({
        eventName: process.env.GITHUB_EVENT_NAME,
        event,
        sha: process.env.GITHUB_SHA,
        ref: process.env.GITHUB_REF,
      });
    } catch {
      console.warn(
        "Changed files unavailable; automatic scope uses application checks.",
      );
    }
    const tier = checkTier({
      eventName: process.env.GITHUB_EVENT_NAME,
      baseRef: process.env.GITHUB_BASE_REF,
      ref: process.env.GITHUB_REF,
      changedFiles,
      labels: event.pull_request?.labels?.map(({ name }) => name),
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
