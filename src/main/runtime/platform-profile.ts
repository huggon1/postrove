import { existsSync } from "node:fs";
import { join } from "node:path";
import { writePrivateJson } from "../storage/json-store";

export const nativeChromeAllowed = (env: NodeJS.ProcessEnv = process.env) =>
  env.POSTROVE_USE_NATIVE_CHROME === "1" &&
  env.POSTROVE_EVAL_DENY_KEYCHAIN !== "1";

/** Old native Chrome writes its endpoint and migration backup before its final marker. */
export function nativeChromeProfile(directory: string) {
  const has = (file: string) => existsSync(join(directory, file));
  return (
    has("native-chrome-profile.json") ||
    (!has("local-chrome-profile.json") &&
      (has("postrove-cdp-endpoint.json") ||
        has("previous-browser-session.json")))
  );
}

/** Select both stores before reading identity, migration metadata or a CDP endpoint. */
export async function platformProfile(
  profile: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
) {
  const root = join(profile, "platform-browser");
  const previous = {
    browser: root,
    reader: join(profile, "xiaohongshu"),
    isolated: false,
  };
  if (platform !== "darwin") return previous;
  const local = join(root, "local");
  const native = (site: string) => nativeChromeProfile(join(root, site));
  const oldSite = ["github", "x", "xiaohongshu"].some(
    (site) =>
      native(site) &&
      !existsSync(join(root, "shared", `migrated-${site}.json`)),
  );
  if (!existsSync(local) && !native("shared") && !oldSite) return previous;
  const isolated = !nativeChromeAllowed(env);
  // The standalone browser skill cannot inherit launch-time environment variables.
  // Never place an arbitrary filesystem path or account data in this selector.
  await writePrivateJson(join(local, "session.json"), { isolated });
  return isolated
    ? { browser: local, reader: join(local, "note-reader"), isolated }
    : previous;
}
