import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { serialize } from "node:v8";
import { topicListing } from "../../src/main/services/focus-search/listing";
import { FocusSearchStore } from "../../src/main/storage/focus-search-store";
import {
  knownVersions,
  projectContent,
} from "../../src/main/services/list-body";
import { readBatches, visibleList } from "../../src/shared/visible-list";
import { ForwardingStore } from "../../src/main/services/forwarding/store";
import { RecordDeletions } from "../../src/main/services/record-deletions";
import { savedReading } from "../fixtures/saved-reading";
import { demoTopic } from "../support/demo";

test("topics reuse settled attempts and always refresh visible submissions and unfinished replies", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "postrove-topics-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "search.json");
  const store = new FocusSearchStore(file);
  const reading = new ForwardingStore(join(root, "reading.json"));
  const material = savedReading().tasks[0];
  await reading.update(({ tasks }) => tasks.push(material));
  const report = demoTopic("en");
  const pending = demoTopic("zh-CN");
  pending.status = "running";
  pending.sections[0].state = "running";
  delete pending.finishedAt;
  report.sections[0].rawReply = "Prior reply ".repeat(4096);
  report.submissions.push({
    postKey: report.sections[0].candidates[0].postKey,
    taskId: material.taskId,
    resultId: material.resultId,
    submitted: false,
  });
  await store.update((s) => s.reports.push(report, pending));
  const deletions = new RecordDeletions(
    join(root, "deletions.json"),
    () => {},
    () => ({
      tasks: new Map([
        [report.taskId, "completed"],
        [material.taskId, "completed"],
      ]),
      search: new Map([[report.reportId, report.taskId]]),
      parsed: new Map([[material.materialId, material.taskId]]),
    }),
    async () => {
      assert.fail("completed tasks do not need stopping");
    },
  );
  const listing = (source: FocusSearchStore) =>
    topicListing(source, reading, deletions);
  const api = listing(store);
  assert.throws(() => api.topicReports(["x".repeat(257)]));
  assert.deepEqual(api.reports(), [report, pending]);
  const cold = api.topicReports([]);
  const known = [cold[0].version!];
  assert.ok(known[0]);
  assert.equal(cold[1].version, undefined);
  const warm = api.topicReports(known);
  assert.equal(warm[0].content, undefined);
  assert.ok(
    serialize(warm[0]).byteLength < serialize(cold[0]).byteLength / 100,
  );
  assert.deepEqual(warm[1], cold[1]);

  const refresh = visibleList(
    async (versions) => ({
      ok: true as const,
      value: api.topicReports(versions),
    }),
    ({ submissions }, body) => ({ ...body, submissions }),
    () => "cache miss",
  );
  const check = async () =>
    assert.deepEqual(await refresh(), { ok: true, value: api.reports() });
  await check();
  await store.update(({ reports }) => {
    reports[0].submissions[0].submitted = true;
    reports[1].sections[0].rawReply = "More text while running";
  });
  await check();
  const parsed = await deletions.delete([
    { kind: "parsed", id: material.materialId },
  ]);
  assert.deepEqual(api.reports()[0].submissions, []);
  await check();
  await deletions.undo(parsed!.operationId);
  await check();
  const topic = await deletions.delete([
    { kind: "search", id: report.reportId },
  ]);
  assert.equal(api.reports().length, 1);
  await check();
  await deletions.undo(topic!.operationId);
  await check();

  const restarted = new FocusSearchStore(file);
  await restarted.open();
  assert.ok(listing(restarted).topicReports(known)[0].content);
  await store.update(({ reports }) => {
    const section = reports[0].sections[0];
    section.runId = randomUUID();
    section.rawReply = "Replacement attempt with identical timestamps";
  });
  await check();
  assert.notEqual(api.topicReports(known)[0].version, known[0]);
});

test("a slow list reads its own offered bodies and cannot resurrect a later deletion", async () => {
  const delayed = Promise.withResolvers<void>();
  const offers: string[][] = [];
  const refresh = visibleList(
    async (versions) => {
      const n = offers.push(versions);
      if (n === 2) await delayed.promise;
      const content = n === 1 ? { body: "first" } : undefined;
      return {
        ok: true as const,
        value: n === 3 ? [] : [{ version: "one", content }],
      };
    },
    (_, content) => content.body,
    () => "cache miss",
  );
  const first = await refresh();
  const slow = refresh();
  assert.deepEqual(await refresh(), { ok: true, value: [] });
  delayed.resolve();
  assert.deepEqual(await slow, first);
  assert.deepEqual(await refresh(), { ok: false, message: "cache miss" });
  assert.deepEqual(offers, [[], ["one"], ["one"], []]);
});

test("cold pages refresh visibility and live rows without chasing newly arriving bodies", async () => {
  const large = "文".repeat(13 * 1024 * 1024);
  const calls: string[][] = [];
  const result = await readBatches(["existing"], async (request) => {
    const known = knownVersions(request);
    const n = calls.push(request.pending ?? []);
    const ids = ["existing", "first", "second", "third", "fourth"];
    if (n > 1) ids.splice(1, 1, "new-" + n);
    const rows = ids.map((id) => ({
      id,
      ...projectContent(known, id, { large, page: n }),
    }));
    rows.push({
      id: "live",
      ...projectContent(known, undefined, { large: "", page: n }),
    });
    return { ok: true as const, value: rows };
  });
  assert.ok(result.ok);
  assert.deepEqual(calls, [
    [],
    ["second", "third", "fourth"],
    ["third", "fourth"],
    ["fourth"],
  ]);
  assert.deepEqual(
    result.value.map((r) => [r.id, r.content?.page]),
    [
      ["existing", undefined],
      ["new-4", 4],
      ["second", 2],
      ["third", 3],
      ["fourth", 4],
      ["live", 4],
    ],
  );
  const small = await readBatches([], async (request) => {
    assert.equal(request.pending, undefined);
    return {
      ok: true as const,
      value: [projectContent(knownVersions(request), "one", { text: "ok" })],
    };
  });
  assert.ok(small.ok);
});

test("a newer in-flight refresh does not block using a completed snapshot", async () => {
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let calls = 0;
  const refresh = visibleList(
    async (versions) => {
      if (calls < gates.length) await gates[calls++].promise;
      else assert.deepEqual(versions, ["ready"]);
      return {
        ok: true as const,
        value: [
          {
            version: "ready",
            content: versions.length ? undefined : { text: "ok" },
          },
        ],
      };
    },
    (_, content) => content.text,
    () => "cache miss",
  );
  const a = refresh(),
    b = refresh();
  gates[0].resolve();
  await a;
  assert.deepEqual(await refresh(), { ok: true, value: ["ok"] });
  gates[1].resolve();
  await b;
});
