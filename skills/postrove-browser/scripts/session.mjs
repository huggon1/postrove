import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Only Postrove's fixed locations are valid. Never fall back to a different active login. */
export async function sessionDirectory(
  root,
  platform = process.platform,
  env = process.env,
) {
  const shared = join(root, "shared");
  if (platform !== "darwin") return shared;
  const local = join(root, "local");
  try {
    const { isolated } = JSON.parse(
      await readFile(join(local, "session.json"), "utf8"),
    );
    if (typeof isolated !== "boolean")
      throw new Error("Invalid Postrove session");
    if (isolated) return join(local, "shared");
    if (env.POSTROVE_EVAL_DENY_KEYCHAIN === "1")
      throw new Error("Native browser session disabled");
  } catch (error) {
    if (error.code !== "ENOENT" || existsSync(local)) throw error;
    // Before the first upgraded app launch, shared may still be native Chrome.
    if (
      existsSync(shared) &&
      (!existsSync(join(shared, "local-chrome-profile.json")) ||
        existsSync(join(shared, "native-chrome-profile.json")))
    )
      throw new Error("Open Postrove to select the browser session");
  }
  return shared;
}
