import { hash, randomUUID } from "node:crypto";
import type {
  FocusSearchReport,
  TopicView,
} from "../../../shared/focus-search-contracts";
import { knownVersions, projectContent } from "../../../shared/visible-list";
import type { FocusSearchStore } from "../../storage/focus-search-store";
import type { ForwardingStore } from "../forwarding/store";
import type { RecordDeletions } from "../record-deletions";

const pending = (state?: string) => state === "pending" || state === "running";

// Attempts freeze when the topic, its questions and all source captures settle.
// Include the session to invalidate any older snapshot after startup recovery.
function revision(session: string, report: FocusSearchReport) {
  const { reportId, taskId, status, finishedAt, sections } = report;
  if (
    !status ||
    status === "queued" ||
    status === "running" ||
    sections.some(
      (s) => pending(s.state) || pending(s.citationExtraction?.state),
    ) ||
    Object.values(report.questionPreparations ?? {}).some(
      (p) => p?.state === "preparing",
    )
  )
    return;
  const stamp = [session, reportId, taskId, status, finishedAt];
  const runs = sections.map((s) => [s.sectionId, s.runId, s.state, s.finishedAt]);
  const key = JSON.stringify([stamp, runs]);
  return hash("sha256", key, "base64url");
}

export function topicListing(
  store: FocusSearchStore,
  reading: ForwardingStore,
  deletions: Pick<RecordDeletions, "hidden">,
) {
  const session = randomUUID();
  // Filter before cloning. Submission visibility changes independently of a reply.
  const visible = <T>(project: (report: FocusSearchReport) => T) => {
    const excluded = reading.snapshot(
      ({ tasks }) =>
        new Set(
          tasks
            .filter((t) => deletions.hidden("parsed", t.materialId))
            .map((t) => t.taskId),
        ),
    );
    return store.snapshot(({ reports }) =>
      reports
        .filter((r) => !deletions.hidden("search", r.reportId))
        .map((r) =>
          project({
            ...r,
            submissions: r.submissions.filter((s) => !excluded.has(s.taskId)),
          }),
        ),
    );
  };
  return {
    reports: () => visible((r) => r),
    topicReports: (input: unknown) => {
      const known = knownVersions(input);
      return visible((report): TopicView => {
        const { submissions, ...body } = report;
        return {
          reportId: report.reportId,
          submissions,
          ...projectContent(known, revision(session, report), body),
        };
      });
    },
  };
}
