import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { join } from "node:path";
import { FocusSearchStore } from "../../src/main/storage/focus-search-store";
import { FocusSearchService } from "../../src/main/services/focus-search/service";
import { TaskStore } from "../../src/main/storage/task-store";
import { TaskService } from "../../src/main/services/tasks/task-service";
import { scratch } from "./fixtures";

type Input = ConstructorParameters<typeof FocusSearchService>;
type Execution = Awaited<ReturnType<Input[3]>>;
export type SearchRun = Omit<Execution, "release"> &
  Partial<Pick<Execution, "release">>;
export type SearchOptions = NonNullable<Input[5]> & {
  filename?: string;
  forwarding?: Pick<Input[2], "submit">;
};

export function searchWait(attempts: number, message: string) {
  return async (check: () => boolean) => {
    for (let i = 0; i < attempts; i++) {
      if (check()) return;
      await new Promise((done) => setTimeout(done, 5));
    }
    assert.ok(check(), message);
  };
}

// Only the platform boundary is controlled. The task queue, persisted records,
// language preparation, cancellation and restart recovery use production code.
export async function searchFixture(
  t: TestContext,
  run: SearchRun,
  options: SearchOptions = {},
) {
  let service: FocusSearchService | undefined;
  const dir = await scratch(t, () => service?.shutdown());
  const { filename = "focus-search.json", forwarding, ...settings } = options;
  const file = join(dir, filename);
  const store = new FocusSearchStore(file);
  const taskStore = new TaskStore(join(dir, "tasks.json"));
  await store.open();
  await taskStore.open();
  const tasks = new TaskService(taskStore);
  let acquired = 0,
    released = 0;
  service = new FocusSearchService(
    store,
    tasks,
    (forwarding ?? {}) as Input[2],
    async () => {
      acquired++;
      return {
        ...run,
        release: async () => {
          released++;
          return run.release?.();
        },
      };
    },
    () => {},
    { schedulerIntervalMs: 0, ...settings },
  );
  return {
    dir,
    file,
    store,
    taskStore,
    tasks,
    service,
    get acquired() {
      return acquired;
    },
    get released() {
      return released;
    },
  };
}
