import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Only Postrove's fixed locations are valid. Never fall back to a different active login. */
export async function sessionDirectory(root, platform = process.platform) {
  if (platform !== "darwin") return join(root, "shared");
  const local = join(root, "local");
  try {
    const { isolated } = JSON.parse(
      await readFile(join(local, "session.json"), "utf8"),
    );
    if (typeof isolated !== "boolean")
      throw new Error("Invalid Postrove session");
    if (isolated) return join(local, "shared");
  } catch (error) {
    if (error.code !== "ENOENT" || existsSync(local)) throw error;
  }
  return join(root, "shared");
}
