import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { once } from "node:events";
import { parseArgs } from "node:util";
import { prepareProfile } from "../../src/main/runtime/profile";

async function review() {
  const { values: options } = parseArgs({
    options: {
      help: { type: "boolean" },
      demo: { type: "boolean" },
      language: { type: "string" },
      profile: { type: "string" },
      from: { type: "string" },
      "include-auth": { type: "boolean" },
    },
  });
  if (options.help) {
    console.log(
      "npm run demo -- [--language en|zh-CN]\nnpm run review -- --profile PATH [--from SOURCE] [--include-auth]",
    );
    return;
  }
  if (options.demo) {
    if (options.profile || options.from || options["include-auth"])
      throw new Error("Demo uses a temporary profile with fictional records.");
    if (options.language && !["zh-CN", "en"].includes(options.language))
      throw new Error("Choose en or zh-CN.");
  } else if (!options.profile?.trim() || options.language)
    throw new Error("Choose a --profile path for review or use npm run demo.");
  const profile = options.demo
    ? await mkdtemp(join(tmpdir(), "postrove-demo-"))
    : resolve(options.profile!);
  try {
    if (options.demo) {
      const { seedDemo } = await import("../../tests/support/demo");
      const locale =
        options.language ?? Intl.DateTimeFormat().resolvedOptions().locale;
      await seedDemo(profile, locale.startsWith("zh") ? "zh-CN" : "en", true);
      console.log(
        "Fictional demo. Quit Postrove to remove the temporary profile.",
      );
    } else {
      await prepareProfile(
        profile,
        options.from && resolve(options.from),
        options["include-auth"],
      );
    }
    execFileSync(process.execPath, ["scripts/app-build/app.mjs"], {
      stdio: "inherit",
    });
    const child = spawn(createRequire(import.meta.url)("electron"), ["."], {
      stdio: "inherit",
      env: {
        ...process.env,
        POSTROVE_TEST_DATA: profile,
        POSTROVE_RUN_MODE: "review",
        ...(options.demo && {
          POSTROVE_EVAL_DENY_KEYCHAIN: "1",
          POSTROVE_DEMO: "1",
        }),
      },
    });
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => child.kill(signal));
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 1;
  } finally {
    if (options.demo)
      await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
review().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Review preparation failed",
  );
  process.exitCode = 1;
});
