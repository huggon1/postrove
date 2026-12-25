/** Failure-first integration coverage (before implementation):
 * Empty questions; malformed weekly schedule; multiple daily ticks admitting duplicates;
 * same follow queued/running; cross-follow overlap; stale snapshots after edit/delete;
 * missed schedules after restart; partial platform failure; Stop discarding successes;
 * duplicate candidate submission; failure to persist search history; cancelled queue entry.
 * Uses real file stores/task service and a controlled platform boundary, never live profiles.
 */
import test, { type TestContext } from "node:test";
import { searchFixture, searchWait, type SearchRun } from "./search-fixtures";
import assert from "node:assert/strict";
import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { FocusSearchStore } from "../../src/main/storage/focus-search-store";
import {
  startFocusSearchSchema,
  saveFollowSchema,
} from "../../src/shared/focus-search-contracts";
import type { AdvisorId } from "../../src/shared/advisor-contracts";

const conditions = {
  question: "公开的独立游戏开发记录",
  platforms: ["x"] as const,
  period: "all" as const,
};
const daily = { cadence: "daily" as const, time: "09:00" };
const until = searchWait(200, "operation completed within fixture deadline");

function fixture(
  t: TestContext,
  execute: SearchRun["execute"],
  now: () => Date = () => new Date("2026-10-12T08:00:00"),
  advisorIds?: () => AdvisorId[],
) {
  return searchFixture(
    t,
    {
      execute: async (...args) => {
        const result = await execute(...args);
        return {
          ...result,
          citationExtraction: result.citationExtraction ?? { state: "empty" },
        };
      },
    },
    {
      now,
      advisorIds,
      filename: "search.json",
      forwarding: {
        submit: async (_url, identity) => {
          assert.ok(identity);
          return identity.taskId;
        },
      },
    },
  );
}

test("validates questions and daily/weekly schedules before persistence", () => {
  assert.equal(
    startFocusSearchSchema.safeParse({ ...conditions, question: "  " }).success,
    false,
  );
  assert.equal(
    saveFollowSchema.safeParse({
      ...conditions,
      schedule: { cadence: "weekly", time: "09:00" },
    }).success,
    false,
  );
  assert.equal(
    saveFollowSchema.safeParse({
      ...conditions,
      schedule: { cadence: "daily", time: "29:60" },
    }).success,
    false,
  );
});

test("free question saves partial results, exact question and candidate identity across restart", async (t) => {
  const f = await fixture(t, async (s) => {
    if (s.platform === "xiaohongshu") throw new Error("login_required");
    return {
      rawReply: "公开来源回复",
      candidates: [
        {
          candidateId: "11111111-1111-4111-8111-111111111111",
          postKey: "x:123",
          url: "https://x.com/example/status/123",
          title: "示例开发记录",
          description: "公开示例",
        },
      ],
    };
  });
  const id = await f.service.start({
    ...conditions,
    platforms: ["x", "xiaohongshu"],
  });
  await until(() => f.service.readTask(id).status === "partial");
  const report = f.service.readTask(id);
  assert.equal(report.question, conditions.question);
  assert.equal(report.sections[0].rawReply, "公开来源回复");
  assert.equal("synthesis" in report, false);
  assert.equal(report.sections[1].state, "failed");
  const candidateId = report.sections[0].candidates[0].candidateId;
  const first = await f.service.add(report.reportId, [candidateId]);
  const again = await f.service.add(report.reportId, [candidateId]);
  assert.equal(first[0].taskId, again[0].taskId);
  const reopened = new FocusSearchStore(join(f.dir, "search.json"));
  await reopened.open();
  assert.equal(reopened.snapshot().reports[0].question, conditions.question);
  // Verifiable fixture assertion artifact remains opt-in through the standard test reporter.
  await writeFile(
    join(f.dir, "assertions.json"),
    JSON.stringify({
      taskId: id,
      status: report.status,
      candidateSubmission: first[0].taskId,
    }),
  );
});

