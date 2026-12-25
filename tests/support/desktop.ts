import {
  test as base,
  type ElectronApplication,
  type Locator,
  type Page,
} from "@playwright/test";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launchChineseApplication } from "./application";

export { expect } from "@playwright/test";

type Options = {
  mode?: "test" | "review";
  zone?: string;
  endpoint?: string;
  updates?: boolean;
  demo?: boolean;
  workers?: "default" | "reading-model";
};

type Desktop = { app: ElectronApplication; page: Page };

export const test = base.extend<{
  profile: string;
  serve: (server: Server) => Promise<string>;
  desktop: (options?: Options) => Promise<Desktop>;
}>({
  // Seed files may be written before launch. A restart reuses only this test's directory.
  profile: async ({}, use) => {
    const dir = await mkdtemp(join(tmpdir(), "postrove-e2e-"));
    try {
      await use(dir);
    } finally {
      // Windows can retain native file handles briefly after graceful shutdown.
      await rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 300,
      });
    }
  },
  serve: async ({}, use) => {
    const servers = new Set<Server>();
    try {
      await use(async (server) => {
        servers.add(server);
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const address = server.address();
        if (!address || typeof address === "string")
          throw Error("Expected a loopback TCP listener");
        return `http://127.0.0.1:${address.port}`;
      });
    } finally {
      for (const server of servers) {
        server.closeAllConnections();
        await new Promise<void>((done) => server.close(() => done()));
      }
    }
  },
  // Depend on both fixtures so desktop shutdown always precedes server and profile cleanup.
  desktop: async ({ profile, serve }, use, info) => {
    const active = new Set<ElectronApplication>();
    try {
      await use(
        async ({
          mode = "review",
          zone,
          endpoint,
          updates,
          workers,
          demo,
        } = {}) => {
          const entry = updates ? resolve("dist/main/update-test.cjs") : ".";
          const app = await launchChineseApplication({
            args: ["--use-mock-keychain", entry],
            env: {
              ...process.env,
              POSTROVE_TEST_DATA: profile,
              POSTROVE_RUN_MODE: mode,
              POSTROVE_EVAL_DENY_KEYCHAIN: "1",
              ...(demo && { POSTROVE_DEMO: "1" }),
              ...(zone && { TZ: zone }),
              ...(endpoint && { POSTROVE_TEST_ENDPOINT: endpoint }),
              ...(workers && {
                POSTROVE_TEST_WORKERS: resolve(
                  "build/test-workers",
                  workers === "reading-model" ? workers : "",
                ),
              }),
            },
          });
          active.add(app);
          app.once("close", () => active.delete(app));
          return { app, page: await app.firstWindow() };
        },
      );
    } finally {
      for (const app of active) {
        const page = app.windows()[0];
        if (page && info.status !== info.expectedStatus) {
          const body = await page
            .screenshot({ timeout: 2000 })
            .catch(() => undefined);
          if (body)
            await info.attach("desktop-failure", {
              body,
              contentType: "image/png",
            });
        }
        await app.close();
      }
    }
  },
});

export const button = (within: Page | Locator, name: string) =>
  within.getByRole("button", { name, exact: true });

export const field = (within: Page | Locator, name: string) =>
  within.getByLabel(name, { exact: true });

export function screenshot(target: Page | Locator, filename: string) {
  return target.screenshot({
    path: test.info().outputPath(filename),
    animations: "disabled",
  });
}

export async function switchLanguage(page: Page, language: "zh-CN" | "en") {
  await page.evaluate(
    (language) => window.postrove.saveLanguage(language),
    language,
  );
  await page.reload();
}

export function saveJson(profile: string, file: string, data: unknown) {
  return writeFile(join(profile, file), JSON.stringify(data));
}
