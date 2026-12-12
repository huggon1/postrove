import {
  _electron as electron,
  type ElectronApplication,
} from "@playwright/test";
import { createServer, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { test as desktop } from "./desktop";

// Each case chooses the actual worker entry and controls only its model's loopback endpoint.
type Driver = "browser" | "platform-expansion" | "xiaohongshu";
type Message = {
  role: string;
  tool_calls?: { function: { arguments: string } }[];
  content: string | { text: string }[];
};
type Request = { messages: Message[]; tools: unknown[] };
type Model = (input: Request, response: ServerResponse) => Promise<void> | void;

export const test = desktop.extend<{
  agent: (
    driver: Driver,
    model: Model,
  ) => Promise<{ app: ElectronApplication; endpoint: string }>;
}>({
  agent: async ({ profile, serve }, use) => {
    let app: ElectronApplication | undefined;

    try {
      await use(async (driver, model) => {
        const server = createServer(async (request, response) => {
          let body = "";
          for await (const chunk of request) body += chunk;
          await model(JSON.parse(body), response);
        });
        const origin = await serve(server);
        app = await electron.launch({
          args: [
            "--use-mock-keychain",
            resolve(`build/test-workers/${driver}-app.mjs`),
          ],
          env: { ...process.env, POSTROVE_BROWSER_FIXTURE_ROOT: profile },
        });
        if (driver === "browser") await app.firstWindow();
        return { app, endpoint: `${origin}/v1` };
      });
    } finally {
      await app?.close();
    }
  },
});

export function toolResults({ messages }: Request) {
  return messages
    .filter((message) => message.role === "tool")
    .map(({ content }) => {
      try {
        return JSON.parse(
          typeof content === "string"
            ? content
            : content.map((part) => part.text).join("\n"),
        );
      } catch {
        return {};
      }
    });
}

// One assistant chunk, the terminal reason and a stream terminator. Callers own
// the IDs, malformed answers, length stops, and deliberate transport failures.
type Turn =
  | { name: string; id: string; args: unknown }
  | { content: string; finish?: "length" | "stop" };
export function complete(res: ServerResponse, turn: Turn, id = "fixture") {
  const call = "name" in turn;
  const payload = call
    ? {
        tool_calls: [
          {
            index: 0,
            id: turn.id,
            type: "function",
            function: { name: turn.name, arguments: JSON.stringify(turn.args) },
          },
        ],
      }
    : { content: turn.content };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const [delta, finish_reason] of [
    [{ role: "assistant", ...payload }, null],
    [{}, call ? "tool_calls" : (turn.finish ?? "stop")],
  ]) {
    const chunk = {
      id,
      object: "chat.completion.chunk",
      created: 1,
      model: "fixture",
      choices: [{ index: 0, delta, finish_reason }],
    };
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  }
  res.end("data: [DONE]\n\n");
}