test("scheduler skips outstanding same follow, queues other follows, freezes conditions and expires missed times", async (t) => {
  let now = new Date("2026-10-12T08:00:00");
  let running = 0,
    peak = 0;
  const seen: string[] = [];
  const { promise: gate, resolve: release } = Promise.withResolvers<void>();
  const f = await fixture(
    t,
    async (s) => {
      running++;
      peak = Math.max(peak, running);
      seen.push(s.prompt);
      await gate;
      running--;
      return { rawReply: "完成", candidates: [] };
    },
    () => now,
  );
  try {
    const a = await f.service.saveFollow({
      ...conditions,
      name: "A",
      schedule: daily,
    });
    const b = await f.service.saveFollow({
      ...conditions,
      name: "B",
      schedule: daily,
    });
    now = new Date("2026-10-12T09:00:00");
    await Promise.all([f.service.tickSchedules(), f.service.tickSchedules()]);
    assert.equal(f.service.reports().length, 2);
    await until(() => seen.length === 1);
    now = new Date("2026-10-13T09:00:00");
    await f.service.tickSchedules();
    assert.equal(
      f.service.reports().length,
      2,
      "queued follow also suppressed",
    );
    await f.service.updateFollow({
      ...conditions,
      question: "修改后问题",
      followId: b.followId,
      schedule: daily,
    });
    await f.service.deleteFollow(a.followId);
    release();
    await until(() => f.service.reports().every((r) => r.status === "partial"));
    assert.equal(peak, 1);
    assert.ok(seen[1].includes(conditions.question));
    assert.ok(!seen[1].includes("修改后问题"));
    now = new Date("2026-10-20T12:00:00");
    await f.service.recover();
    await f.service.tickSchedules();
    assert.equal(f.service.reports().length, 2, "offline occurrences expire");
    assert.ok(
      new Date(f.service.follows()[0].nextRunAt!).getTime() > now.getTime(),
    );
  } finally {
    release();
  }
});

test("Stop preserves completed sections and releases queue; queued Stop never invokes executor", async (t) => {
  let secondStarted = false;
  const f = await fixture(t, async (s, signal) => {
    if (s.platform === "x") return { rawReply: "已保存回复", candidates: [] };
    secondStarted = true;
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("Cancelled")), {
        once: true,
      }),
    );
  });
  const id = await f.service.start({
    ...conditions,
    platforms: ["x", "xiaohongshu"],
  });
  await until(() => secondStarted);
  const queued = await f.service.start(conditions);
  await f.service.cancel(queued);
  await f.service.cancel(id);
  await until(() => f.service.readTask(id).status === "stopped");
  assert.equal(f.service.readTask(id).sections[0].rawReply, "已保存回复");
  assert.equal(f.service.readTask(queued).status, "stopped");
  assert.equal(f.tasks.read(id)?.state, "cancelled");
});

// A restart after saving all platform evidence derives completion from sections;
// wall-clock rollback plus restart must preserve admission identity.
test("restart after saved platform evidence terminalizes the run from its sections", async (t) => {
  const f = await fixture(t, async () => ({
    rawReply: "已获取的原始回答",
    candidates: [],
  }));
  const id = await f.service.start(conditions);
  await until(() => f.service.readTask(id).status === "partial");
  await f.store.update((state) => {
    const report = state.reports.find((r) => r.taskId === id)!;
    report.status = "running";
    delete report.finishedAt;
  });
  await f.service.recover();
  const report = f.service.readTask(id);
  assert.equal(report.status, "partial");
  assert.equal("synthesis" in report, false);
  assert.equal(report.sections[0].rawReply, "已获取的原始回答");
  assert.ok(report.finishedAt);
});

test("clock rollback and restart preserve an already admitted daily occurrence", async (t) => {
  let now = new Date("2026-10-12T08:00:00");
  const f = await fixture(
    t,
    async () => ({ rawReply: "回复", candidates: [] }),
    () => now,
  );
  await f.service.saveFollow({ ...conditions, schedule: daily });
  now = new Date("2026-10-12T09:00:00");
  await f.service.tickSchedules();
  await until(() => f.service.reports()[0]?.status === "partial");
  now = new Date("2026-10-12T08:30:00");
  await f.service.recover();
  now = new Date("2026-10-12T09:00:00");
  await f.service.tickSchedules();
  assert.equal(
    f.service.reports().length,
    1,
    "same daily occurrence is admitted once across rollback and restart",
  );
  assert.equal(
    f.service.follows()[0].nextRunAt,
    new Date("2026-10-13T09:00:00").toISOString(),
  );
});

