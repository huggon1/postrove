import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SourceContent } from "../../shared/source-contracts";

const run = promisify(execFile);
// The script is constant. Only the application's hash-named cache file is
// passed as an argument. Vision runs locally and never opens the original URL.
const recognize = `
ObjC.import("Vision");
function run(args) {
  var request = $.VNRecognizeTextRequest.alloc.init;
  request.recognitionLanguages = ["zh-Hans", "en-US"];
  request.usesLanguageCorrection = true;
  request.automaticallyDetectsLanguage = true;
  var file = $.NSURL.fileURLWithPath(args[0]);
  var handler = $.VNImageRequestHandler.alloc.initWithURLOptions(file, $.NSDictionary.dictionary);
  if (!handler.performRequestsError($.NSArray.arrayWithObject(request), Ref())) return "[]";
  var lines = [];
  for (var i=0; i<request.results.count && i<120; i++) {
    var candidate = request.results.objectAtIndex(i).topCandidates(1).firstObject;
    if (candidate.confidence >= 0.8) lines.push(ObjC.unwrap(candidate.string));
  }
  return JSON.stringify(lines);
}`;

export async function readNoteImages(
  root: string,
  images: SourceContent["images"],
  signal: AbortSignal,
) {
  if (process.platform !== "darwin") return;
  const deadline = Date.now() + 15_000;
  for (const image of images) {
    signal.throwIfAborted();
    const timeout = Math.min(4000, deadline - Date.now());
    if (timeout < 500) break;
    const id = image.cachedUrl?.match(
      /^postrove-image:\/\/([a-f0-9]{64})$/,
    )?.[1];
    if (!id) continue;
    try {
      const { stdout } = await run(
        "/usr/bin/osascript",
        ["-l", "JavaScript", "-e", recognize, join(root, id)],
        {
          timeout,
          signal,
          maxBuffer: 64 * 1024,
        },
      );
      const lines: string[] = JSON.parse(stdout);
      const text = lines
        .map((line) => line.trim())
        .filter((line) => line && !/^小红书(?:号|$)/.test(line))
        .join("\n")
        .slice(0, 4000);
      if (text.length >= 6 && text !== image.alt) image.recognizedText = text;
    } catch {
      signal.throwIfAborted();
      // Keep the original carousel if the OS cannot read this image.
    }
  }
}
