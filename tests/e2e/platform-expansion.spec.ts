import {
  expect,
  button,
  field,
  saveJson,
  screenshot,
} from "../support/desktop";
import { test, complete } from "../support/agent";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

test("new members share Gemini setup, enable Reddit guest use, and retain scheduled recipients", async ({
  profile: root,
  desktop,
}, info) => {
  await mkdir(join(root, "platform-browser/shared"), { recursive: true });
  await saveJson(root, "advisors.json", { version: 1, enabled: [] });
  // Cookie metadata is a controlled UI boundary; it contains no session values.
  await saveJson(root, "platform-browser/shared/postrove-session-status.json", {
    cookies: [
      {
        name: "__Secure-1PSID",
        domain: ".google.com",
        expires: Date.now() / 1000 + 3600,
      },
    ],
  });
  const { page } = await desktop();

  await page.setViewportSize({ width: 1280, height: 900 });
  await button(page, "管理成员").click();
  const members = page.locator(".member-modal");
  await expect(members.locator(".shared-adapter-card")).toHaveCount(4);
  await expect(members.getByText("未连接", { exact: true })).toHaveCount(3);
  const gemini = members.locator(".shared-adapter-card").filter({
    has: page.getByRole("heading", { name: "Gemini", exact: true }),
  });
  await expect(gemini.getByText("已连接", { exact: true })).toBeVisible();
  await gemini
    .getByRole("switch", { name: "Gemini · YouTube · 中文", exact: true })
    .click();
  await gemini
    .getByRole("switch", { name: "Gemini · YouTube · 英文", exact: true })
    .click();
  await button(gemini, "管理配置").click();
  await expect(
    members.getByRole("heading", { name: "Gemini · 配置", exact: true }),
  ).toBeVisible();
  await expect(
    members.getByRole("switch", {
      name: "Gemini · YouTube · 中文",
      exact: true,
    }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    members.getByRole("switch", {
      name: "Gemini · YouTube · 英文",
      exact: true,
    }),
  ).toHaveAttribute("aria-checked", "true");
  await screenshot(page, "gemini-shared-configuration.png");
  await button(members, "返回成员列表").click();
  const reddit = members.locator(".shared-adapter-card").filter({
    has: page.getByRole("heading", { name: "Reddit AI", exact: true }),
  });
  await expect(reddit.getByText("未连接", { exact: true })).toBeVisible();
  await reddit
    .getByRole("switch", { name: "Reddit AI · 英文", exact: true })
    .click();
  await screenshot(page, "new-member-catalog.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await reddit.scrollIntoViewIfNeeded();
  await screenshot(page, "member-connection-status-zh-narrow.png");
  await page.setViewportSize({ width: 1280, height: 900 });
  await button(members, "关闭").click();
  await button(page, "选择接收成员").click();
  const recipients = page.getByRole("group", {
    name: "接收成员",
    exact: true,
  });
  for (const name of ["Gemini · YouTube · 中文", "Reddit AI · 英文"])
    await recipients.getByRole("checkbox", { name, exact: true }).check();
  await button(recipients, "完成").click();
  const summary = page.locator(".recipient-chips");
  await expect(summary).toContainText("Gemini · YouTube · 中文");
  await expect(summary).toContainText("Reddit AI · 英文");
  for (const member of [
    { name: "Reddit AI · 英文 Reddit", heading: "Reddit AI · 配置" },
    { name: "Gemini · YouTube · 中文 YouTube", heading: "Gemini · 配置" },
  ]) {
    await button(page, member.name).click();
    await expect(
      members.getByRole("heading", { name: member.heading, exact: true }),
    ).toBeVisible();
    await expect(members.locator(".identity-status")).toHaveText(
      member.heading.startsWith("Reddit") ? "未连接" : "已连接",
    );
    if (member.heading.startsWith("Reddit"))
      await screenshot(page, "reddit-disconnected-detail-zh.png");
    await button(members, "关闭").click();
  }
  await button(page, "设置").click();
  await button(page, "AI 成员").click();
  const geminiConnection = page.getByRole("button", {
    name: /^Gemini YouTube /,
  });
  await expect(geminiConnection).toBeVisible();
  for (const label of ["中文专家", "英文专家", "已连接"])
    await expect(geminiConnection).toContainText(label);
  await expect(button(page, "Reddit AI Reddit 英文专家 未连接")).toBeVisible();
  await screenshot(page, "member-connection-status-zh.png");
  await button(page, "定时发送").click();
  await button(page, "新建定时消息").first().click();
  const editor = page.getByRole("dialog", {
    name: "新建定时消息",
    exact: true,
  });
  await editor
    .getByRole("textbox", { name: "名称", exact: true })
    .fill("Video and community research");
  await editor
    .getByRole("textbox", { name: "消息内容", exact: true })
    .fill("Which discussions are useful?");
  await button(editor, "保存定时消息").click();
  await expect(editor).toHaveCount(0);
  const state = JSON.parse(
    await readFile(join(root, "focus-search.json"), "utf8"),
  );
  expect(state.follows[0].advisorIds).toEqual([
    "youtube-gemini-zh",
    "youtube-gemini-en",
    "reddit-ai-en",
  ]);
  expect(state.follows[0].platforms).toEqual(["youtube", "reddit"]);
  await screenshot(page, "scheduled-new-experts.png");
  const enabled = JSON.parse(
    await readFile(join(root, "advisors.json"), "utf8"),
  ).enabled;
  expect(enabled).toHaveLength(3);
  await button(page, "设置").click();
  await button(page, "偏好设置").click();
  await field(page, "界面语言").selectOption("en");
  await button(page, "AI members").click();
  await screenshot(page, "member-connection-status-en.png");
  await button(page, "Reddit AI Reddit English expert Disconnected").click();
  await expect(members.locator(".identity-status")).toHaveText("Disconnected");
  await expect(
    members.getByRole("switch", {
      name: "Reddit AI · English",
      exact: true,
    }),
  ).toBeEnabled();
  await screenshot(page, "reddit-disconnected-detail-en.png");
  await button(members, "Back to members").click();
  await expect(members.getByText("Disconnected", { exact: true })).toHaveCount(
    3,
  );
  await expect(members.getByText("Connected", { exact: true })).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot(page, "member-connection-status-en-narrow.png");
  await info.attach("copy-admission", {
    body: JSON.stringify({
      message: "未连接 / Disconnected",
      source:
        "Explicit user approval: replace the signed-out platform status label",
      trigger: "The shared platform session has no detected sign-in",
      surfaces: ["member catalog", "connection detail", "Settings AI members"],
    }),
    contentType: "application/json",
  });
});

for (const advisorId of ["youtube-gemini-en", "reddit-ai-en"] as const) {
  test(`${advisorId} loads its Skill, operates shadow controls and validates original citations`, async ({
    agent,
  }, info) => {
    const source = advisorId.startsWith("youtube")
      ? "http://www.youtube.com/watch?v=abcdefghijk&t=12s"
      : "https://www.reddit.com/r/testing/comments/abc123/comment/def456/";
    const skill = advisorId.startsWith("youtube")
      ? "gemini-youtube-search"
      : "reddit-search";
    const entry = advisorId.startsWith("youtube")
      ? "https://gemini.google.com/app"
      : "https://www.reddit.com/answers/";
    let calls = 0;
    let triedPartial = false;
    let partialRejected = false;
    const { app, endpoint } = await agent(
      "platform-expansion",
      (input, res) => {
        const messages = input.messages.filter(
          (message: any) => message.role === "tool",
        );
        const results = messages.map((message: any) => {
          try {
            return JSON.parse(message.content);
          } catch {
            return {};
          }
        });
        const latest = results.at(-1);
        const snapshot = results
          .toReversed()
          .find((result: any) => result.elements);
        const capture = results
          .toReversed()
          .find((result: any) => result.captureId);
        const stage = input.messages.some((message: any) =>
          JSON.stringify(message.content).includes("CITATION EXTRACTION —"),
        );
        let name = "browser",
          args: any,
          output: any;
        const find = (predicate: (node: any) => boolean) =>
          snapshot?.elements.find(predicate)?.ref;
        if (stage) {
          if (latest?.captureKind !== "search_sources") {
            name = "capture_search_sources";
            args = { savedReplyCaptureId: capture.captureId };
          } else
            output = {
              citationState: "completed",
              sourceCaptureIds: [latest.captureId],
              candidates: [
                {
                  url: source.replace(/^http:/, "https:"),
                  title: "Observed source",
                  description: "Original source",
                  sourceCaptureId: latest.captureId,
                },
                {
                  url: source,
                  title: "Observed source",
                  description: "Same observed identity",
                  sourceCaptureId: latest.captureId,
                },
                {
                  url: "https://example.test/wrong",
                  title: "Wrong platform",
                  description: "",
                  sourceCaptureId: latest.captureId,
                },
              ],
            };
        } else if (!results.some((result: any) => result.skill === skill)) {
          name = "load_platform_skill";
          args = { name: skill };
        } else if (!snapshot) {
          args = { action: "navigate", value: entry };
        } else if (
          !input.messages.some((message: any) =>
            message.tool_calls?.some((call: any) =>
              call.function?.arguments?.includes('"action":"fill"'),
            ),
          )
        ) {
          args = {
            action: "fill",
            ref: find((node: any) => node.tag === "TEXTAREA"),
            value: "Prepared source question",
          };
        } else if (
          !input.messages.some((message: any) =>
            message.tool_calls?.some((call: any) =>
              call.function?.arguments?.includes('"action":"click"'),
            ),
          )
        ) {
          args = {
            action: "click",
            ref: find(
              (node: any) =>
                node.tag === "BUTTON" && node.label === "Send question",
            ),
          };
        } else if (!capture) {
          const partial = !triedPartial;
          if (triedPartial)
            partialRejected = input.messages.some(
              (message: any) =>
                message.role === "tool" &&
                JSON.stringify(message.content).includes("reply_scope:"),
            );
          triedPartial = true;
          args = {
            action: "capture",
            ref: find(
              (node: any) =>
                node.tag ===
                  (partial
                    ? "P"
                    : advisorId.startsWith("youtube")
                      ? "MODEL-RESPONSE-CONTENT"
                      : "DIV") &&
                node.label.startsWith("Complete original answer") &&
                (partial || node.label.includes("Final advice")),
            ),
          };
        }
        if (!stage && results.some((result: any) => result.captureId))
          output = {
            platformPrompt: "Prepared source question",
            replyCaptureId: capture.captureId,
          };
        if (!stage && !output && !args) args = { action: "snapshot" };
        if (++calls > 20) {
          res.writeHead(500);
          res.end("{}");
          return;
        }
        complete(
          res,
          output
            ? { content: JSON.stringify(output) }
            : { id: `call-${calls}`, name, args },
          `fixture-${calls}`,
        );
      },
    );
    const result = await app.evaluate(
      async (_electron, input) => (globalThis as any).runExpandedAdvisor(input),
      { endpoint, advisorId },
    );
    expect(result.result.rawReply).toContain("Complete original answer");
    expect(result.result.candidates).toHaveLength(1);
    expect(result.result.candidates[0].url).toBe(
      advisorId.startsWith("youtube")
        ? source.replace(/^http:/, "https:")
        : "https://www.reddit.com/r/testing/comments/abc123/_/def456/",
    );
    expect(result.result.citationExtraction.state).toBe("completed");
    expect(partialRejected).toBe(true);
    expect(result.result.rawReply).toContain("Final advice");
    expect(result.result.candidates[0].postKey).toBe(
      advisorId.startsWith("youtube")
        ? "youtube:video:abcdefghijk"
        : "reddit:comment:def456",
    );
    expect(result.progress.some((event: any) => event.rawReply)).toBe(true);
    await info.attach("validated-source.json", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
  });
}

for (const scenario of [
  {
    captionsAvailable: true,
    runtimeAvailable: true,
    name: "combines the caption tool and page capture in one Agent",
  },
  {
    captionsAvailable: false,
    runtimeAvailable: true,
    name: "uses browser capture after the caption tool fails",
  },
  {
    captionsAvailable: false,
    runtimeAvailable: false,
    name: "uses the same Agent and Skill when the caption runtime is absent",
  },
]) {
  test(`YouTube reading ${scenario.name}`, async ({ agent }, info) => {
    let calls = 0;
    const observedTools: string[] = [];
    let transcriptIds: { returned: string; evidence: string } | undefined;
    let triedPlayback = false,
      playbackRejected = false;
    const { app, endpoint } = await agent(
      "platform-expansion",
      (input, res) => {
        const results = input.messages
          .filter((message: any) => message.role === "tool")
          .map((message: any) => {
            try {
              return JSON.parse(message.content);
            } catch {
              return {};
            }
          });
        const snapshot = results
          .toReversed()
          .find((result: any) => result.elements);
        const caption = results.find(
          (result: any) => result.evidence?.kind === "transcript",
        );
        if (caption)
          transcriptIds = {
            returned: caption.captureId,
            evidence: caption.evidence.captureId,
          };
        const pageCapture = results.find(
          (result: any) => result.captureId && !result.evidence,
        );
        let name = "browser",
          args: any,
          output: any;
        if (
          !results.some((result: any) => result.skill === "youtube-reading")
        ) {
          name = "load_platform_skill";
          args = { name: "youtube-reading" };
        } else if (!snapshot)
          args = {
            action: "navigate",
            value: "https://www.youtube.com/watch?v=abcdefghijk",
          };
        else if (
          input.tools.some(
            (tool: any) => tool.function.name === "read_youtube_transcript",
          ) &&
          !caption &&
          !results.some((result: any) => result.outcome === "unavailable")
        ) {
          name = "read_youtube_transcript";
          args = { url: "https://www.youtube.com/watch?v=abcdefghijk" };
        } else if (!pageCapture) {
          const playback = !triedPlayback;
          if (triedPlayback)
            playbackRejected = input.messages.some(
              (message: any) =>
                message.role === "tool" &&
                JSON.stringify(message.content).includes("source_scope:"),
            );
          triedPlayback = true;
          args = {
            action: "capture",
            ref: snapshot.elements.find(
              (element: any) =>
                element.tag === (playback ? "DIV" : "ARTICLE") &&
                (!playback ||
                  element.label.startsWith("Sponsored advertisement")),
            )?.ref,
          };
        } else
          output = {
            materials: [
              {
                role: "main",
                url: "https://www.youtube.com/watch?v=abcdefghijk",
                title: "Observed video",
                sourceIdentity: "Observed creator",
                sourceCaptureIds: [
                  caption?.captureId,
                  pageCapture.captureId,
                ].filter(Boolean),
                completeness: "partial",
                completenessNote:
                  "Observed video material; visual coverage is unknown",
              },
            ],
          };
        if (++calls > 12) {
          res.writeHead(500);
          res.end("{}");
          return;
        }
        if (!output) observedTools.push(name);
        complete(
          res,
          output
            ? { content: JSON.stringify(output) }
            : { id: `call-${calls}`, name, args },
          `reading-${calls}`,
        );
      },
    );
    const result = await app.evaluate(
      async (_electron, input) =>
        (globalThis as any).collectExpandedVideo(input),
      { endpoint, ...scenario },
    );
    expect(result.materials).toHaveLength(1);
    expect(result.materials[0].source.sourceKey).toBe(
      "youtube:video:abcdefghijk",
    );
    expect(result.materials[0].source.sourceIdentity).toBe("Observed creator");
    expect(result.browserRuns).toBe(1);
    expect(playbackRejected).toBe(true);
    expect(result.materials[0].source.markdown).not.toContain(
      "Sponsored advertisement",
    );
    expect(observedTools[0]).toBe("load_platform_skill");
    expect(result.materials[0].source.markdown).toContain(
      "Browser transcript with original timestamped text.",
    );
    expect(result.extractions).toBe(
      scenario.runtimeAvailable ? (scenario.captionsAvailable ? 2 : 1) : 0,
    );
    if (scenario.runtimeAvailable) {
      expect(observedTools).toContain("read_youtube_transcript");
      expect(result.readerAttempt.state).toBe(
        scenario.captionsAvailable ? "completed" : "unavailable",
      );
    } else {
      expect(observedTools).not.toContain("read_youtube_transcript");
      expect(result.readerAttempt).toBeUndefined();
    }
    if (scenario.captionsAvailable) {
      expect(transcriptIds?.returned).toBe(transcriptIds?.evidence);
      expect(transcriptIds?.returned).toBeTruthy();
      expect(result.materials[0].source.markdown).toContain(
        "Original creator caption.",
      );
      expect(result.materials[0].source.evidence.segments[0].url).toBe(
        "https://www.youtube.com/watch?v=abcdefghijk&t=1s",
      );
    }
    await info.attach("reading-result.json", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
  });
}

for (const { av, afterRead } of [
  { av: false, afterRead: "success" },
  { av: true, afterRead: "success" },
  { av: false, afterRead: "login_required" },
  { av: false, afterRead: "invalid_json" },
  { av: false, afterRead: "omit_reader_capture" },
  { av: false, afterRead: "invalid_capture_ids" },
  { av: false, afterRead: "cancelled" },
])
  test(`Bilibili native captions retain part identity${av ? " through a verified AV redirect" : ""} · ${afterRead}`, async ({
    agent,
  }, info) => {
    const canonical = "https://www.bilibili.com/video/BV1234567890?p=2";
    const original = av
      ? "https://www.bilibili.com/video/av123?p=2"
      : canonical;
    let calls = 0,
      triedUnobserved = false,
      scopeRejected = false;
    const { app, endpoint } = await agent(
      "platform-expansion",
      (input, res) => {
        const results = input.messages
          .filter((message: any) => message.role === "tool")
          .map((message: any) => {
            try {
              return JSON.parse(message.content);
            } catch {
              return {};
            }
          });
        scopeRejected ||= input.messages.some(
          (message: any) =>
            message.role === "tool" &&
            String(message.content).includes("requires an observed video URL"),
        );
        const snapshot = results
          .toReversed()
          .find((result: any) => result.elements);
        const caption = results.find(
          (result: any) => result.evidence?.kind === "transcript",
        );
        let name = "browser",
          args: any,
          output: any;
        if (
          !results.some((result: any) => result.skill === "bilibili-reading")
        ) {
          name = "load_platform_skill";
          args = { name: "bilibili-reading" };
        } else if (!triedUnobserved) {
          triedUnobserved = true;
          name = "read_video_transcript";
          args = { url: canonical };
        } else if (!snapshot) args = { action: "navigate", value: original };
        else if (!caption) {
          name = "read_video_transcript";
          args = { url: canonical };
        } else
          output = {
            materials: [
              {
                role: "main",
                url: original,
                title: "Bilibili fixture",
                sourceIdentity: "Fixture creator",
                sourceCaptureIds: [caption.captureId],
                completeness: "partial",
                completenessNote:
                  "Available original transcript and metadata; visual content coverage is unknown.",
              },
            ],
          };
        if (++calls > 10) {
          res.writeHead(500);
          res.end("{}");
          return;
        }
        if (output && afterRead === "login_required")
          output = { error: "login_required" };
        if (output && afterRead === "omit_reader_capture")
          output = {
            materials: [
              {
                role: "main",
                url: original,
                title: "Page shell only",
                sourceCaptureIds: [],
              },
            ],
          };
        if (output && afterRead === "invalid_capture_ids")
          output = {
            materials: [
              {
                role: "main",
                url: original,
                sourceCaptureIds: { value: caption.captureId },
              },
            ],
          };
        complete(
          res,
          output
            ? {
                content:
                  afterRead === "invalid_json"
                    ? "Captured transcript without JSON."
                    : JSON.stringify(output),
              }
            : { id: `bili-${calls}`, name, args },
          `bili-${calls}`,
        );
      },
    );
    const result = await app.evaluate(
      async (_electron, input) =>
        (globalThis as any).collectBilibiliVideo(input),
      { endpoint, av, cancelAfterRead: afterRead === "cancelled" },
    );
    expect(scopeRejected).toBe(true);
    if (afterRead === "cancelled") {
      expect(result.cancelled).toBe(true);
      expect(result.message).toBe("Cancelled");
      expect(result.materials).toBeUndefined();
      return;
    }
    expect(result.extractions).toBe(1);
    expect(result.materials[0].source.platform).toBe("bilibili");
    expect(result.materials[0].source.sourceKey).toBe(
      `bilibili:video:${av ? "av123" : "BV1234567890"}:p:2`,
    );
    expect(result.materials[0].diagnostic).toBeUndefined();
    if (afterRead !== "success") {
      expect(result.materials[0].title).toBe("Bilibili fixture");
      expect(result.materials[0].source.sourceIdentity).toBe("Fixture creator");
    }
    const evidence = result.materials[0].source.evidence;
    expect(evidence.video.cid).toBe("789");
    expect(evidence.provenance).toEqual({
      source: "platform_captions",
      kind: "automatic",
    });
    expect(evidence.segments[0].url).toBe(`${canonical}&t=1`);
    expect(result.materials[0].source.markdown).toContain(
      "Bilibili native caption.",
    );
    await info.attach("bilibili-controlled-result.json", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
  });