test("startup reconciles committed report outcomes after task-status persistence was interrupted", async (t) => {
  const f = await fixture(t, async () => ({
    rawReply: "已完成回答",
    candidates: [],
  }));
  const id = await f.service.start(conditions);
  await until(() => f.service.readTask(id).status === "partial");
  await f.taskStore.update((state) => {
    const task = state.tasks.find((t) => t.taskId === id)!;
    task.state = "running";
    task.phase = "提取 x 引用帖子";
    delete task.result;
    delete task.finishedAt;
  });
  await f.tasks.recover(); // Actual startup order: generic task recovery precedes search recovery.
  assert.equal(f.tasks.read(id)?.failure?.code, "interrupted");
  await f.service.recover();
  assert.equal(f.tasks.read(id)?.state, "completed");
  assert.deepEqual(f.tasks.read(id)?.result, {
    kind: "focus_search_report",
    id: f.service.readTask(id).reportId,
  });
  assert.equal(f.tasks.read(id)?.failure, undefined);
});

test("single and finite recurring schedules persist exhaustion and refuse an expired resume", async (t) => {
  let now = new Date("2026-10-20T00:00:00Z");
  const f = await fixture(
    t,
    async () => ({ rawReply: "完成", candidates: [] }),
    () => now,
  );
  const base = {
    version: 2,
    timeZone: "Asia/Shanghai",
    startDate: "2026-10-20",
    times: ["09:00"],
  };
  const once = await f.service.saveFollow({
    ...conditions,
    schedule: { ...base, cadence: "once" },
  });
  now = new Date("2026-10-20T01:00:00Z");
  await Promise.all([f.service.tickSchedules(), f.service.tickSchedules()]);
  assert.equal(f.service.reports().length, 1);
  assert.equal(f.service.reports()[0].scheduledFor, "2026-10-20T01:00:00.000Z");
  assert.equal(f.service.follows()[0].nextRunAt, null);
  await until(() => f.service.reports()[0].status === "partial");
  await f.service.recover();
  await f.service.tickSchedules();
  assert.equal(f.service.reports().length, 1);
  await assert.rejects(
    f.service.setFollowPaused(once.followId, false),
    /未来发送时间|No future sends/,
  );
  await assert.rejects(
    f.service.saveFollow({
      ...conditions,
      schedule: { ...base, cadence: "once" },
    }),
  );
  const bounded = await f.service.saveFollow({
    ...conditions,
    schedule: {
      ...base,
      cadence: "daily",
      interval: 1,
      endDate: "2026-10-21",
      times: ["18:00"],
    },
  });
  now = new Date("2026-10-21T10:00:00Z");
  await f.service.tickSchedules();
  assert.equal(
    f.service.follows().find((s) => s.followId === bounded.followId)!.nextRunAt,
    null,
  );
  const reopened = new FocusSearchStore(join(f.dir, "search.json"));
  await reopened.open();
  assert.equal(reopened.snapshot().follows[0].nextRunAt, null);
});

test("offline single occurrences expire and clock rollback preserves the evaluation watermark", async (t) => {
  let now = new Date("2026-10-20T00:00:00Z");
  const f = await fixture(
    t,
    async () => ({ rawReply: "完成", candidates: [] }),
    () => now,
  );
  await f.service.saveFollow({
    ...conditions,
    schedule: {
      version: 2,
      cadence: "once",
      timeZone: "Asia/Shanghai",
      startDate: "2026-10-20",
      times: ["09:00"],
    },
  });
  now = new Date("2026-10-22T00:00:00Z");
  await f.service.recover();
  assert.equal(f.service.follows()[0].nextRunAt, null);
  now = new Date("2026-10-20T00:30:00Z");
  await f.service.recover();
  now = new Date("2026-10-20T01:00:00Z");
  await f.service.tickSchedules();
  assert.equal(f.service.reports().length, 0);
  assert.equal(f.service.follows()[0].nextRunAt, null);
});

