import { hash } from "node:crypto";
import { z } from "zod";
import type { Versioned } from "../../shared/visible-list";

export const bodyVersion = (...identity: unknown[]) =>
  hash("sha256", JSON.stringify(identity), "base64url");

const versions = z.array(z.string().max(256));
const request = z.object({ versions, pending: versions.optional() }).strict();
const budget = 24 * 1024 * 1024;

class Batch extends Set<string> {
  remaining = budget;
  pending?: Set<string>;
}

export function knownVersions(input: unknown) {
  if (Array.isArray(input)) return new Set(versions.parse(input));
  const { versions: cached, pending } = request.parse(input);
  const batch = new Batch(cached);
  if (pending) batch.pending = new Set(pending);
  return batch;
}

// Estimate plain data without serializing or copying the library. Count strings
// as UTF-16, including object keys, and reserve space for lightweight metadata.
function weight(value: unknown): number {
  if (typeof value === "string") return value.length * 2 + 8;
  if (!value || typeof value !== "object") return 16;
  let bytes = 32;
  for (const key in value)
    bytes += key.length * 2 + weight((value as Record<string, unknown>)[key]);
  return bytes;
}

export function projectContent<T>(
  known: Set<string>,
  version: string | undefined,
  content: T,
): Versioned<T> {
  if (!version) return { version, content };
  if (known.has(version)) return { version };
  if (
    known instanceof Batch &&
    (!known.pending || known.pending.has(version))
  ) {
    const first = known.remaining === budget;
    if (known.remaining > 0) known.remaining -= weight(content);
    // Always admit one body. New versions appearing during this read never
    // extend the original queue, even while other tasks keep completing.
    if (!first && known.remaining <= 0) return { version, deferred: true };
  }
  return { version, content };
}
