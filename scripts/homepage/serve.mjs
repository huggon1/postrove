import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildHomepage } from "./build.mjs";
import { legacyLanguageURL } from "../../website/routes.js";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".mmd": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt; charset=utf-8",
  ".zip": "application/zip",
};

function isContained(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function respond(response, status, message) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(message);
}

function redirect(response, location, status = 301) {
  response.writeHead(status, { Location: location });
  response.end();
}

// Native players request a short header probe, then individual seek ranges.
function mediaRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

async function sendFile(request, response, file, size) {
  const mime = mimeTypes[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  let range;
  if (mime === "video/mp4") {
    response.setHeader("Accept-Ranges", "bytes");
    if (request.method === "GET" && request.headers.range) {
      range = mediaRange(request.headers.range, size);
      if (!range) {
        response.setHeader("Content-Range", `bytes */${size}`);
        return respond(response, 416, "Range not satisfiable");
      }
      response.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    }
  }
  response.writeHead(range ? 206 : 200, {
    "Content-Type": mime,
    "Content-Length": range ? range.end - range.start + 1 : size,
  });
  if (request.method === "HEAD") return response.end();
  await pipeline(createReadStream(file, range), response);
}

export async function previewServer(directory) {
  const root = await realpath(directory);
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      return respond(response, 405, "Method not allowed");
    }

    try {
      const pathname = decodeURIComponent(request.url.split("?")[0]);
      if (!pathname.startsWith("/") || pathname.includes("\0") || pathname.includes("\\"))
        return respond(response, 400, "Bad request");
      if (pathname.split("/").includes("..")) return respond(response, 403, "Forbidden");

      const url = new URL(request.url, "http://localhost");
      if (pathname === "/postrove") return redirect(response, `/postrove/${url.search}`);
      const relative = pathname.replace(/^\/(?:postrove\/)?/, "");
      if (["", "index.html", "zh-CN/", "zh-CN/index.html"].includes(relative)) {
        const legacy = legacyLanguageURL(url.href);
        if (legacy) {
          const destination = new URL(legacy);
          return redirect(response, destination.pathname + destination.search, 302);
        }
      }

      const requested = path.resolve(root, relative);
      if (!isContained(root, requested)) return respond(response, 403, "Forbidden");
      let file = await realpath(requested);
      if (!isContained(root, file)) return respond(response, 403, "Forbidden");
      let details = await stat(file);
      if (details.isDirectory()) {
        if (!pathname.endsWith("/")) return redirect(response, url.pathname + "/" + url.search);
        file = await realpath(path.join(file, "index.html"));
        if (!isContained(root, file)) return respond(response, 403, "Forbidden");
        details = await stat(file);
      }
      if (!details.isFile()) return respond(response, 404, "Not found");
      await sendFile(request, response, file, details.size);
    } catch (error) {
      if (response.headersSent) return response.destroy();
      if (error instanceof URIError) return respond(response, 400, "Bad request");
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return respond(response, 404, "Not found");
      respond(response, 500, "Internal server error");
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { port: { type: "string", default: "4317" }, dir: { type: "string" } },
  });
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port < 1 || port > 65535)
    throw new Error("--port must be between 1 and 65535");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const server = await previewServer(values.dir ? path.resolve(root, values.dir) : await buildHomepage());
  server.listen(port, "127.0.0.1", () => console.log(`Homepage preview: http://127.0.0.1:${port}`));
}