test("paused rules advance their anchor and expose exhaustion while the app remains open", async (t) => {
  let now = new Date("2026-10-20T00:00:00Z");
  const f = await fixture(
    t,
    async () => ({ rawReply: "完成", candidates: [] }),
    () => now,
  );
  const base = {
    version: 2,
    timeZone: "Asia/Shanghai",
    startDate: "2026-10-20",
    times: ["09:00"],
  };
  const once = await f.service.saveFollow({
    ...conditions,
    schedule: { ...base, cadence: "once" },
  });
  const repeated = await f.service.saveFollow({
    ...conditions,
    schedule: { ...base, cadence: "interval", interval: 2, unit: "hours" },
  });
  await f.service.setFollowPaused(once.followId, true);
  await f.service.setFollowPaused(repeated.followId, true);
  now = new Date("2026-10-20T02:30:00Z");
  await f.service.tickSchedules();
  assert.equal(f.service.reports().length, 0);
  assert.equal(
    f.service.follows().find((f) => f.followId === once.followId)!.nextRunAt,
    null,
  );
  assert.equal(
    f.service.follows().find((f) => f.followId === repeated.followId)!
      .nextRunAt,
    "2026-10-20T03:00:00.000Z",
  );
  await f.service.setFollowPaused(repeated.followId, false);
  assert.equal(
    f.service.follows().find((f) => f.followId === repeated.followId)!
      .nextRunAt,
    "2026-10-20T03:00:00.000Z",
  );
  now = new Date("2026-10-20T00:30:00Z");
  await f.service.recover();
  assert.equal(
    f.service.follows().find((f) => f.followId === once.followId)!.nextRunAt,
    null,
  );
});

test("due schedules recheck recipients and pause when every selected expert is removed", async (t) => {
  let now = new Date("2026-10-20T00:00:00Z");
  let enabled: AdvisorId[] = ["x-grok-zh"];
  const f = await fixture(
    t,
    async () => ({ rawReply: "完成", candidates: [] }),
    () => now,
    () => enabled,
  );
  const follow = await f.service.saveFollow({
    ...conditions,
    advisorIds: enabled,
    schedule: {
      version: 2,
      cadence: "daily",
      interval: 1,
      timeZone: "Asia/Shanghai",
      startDate: "2026-10-20",
      times: ["09:00"],
    },
  });
  enabled = [];
  now = new Date("2026-10-20T01:00:00Z");
  await f.service.tickSchedules();
  assert.equal(f.service.reports().length, 0);
  assert.equal(f.service.follows()[0].paused, true);
  await assert.rejects(
    f.service.setFollowPaused(follow.followId, false),
    /unavailable/,
  );
});

test("opening legacy schedules normalizes their rules and retains the original file until a commit", async (t) => {
  const f = await fixture(t, async () => ({
    rawReply: "完成",
    candidates: [],
  }));
  const follow = await f.service.saveFollow({
    ...conditions,
    schedule: daily,
  });
  const file = join(f.dir, "search.json");
  const state = JSON.parse(await readFile(file, "utf8"));
  state.follows[0].schedule = {
    cadence: "weekly",
    time: "08:30",
    weekday: 5,
  };
  const original = JSON.stringify(state);
  await writeFile(file, original);
  const reopened = new FocusSearchStore(file);
  await reopened.open();
  const migrated = reopened.snapshot().follows[0];
  assert.equal(migrated.followId, follow.followId);
  assert.equal(migrated.question, conditions.question);
  assert.deepEqual(migrated.schedule, {
    version: 2,
    cadence: "weekly",
    interval: 1,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    startDate: "2026-10-12",
    times: ["08:30"],
    weekdays: [5],
  });
  assert.equal(await readFile(file, "utf8"), original);
  await reopened.update(() => {});
  const persisted = JSON.parse(await readFile(file, "utf8"));
  assert.equal(persisted.follows[0].schedule.version, 2);
});
