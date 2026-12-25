import { randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const busy = "Profile is being prepared; retry when preparation finishes";
const lostRace = (error: unknown) =>
  ["ENOENT", "ENOTEMPTY", "EEXIST"].includes(
    (error as NodeJS.ErrnoException).code ?? "",
  );

function assertStopped(pid: number) {
  if (!Number.isSafeInteger(pid) || pid < 1)
    throw new Error("Invalid profile preparation owner");
  try {
    process.kill(pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return;
    throw error;
  }
  throw new Error(busy);
}

// A contender may already have claimed an empty directory. Only remove the
// exact token we observed. Never recursively delete the published directory.
function release(path: string, token?: string) {
  if (token) rmSync(join(path, token), { force: true });
  try {
    rmdirSync(path);
  } catch (error) {
    if (!lostRace(error)) throw error;
  }
}

function recover(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return;
  if (info.isFile()) {
    // Earlier versions wrote JSON directly to an empty file. Give an active
    // writer time to finish before reclaiming a truncated legacy marker.
    try {
      assertStopped(JSON.parse(readFileSync(path, "utf8"))?.pid);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      if (Date.now() - info.mtimeMs < 30_000) throw new Error(busy);
    }
    unlinkSync(path);
    return;
  }
  if (!info.isDirectory()) throw new Error("Invalid profile preparation lock");
  const [owner, extra] = readdirSync(path);
  if (extra || (owner && !/^\d+\.[0-9a-f-]{36}$/.test(owner)))
    throw new Error("Invalid profile preparation owner");
  if (owner) assertStopped(Number(owner.split(".")[0]));
  release(path, owner);
}

// Publish a complete nonempty directory in one rename. An interrupted write
// never blocks startup, and a live owner can never be replaced by a rename.
export function claimProfile(directory: string): () => void {
  const path = join(directory, ".postrove-profile-lock");
  const token = process.pid + "." + randomUUID();
  const stage = path + "." + token;
  mkdirSync(stage, { mode: 0o700 });
  try {
    writeFileSync(join(stage, token), "", { mode: 0o600, flag: "wx" });
    for (let attempt = 0; ; attempt++) {
      try {
        recover(path);
        renameSync(stage, path);
        return () => release(path, token);
      } catch (error) {
        if (!lostRace(error) || attempt === 2) throw error;
      }
    }
  } catch (error) {
    rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
