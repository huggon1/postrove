import { z } from "zod";
import type { ModelReply } from "./model-contracts";

export interface Versioned<T> {
  version?: string;
  content?: T;
}

export function knownVersions(input: unknown) {
  return new Set(z.array(z.string().max(256)).parse(input));
}

export function projectContent<T>(
  known: Set<string>,
  version: string | undefined,
  content: T,
): Versioned<T> {
  return {
    version,
    content: version && known.has(version) ? undefined : content,
  };
}

// Each refresh lists every visible row. Only terminal bodies can be reused.
// A request resolves against the exact cache it offered, even if a newer
// response has already removed a hidden row or replaced an attempt.
export function visibleList<Row extends Versioned<object>, Value>(
  read: (versions: string[]) => Promise<ModelReply<Row[]>>,
  merge: (row: Row, content: NonNullable<Row["content"]>) => Value,
  missing: () => string,
) {
  let cache = new Map<string, NonNullable<Row["content"]>>();
  let generation = 0;
  return async (): Promise<ModelReply<Value[]>> => {
    const current = ++generation;
    const offered = cache;
    const reply = await read([...offered.keys()]);
    if (!reply.ok) return reply;
    const next = new Map<string, NonNullable<Row["content"]>>();
    const value: Value[] = [];
    for (const row of reply.value) {
      const content: Row["content"] =
        row.content ?? (row.version ? offered.get(row.version) : undefined);
      if (!content) return { ok: false, message: missing() };
      if (row.version) next.set(row.version, content);
      value.push(merge(row, content));
    }
    if (generation === current) cache = next;
    return { ok: true, value };
  };
}
