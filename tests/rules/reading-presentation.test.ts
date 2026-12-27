import assert from "node:assert/strict";
import test from "node:test";
import { executeContent } from "../../src/worker/content/capabilities";
import { imageText } from "../../src/worker/jobs/forwarding/note-reading";
import { preserveReadingSyntax } from "../../src/worker/jobs/forwarding/reading-fidelity";
import { withoutRepeatedTitle } from "../../src/shared/reading-text";
import { videoMaterial } from "../fixtures/reading-video";

const first = "https://images.example.test/card-one.png";
const second = "https://images.example.test/card-two.png";
const cards = ["![入口](<" + first + ">)", "![改道](" + second + ")"];

test("a carousel keeps its order, ties text to its own card and escapes photographed markup", () => {
  const source = videoMaterial("xiaohongshu").source!;
  source.images = [
    {
      imageId: "1",
      url: first,
      alt: "入口",
      recognizedText: "北门进，沿河往东。\n原来路线",
    },
    {
      imageId: "2",
      url: second,
      alt: "改道",
      recognizedText:
        "12 月北门临时关闭，改走西门。\n![other](bogus)\nhttps://fixture.example.test/",
    },
  ];
  const markdown = "原来路线\n\n" + cards.join("\n\n");
  const result = imageText(source, markdown);
  assert.ok(result.includes("> 北门进"));
  assert.ok(result.indexOf("改走西门") > result.indexOf(second));
  assert.equal(result.split("原来路线").length, 2);
  assert.ok(!result.includes("![other]"));
  assert.ok(!result.includes("fixture.example.test"));
  assert.equal(preserveReadingSyntax(markdown, result).valid, true);
  assert.equal(
    preserveReadingSyntax(markdown, cards.toReversed().join("\n\n")).valid,
    false,
  );
});

test("README repair keeps values and signs in the right table cells", async () => {
  const input =
    "| mode | wait | change |\n| --- | --- | --- |\n| preview | 20 ms | -2.5% |\n| export | 200 ms | +3% |";
  const good = input
    .replace("mode", "模式")
    .replace("preview", "预览")
    .replace("export", "导出")
    .replaceAll("ms", "毫秒");
  const bad = good
    .replace("20 毫秒", "200 毫秒")
    .replace("200 毫秒 | +3", "20 毫秒 | +3");
  let attempts = 0;
  const result = await executeContent(
    { operation: "translate_content", text: input, targetLanguage: "zh-CN" },
    async (text) => {
      if (++attempts === 1) return bad;
      assert.equal(JSON.parse(text).changedStructure, true);
      return good;
    },
  );
  assert.equal(result, good);
  assert.equal(attempts, 2);
  assert.equal(
    preserveReadingSyntax(input, good.replace("-2.5%", "+2.5%")).valid,
    false,
  );
  assert.equal(preserveReadingSyntax(input, "just a summary").valid, false);
});

test("a one-line post needs no repeated title, a different heading survives", () => {
  assert.equal(withoutRepeatedTitle("# A\n\nB", "A"), "B");
  assert.equal(withoutRepeatedTitle("# B\n\nC", "A"), "# B\n\nC");
});

test("answer presentation preserves original links and inline technical names", async () => {
  const text =
    "Use `--preview` with [the guide](https://docs.example.test/preview).";
  const result = await executeContent(
    { operation: "prepare_reading", text, targetLanguage: "zh-CN" },
    async (raw, system) => {
      assert.equal(JSON.parse(raw).sourceMarkdown, text);
      assert.ok(system.includes("existing citation together"));
      return "**先预览**\n\n请按[指南](https://docs.example.test/preview)使用 `--预览`。";
    },
  );
  assert.ok(result.includes("`--preview`"));
  assert.ok(result.includes("**先预览**"));
});
