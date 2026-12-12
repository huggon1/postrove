import type { ModelReply } from "./model-contracts";

export interface Versioned<T> {
  version?: string;
  content?: T;
  deferred?: boolean;
}

// A preload request owns these bodies only until its last page. The final
// snapshot determines visibility, order, submissions and current live replies.
export async function readBatches<Row extends Versioned<object>>(
  versions: string[],
  load: (request: {
    versions: string[];
    pending?: string[];
  }) => Promise<ModelReply<Row[]>>,
): Promise<ModelReply<Row[]>> {
  const received = new Map<string, object>();
  let reply = await load({ versions });
  let remaining = Infinity;
  while (reply.ok && reply.value.some((row) => row.deferred)) {
    const pending: string[] = [];
    for (const row of reply.value) {
      if (!row.version) continue;
      if (row.deferred) pending.push(row.version);
      else if (row.content) received.set(row.version, row.content);
    }
    if (!pending.length || pending.length >= remaining)
      throw new Error("Invalid list continuation");
    remaining = pending.length;
    reply = await load({
      versions: versions.concat([...received.keys()]),
      pending,
    });
  }
  if (reply.ok && received.size)
    for (const row of reply.value)
      if (row.version && !row.content) row.content = received.get(row.version);
  return reply;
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
  let generation = 0,
    applied = 0;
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
    if (current > applied) {
      applied = current;
      cache = next;
    }
    return { ok: true, value };
  };
}
