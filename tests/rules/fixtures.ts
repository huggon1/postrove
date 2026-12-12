import type { TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Register cleanup before writing any fixture files so a failed setup cannot leak a profile.
export async function scratch(
  t: TestContext,
  close?: () => Promise<void> | undefined,
) {
  const path = await mkdtemp(join(tmpdir(), "postrove-rule-"));
  t.after(async () => {
    try {
      await close?.();
    } finally {
      await rm(path, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });
  return path;
}

// The main process erases credentials after dispatch. Give each lease its own object.
export function modelConfig() {
  return {
    method: "generic_api" as const,
    modelId: "fixture",
    api: "openai-completions" as const,
    baseUrl: "http://127.0.0.1:9/v1",
    credential: "fictional",
  };
}
