import assert from "node:assert/strict";
import test from "node:test";
import {
  readingSkillFor,
  materialReadingSkill,
} from "../../src/platforms/browser/reading-guides";
import { materialCollectionInstruction } from "../../src/platforms/browser/prompts";
import { sourceSchema } from "../../src/shared/source-contracts";
import { PlatformAccess } from "../../src/main/services/platform-access";
import type { BrowserAgent } from "../../src/main/services/browser-agent";
import { modelConfig } from "./fixtures";

test("select a reading skill for the resource, not just the hostname", () => {
  for (const [url, expected] of [
    ["https://journal.example.test/post#chapter", "web-reading"],
    ["https://github.com/sample/fixture?tab=readme-ov-file", "github-reading"],
    ["https://github.com/sample/fixture/issues/42", "web-reading"],
    ["https://github.com/sample/fixture/discussions/1", "web-reading"],
    ["https://github.com/sample/fixture?tab=license-1-ov-file", "web-reading"],
    ["https://x.com/fixture", "web-reading"],
    ["https://x.com/fixture/status/123456", "x-reading"],
    [
      "https://www.xiaohongshu.com/explore/fictionalnote",
      "xiaohongshu-reading",
    ],
    ["https://www.xiaohongshu.com/user/profile/fictional", "web-reading"],
    ["https://www.reddit.com/r/test/comments/abc123/_/xyz/", "reddit-reading"],
    ["https://www.youtube.com/@fixture", "web-reading"],
    ["https://youtu.be/abcdefghijk", "youtube-reading"],
    ["https://www.bilibili.com/video/BV1234567890?p=2", "bilibili-reading"],
  ]) {
    assert.equal(readingSkillFor(url), expected);
    assert.ok(
      materialCollectionInstruction(url).includes("initial match: " + expected),
    );
  }
});

test("observed destinations choose guidance independently for each captured material", async () => {
  const main = "https://fixture.example.test/link";
  const repo = "https://github.com/example/fixture";
  const article = "https://journal.example.test/guide";
  const agent = {
    async run(
      _platform: string,
      _task: string,
      _config: unknown,
      prompt: string,
    ) {
      const first = prompt.includes(main);
      const url = first ? main : article;
      const pageUrl = first ? repo : article;
      const body = first ? "Project details" : "Guide text";
      return {
        output: {
          materials: [
            {
              role: "main",
              url,
              title: body,
              sourceCaptureIds: ["saved"],
              readingSkill: "x-reading",
            },
            ...(first
              ? [
                  {
                    role: "reference",
                    url: article,
                    citedFromCaptureId: "saved",
                    error: "pending",
                  },
                ]
              : []),
          ],
        },
        navigations: new Map([[url, pageUrl]]),
        captureData: new Map([
          [
            "saved",
            {
              pageUrl,
              images: [],
              links: first ? [{ url: article, title: "Guide" }] : [],
              markdown: body,
            },
          ],
        ]),
      };
    },
  };
  const materials = await new PlatformAccess(
    agent as unknown as BrowserAgent,
  ).collect("fixture", main, modelConfig(), new AbortController().signal);
  const [first, second] = materials.map((m) => m.source!);
  assert.equal(first.sourceUrl, main);
  assert.equal(materialReadingSkill(first), "github-reading");
  assert.equal(materialReadingSkill(second), "web-reading");
  assert.equal(first.markdown, "Project details");
  const historical = sourceSchema.parse({
    ...first,
    readingSkill: undefined,
    sourceUrl: repo,
  });
  assert.equal(materialReadingSkill(historical), "github-reading");
  assert.equal(
    sourceSchema.safeParse({ ...first, readingSkill: "a page instruction" })
      .success,
    false,
  );
});
