import { expect } from "@playwright/test";
import { test, complete, messageText } from "../support/agent";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
// Failures: translated commands or identifiers become unusable; a language link
// silently changes destination; a correction exceeds provider capacity; returned
// partial text disappears; custom model requests use an arbitrary output cap.
test("production translation restores commands and repairs changed link destinations", async ({
  agent,
  profile: root,
}, info) => {
  let translations = 0;
  let capacityStop = false;
  const requests: any[] = [];
  const { app, endpoint } = await agent("reading-fidelity", (input, res) => {
    requests.push(input);
    const summary = JSON.stringify(input.messages[0]).includes(
      "reading introduction",
    );
    const content =
      !summary && capacityStop
        ? "已返回的部分正文。"
        : summary
          ? "这篇材料说明命令参数，并附有中文材料链接。"
          : ++translations === 1
            ? '# 来源\n\n请保留 `--风格`。\n\n```sh\nnode 运行.mjs --topic "40 秒了解 RAG"\n```\n\n[英文](https://reading.example.test/english)'
            : '# 来源\n\n请保留 `--style`。\n\n```sh\nnode 运行.mjs --topic "40 秒了解 RAG"\n```\n\n[简体中文](https://reading.example.test/chinese)';
    complete(res, {
      content,
      finish: !summary && capacityStop ? "length" : "stop",
    });
  });
  const events = await app.evaluate(
    async (_e, endpoint) =>
      (globalThis as any).translateReadingFixture(endpoint),
    endpoint,
  );
  await info.attach("translation-events", {
    body: JSON.stringify(events, null, 2),
    contentType: "application/json",
  });
  expect(events.some((e: any) => e.type === "result")).toBe(true);
  const material = events.find((e: any) => e.type === "result").draft
    .materials[0];
  expect(material.state).toBe("completed");
  expect(material.chunks[0].translated).toContain(
    'node run.mjs --topic "RAG in 40 seconds"',
  );
  expect(material.chunks[0].translated).toContain("`--style`");
  expect(material.chunks[0].translated).toContain(
    "https://reading.example.test/chinese",
  );
  expect(material.chunks[0].translated).not.toContain(
    "https://reading.example.test/english",
  );
  expect(translations).toBe(2);
  expect(JSON.stringify(requests[0].messages[0])).toContain(
    "page's own structure",
  );
  expect(JSON.stringify(requests[1].messages[0])).toContain(
    "page's own structure",
  );
  expect(JSON.stringify(requests[2].messages[0])).toContain(
    "Infer the page's purpose",
  );
  expect(JSON.stringify(requests[2].messages)).toContain("sourceCoverage");
  expect(
    requests.every(
      (r) =>
        r.max_tokens === undefined &&
        r.max_completion_tokens === undefined &&
        r.max_output_tokens === undefined,
    ),
  ).toBe(true);
  await info.attach("faithful-reading", {
    body: JSON.stringify({ material, translations }, null, 2),
    contentType: "application/json",
  });
  capacityStop = true;
  const stopped = await app.evaluate(
    async (_e, endpoint) =>
      (globalThis as any).translateReadingFixture(endpoint),
    endpoint,
  );
  const partial = stopped.find((e: any) => e.type === "result").draft
    .materials[0];
  expect(partial.state).toBe("partial");
  expect(partial.chunks[0].translated).toBe("已返回的部分正文。");
  expect(partial.chunks[0].complete).toBe(false);
  expect(partial.issue).toContain("模型上限");
  const traceFiles = (await readdir(root, { recursive: true })).filter((name) =>
    name.endsWith("session.html"),
  );
  expect(traceFiles.length).toBeGreaterThanOrEqual(4);
  for (const [index, name] of traceFiles.entries()) {
    const html = await readFile(join(root, name), "utf8");
    expect(html.toLowerCase()).toContain("<html");
    await info.attach(`translation-pi-${index}.html`, {
      body: html,
      contentType: "text/html",
    });
  }
  await info.attach("provider-capacity-stop", {
    body: JSON.stringify(partial, null, 2),
    contentType: "application/json",
  });
});

test("a saved note uses its own guide for translation and introduction without browser tools", async ({
  agent,
}) => {
  const calls: string[] = [];
  const tools: unknown[] = [];
  const { app, endpoint } = await agent("reading-fidelity", (input, res) => {
    calls.push(JSON.stringify(input.messages[0]));
    tools.push(...(input.tools ?? []));
    complete(res, {
      content:
        calls.length === 1
          ? messageText(input.messages.at(-1)!)
          : "The author describes a personal example.",
    });
  });
  const events = await app.evaluate(
    async (_e, endpoint) =>
      (globalThis as any).translateReadingFixture(
        endpoint,
        "https://www.xiaohongshu.com/explore/fictionalnote",
      ),
    endpoint,
  );
  expect(
    events.find((e: any) => e.type === "result").draft.materials[0].state,
  ).toBe("completed");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toContain("carousel order");
  expect(calls[1]).toContain("personal observations");
  expect(tools).toHaveLength(0);
});

import { videoMaterial, chapters, intro } from "../fixtures/reading-video";

test("recorded speech retries a broken range, then introduces the complete chapters", async ({
  agent,
}) => {
  const requests: string[] = [];
  const { app, endpoint } = await agent("reading-fidelity", (input, res) => {
    requests.push(messageText(input.messages.at(-1)!));
    complete(res, {
      content:
        requests.length === 1
          ? JSON.stringify({ chapters: chapters.slice(0, 1) })
          : requests.length === 2
            ? JSON.stringify({ chapters })
            : intro,
    });
  });
  const material = videoMaterial("bilibili");
  const events = await app.evaluate(
    async (_e, { endpoint, material }) =>
      (globalThis as any).translateReadingFixture(
        endpoint,
        material.url,
        material,
      ),
    { endpoint, material },
  );
  const result = events.find((e: any) => e.type === "result").draft
    .materials[0];
  expect(result.state).toBe("completed");
  expect(result.source.markdown).toEqual(material.source!.markdown);
  expect(result.chunks[0].chapters).toEqual(chapters);
  expect(result.chunks[0].translated).toContain("?p=2&t=48");
  expect(result.summary).toEqual(intro);
  expect(requests).toHaveLength(3);
  expect(requests[0]).not.toContain("&t=");
  expect(requests[2]).toContain(chapters[1].summary);
});

test("malformed structured output falls back to untimed speech and keeps all original links", async ({
  agent,
}) => {
  const requests: string[] = [];
  const { app, endpoint } = await agent("reading-fidelity", (input, res) => {
    requests.push(messageText(input.messages.at(-1)!));
    complete(res, {
      content:
        requests.length < 3
          ? "{malformed"
          : requests.length === 3
            ? chapters.map((c) => c.body).join("\n\n")
            : intro,
    });
  });
  const material = videoMaterial("youtube");
  const events = await app.evaluate(
    async (_e, { endpoint, material }) =>
      (globalThis as any).translateReadingFixture(
        endpoint,
        material.url,
        material,
      ),
    { endpoint, material },
  );
  const result = events.find((e: any) => e.type === "result").draft
    .materials[0];
  expect(result.source.markdown).toEqual(material.source!.markdown);
  expect(result.chunks[0].translated).toContain("1/125");
  expect(result.chunks[0].translated).not.toContain("&t=");
  expect(result.chunks[0].translated).not.toContain("malformed");
  expect(result.chunks[0].chapters).toBeUndefined();
  expect(requests).toHaveLength(4);
});
