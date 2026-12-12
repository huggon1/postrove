import type { TestContext } from "node:test";
import { join } from "node:path";
import { ForwardingStore } from "../../src/main/services/forwarding/store";
import {
  ForwardingPipelineService,
  type ForwardingServiceDependencies,
} from "../../src/main/services/forwarding/service";
import { modelConfig, scratch } from "./fixtures";

export async function forwardingFixture(
  t: TestContext,
  overrides: Partial<Omit<ForwardingServiceDependencies, "store">>,
  drain?: () => Promise<unknown>,
) {
  let service: ForwardingPipelineService | undefined;
  const root = await scratch(t, async () => {
    await service?.shutdown();
    await drain?.();
  });
  const file = join(root, "forwarding.json");
  const store = new ForwardingStore(file);
  await store.open();
  service = new ForwardingPipelineService({
    store,
    acquire: async () => ({ config: modelConfig(), release: async () => {} }),
    spawn: () => {
      throw new Error("Unexpected worker");
    },
    changed: () => {},
    protectSensitive: async (value) => value,
    revealSensitive: async (value) => value,
    ...overrides,
  });
  return { service, store, root, file };
}

export async function settled(
  service: ForwardingPipelineService,
  id: string,
  attempts = 500,
) {
  for (let i = 0; i < attempts; i++) {
    const detail = service.read(id);
    if (["failed", "completed"].includes(detail.task.state)) return detail;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error("Fixture task did not finish");
}
