import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { forwardingStateSchema } from "../../src/main/services/forwarding/store";
import { exampleData } from "../../src/shared/example";
export { demoTopic } from "../../src/shared/example";

export async function seedDemo(
  profile: string,
  language: "zh-CN" | "en",
  interactive = false,
) {
  const images = new Map<string, string>();
  const { tasks, topic, copy, members } = exampleData(
    language,
    (url, art) => {
      const hash = createHash("sha256").update(url).digest("hex");
      images.set(hash, art);
      return `postrove-image://${hash}`;
    },
    interactive,
  );
  const search = { version: 1, reports: [topic], follows: [] };
  const forwarding = forwardingStateSchema.parse({ version: 1, tasks });
  const files = {
    "business-generation.json": {
      generation: "search-follow-v1",
      state: "committed",
    },
    "preferences.json": { language, readingLanguage: language },
    "advisors.json": { version: 1, enabled: members },
    "focus-search.json": search,
    "forwarding.json": forwarding,
  };
  for (const [name, value] of Object.entries(files))
    await writeFile(join(profile, name), JSON.stringify(value), {
      mode: 0o600,
    });
  const dir = join(profile, "material-images");
  await mkdir(dir, { recursive: true });
  for (const [id, art] of images) {
    await sharp(`assets/${art}-lab.svg`).png().toFile(join(dir, id));
    await writeFile(join(dir, id + ".type"), "image/png");
  }
  return copy;
}
