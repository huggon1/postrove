import { join } from "node:path";
import { PlatformBrowser } from "../../src/main/services/platform-browser";
import { test as desktop } from "./desktop";

type BrowserOptions = ConstructorParameters<typeof PlatformBrowser>[3];

export const test = desktop.extend<{
  platform: (
    options?: BrowserOptions,
    subdirectory?: string,
  ) => PlatformBrowser;
}>({
  // A restart explicitly shuts down the old client before reopening its profile.
  // Independent clients use different directories, including during teardown.
  platform: async ({ profile, serve }, use) => {
    const clients = new Map<string, PlatformBrowser>();
    try {
      await use((options, subdirectory = "") => {
        const root = join(profile, subdirectory);
        const client = new PlatformBrowser(root, () => {}, undefined, options);
        clients.set(root, client);
        return client;
      });
    } finally {
      for (const client of clients.values()) await client.shutdown();
    }
  },
});
