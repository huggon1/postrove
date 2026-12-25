import {
  materialReadingSkill,
  readingGuides,
} from "../../../platforms/browser/reading-guides";
import { readingDiagnosticMessage } from "../../../shared/reading-diagnostic-messages";
import {
  readingDiagnostic,
  diagnoseReadingError,
  materialDiagnostic,
  sourceReadingDiagnostic,
  type ReadingDiagnostic,
} from "../../../shared/reading-diagnostics";
import {
  chapterSystem,
  readingChunks,
  readChapters,
  speechInput,
} from "./video-reading";
import { randomUUID } from "node:crypto";
import type { ModelExecutionConfig } from "../../../shared/model-contracts";
import type { ReadingMaterial } from "../../../shared/reading-contracts";
import { readingMaterialsSchema } from "../../../shared/reading-contracts";
import { resolveModel, runWithPi } from "../../pi-runtime";
import { promptExecution } from "../../prompt-execution";
import { localizedText } from "../../../shared/language";
import { translationSystem, summarySystem } from "./reading-prompts";
import { executeContent } from "../../content/capabilities";
import { splitMarkdown } from "../../content/chunks";
import {
  ExecutionFailure,
  failureMessages,
} from "../../../shared/task-failure";
import type {
  ForwardingJobCommand,
  ForwardingJobEventContract,
  ForwardingReadingFailure,
} from "./contracts";

export interface ReadingDependencies {
  collect(url: string, signal: AbortSignal): Promise<ReadingMaterial[]>;
  translate(
    material: ReadingMaterial,
    text: string,
    index: number,
  ): Promise<{
    text: string;
    truncated: boolean;
    chapters?: ReadingMaterial["chunks"][number]["chapters"];
    issue?: string;
    diagnostic?: ReadingDiagnostic;
  }>;
  summarize(material: ReadingMaterial): Promise<string>;
}

export async function runReadingJob(
  command: ForwardingJobCommand & { config: ModelExecutionConfig },
  emit: (event: ForwardingJobEventContract) => void,
  signal: AbortSignal,
  overrides: Partial<ReadingDependencies> = {},
) {
  const language = command.outputLanguage ?? "zh-CN";
  const execution = promptExecution(
    translationSystem(language) +
      chapterSystem(language) +
      summarySystem(language) +
      JSON.stringify(readingGuides),
    language,
    command.config.modelId,
    { taskId: command.taskId, attemptId: randomUUID() },
    command.config,
  );
  emit({ type: "execution", taskId: command.taskId, execution });
  const model = await resolveModel(command.config);
  const failures = new Map<string, ForwardingReadingFailure>();
  const callModel = (
    material: ReadingMaterial,
    stage: "translation" | "summary",
    operationId: string,
    prompt: string,
    system: string,
    onPartial?: (text: string) => void,
  ) =>
    runWithPi(
      command.config,
      operationId,
      signal,
      prompt,
      `${system} ${readingGuides[materialReadingSkill(material.source!)][stage]}`,
      undefined,
      undefined,
      [],
      undefined,
      14,
      onPartial,
      {
        trace: {
          taskId: command.taskId,
          stage,
          materialId: material.id,
          materialTitle: material.title,
          sourceUrl: material.url,
          operationId,
          ...(stage === "translation"
            ? {
                chunkIndex: Number(
                  operationId
                    .slice(`${command.taskId}:${material.id}:`.length)
                    .split(":")[0],
                ),
                repair: system.includes(
                  " Repair the draft using the original.",
                ),
              }
            : {}),
        },
        onAttempt: (attempt) =>
          emit({
            type: "model_attempt",
            taskId: command.taskId,
            materialId: material.id,
            stage,
            operationId,
            ...attempt,
          }),
      },
    );
  // Budget includes instructions and comparable translation output. Three
  // characters per token is conservative for mixed English/Chinese material.
  const budget = Math.max(
    800,
    Math.floor(
      Math.min(
        (model.contextWindow || 32768) / 4,
        (model.maxTokens || 8192) / 2,
      ),
    ),
  );
  const deps: ReadingDependencies = {
    collect: async () => {
      throw new Error("Source collection is unavailable");
    },
    translate: async (material, text, index) => {
      const range = material.chunks[index].speech;
      if (range) {
        const prompt = speechInput(material, range);
        for (let attempt = 0; attempt < 2; attempt++) {
          const raw = await callModel(
            material,
            "translation",
            `${command.taskId}:${material.id}:${index}:${randomUUID()}`,
            prompt,
            chapterSystem(language) +
              (attempt
                ? ` Repair the draft using the original. The previous output failed validation. Cover indexes ${range.first} through ${range.last} exactly. Check all digits and links in body, group adjacent captions, and return valid chapter JSON.`
                : ""),
          ).catch((error: unknown) => {
            if (
              error instanceof ExecutionFailure &&
              error.code === "model_output_limit"
            )
              return undefined;
            throw error;
          });
          if (!raw) break;
          const result = readChapters(material, range, raw);
          if (result) return result;
        }
        // Models without reliable structured output still get a readable transcript.
        text = text
          .replace(/([\p{Script=Han}，。！？])\n/gu, "$1")
          .replaceAll("\n", " ");
      }
      let partial = "";
      try {
        const translated = await executeContent(
          { operation: "translate_content", text, targetLanguage: language },
          (content, system, onPartial) =>
            callModel(
              material,
              "translation",
              `${command.taskId}:${material.id}:${index}:${randomUUID()}`,
              content,
              range
                ? system +
                    " This is recorded speech. Join fragments into natural paragraphs by topic, even for same-language speech. Keep speaker changes and meaningful qualifications."
                : system,
              onPartial,
            ),
          (text) => {
            partial = text;
          },
        );
        return { text: translated, truncated: false };
      } catch (error) {
        if (partial) {
          const diagnostic = diagnoseReadingError(error, "translation", true);
          return {
            text: partial,
            truncated: true,
            diagnostic,
            issue: readingDiagnosticMessage(diagnostic, language),
          };
        }
        throw error;
      }
    },
    summarize: async (material) => {
      const source = material.source!;
      const summaryInput = (text: string) =>
        JSON.stringify({
          title: material.title,
          coverage: material.state,
          sourceCoverage: source.completeness,
          transcriptCoverage: source.evidence?.transcriptCoverage,
          visualCoverage: source.evidence?.visualCoverage,
          text,
        });
      let level = 0;
      let pieces = material.chunks
        .map(
          (c) =>
            c.chapters
              ?.map((ch) => ch.title + "\n" + ch.summary)
              .join("\n\n") ?? c.translated,
        )
        .filter(Boolean);
      if (!pieces.length) throw new Error("No translated portion to summarize");
      while (pieces.join("\n\n").length > budget * 2) {
        const next: string[] = [];
        for (const [index, text] of splitMarkdown(
          pieces.join("\n\n"),
          budget * 2,
        ).entries()) {
          next.push(
            await callModel(
              material,
              "summary",
              `${command.taskId}:${material.id}:summary:${level}:${index}`,
              summaryInput(text),
              summarySystem(language),
            ),
          );
        }
        if (next.join("\n\n").length >= pieces.join("\n\n").length)
          throw new ExecutionFailure("model_invalid_output");
        pieces = next;
        level++;
      }
      return executeContent(
        {
          operation: "introduce_content",
          targetLanguage: language,
          text: summaryInput(pieces.join("\n\n")),
        },
        (text, system) =>
          callModel(
            material,
            "summary",
            `${command.taskId}:${material.id}:summary`,
            text,
            system,
          ),
      );
    },
    ...overrides,
  };
  const save = (material: ReadingMaterial) =>
    emit({
      type: "material",
      taskId: command.taskId,
      resultId: command.resultId,
      material: structuredClone(material),
    });
  try {
    let materials = command.resume?.materials;
    if (!materials || (materials.length === 1 && !materials[0].source)) {
      emit({ type: "phase", taskId: command.taskId, phase: "读取来源" });
      materials = readingMaterialsSchema.parse(
        await deps.collect(command.sourceUrl, signal),
      );
      emit({
        type: "materials",
        taskId: command.taskId,
        resultId: command.resultId,
        materials,
      });
    }
    for (const material of materials) {
      if (signal.aborted) throw new Error("cancelled");
      const sourceDiagnostic = sourceReadingDiagnostic(material);
      if (material.state === "completed" && !sourceDiagnostic) continue;
      if (!material.source) {
        material.diagnostic ??=
          materialDiagnostic(material) ??
          readingDiagnostic("capture_incomplete", "source");
        material.issue ??= localizedText(
          language,
          "来源读取未完成",
          "Source collection is incomplete",
        );
        material.state = "failed";
        save(material);
        failures.set(material.id, {
          materialId: material.id,
          stage: "source",
          readingDiagnostic: materialDiagnostic(material),
          message: (
            material.issue ??
            localizedText(
              language,
              "来源读取未完成",
              "Source collection is incomplete",
            )
          ).slice(0, 500),
        });
        continue;
      }
      let stage: "translation" | "summary" = "translation";
      let translated = false;
      try {
        material.state = "processing";
        if (
          !material.diagnostic ||
          ["translation", "summary"].includes(material.diagnostic.stage)
        ) {
          material.issue = undefined;
          material.diagnostic = undefined;
        }
        save(material);
        if (!material.chunks.length) {
          const body =
            material.source.markdown ??
            material.source.contentBlocks
              .map((b) =>
                b.type === "image"
                  ? `![${material.source!.images.find((i) => i.imageId === b.imageId)?.alt ?? ""}](${material.source!.images.find((i) => i.imageId === b.imageId)?.url ?? ""})`
                  : b.type === "heading"
                    ? `${"#".repeat(b.level)} ${b.text}`
                    : b.type === "code"
                      ? `\`\`\`\n${b.text}\n\`\`\``
                      : b.text,
              )
              .join("\n\n");
          material.chunks = readingChunks(material.source, body, budget);
          save(material);
        }
        emit({ type: "phase", taskId: command.taskId, phase: "翻译材料" });
        for (const chunk of material.chunks) {
          if (chunk.complete) continue;
          if (signal.aborted) throw new Error("cancelled");
          const result = await deps.translate(
            material,
            chunk.original,
            chunk.index,
          );
          if (!result.text.trim()) throw new ExecutionFailure("model_empty");
          if (result.chapters) chunk.chapters = result.chapters;
          chunk.translated = result.text;
          chunk.complete = !result.truncated;
          translated = true;
          save(material);
          if (result.truncated) {
            const diagnostic =
              result.diagnostic ??
              readingDiagnostic(
                "model_failed",
                "translation",
                { failureCode: "model_output_limit" },
                true,
              );
            material.diagnostic ??= diagnostic;
            const issue =
              result.issue ??
              localizedText(
                language,
                `输出达到模型上限；已保存第 ${chunk.index + 1} 段返回内容，共 ${material.chunks.length} 段`,
                `Model output reached its limit; returned text for chunk ${chunk.index + 1} of ${material.chunks.length} is saved`,
              );
            material.issue = material.issue
              ? `${material.issue} ${issue}`.slice(0, 1500)
              : issue;
            failures.set(material.id, {
              materialId: material.id,
              stage: "translation",
              readingDiagnostic: diagnostic,
              message: material.issue.slice(0, 500),
            });
            break;
          }
        }
        material.state =
          !sourceDiagnostic && material.chunks.every((c) => c.complete)
            ? "completed"
            : "partial";
        emit({ type: "phase", taskId: command.taskId, phase: "生成摘要" });
        stage = "summary";
        if (!material.summary || translated)
          material.summary = await deps.summarize(material);
        if (!material.summary.trim()) throw new ExecutionFailure("model_empty");
        if (sourceDiagnostic && !failures.has(material.id)) {
          material.issue ??= readingDiagnosticMessage(
            sourceDiagnostic,
            language,
          );
          failures.set(material.id, {
            materialId: material.id,
            stage: "source",
            readingDiagnostic: sourceDiagnostic,
            message: material.issue.slice(0, 500),
          });
        }
        save(material);
      } catch (error) {
        if (signal.aborted) throw new Error("cancelled");
        material.state = material.chunks.some((c) => c.translated)
          ? "partial"
          : "failed";
        const completed = material.chunks.filter((c) => c.complete).length;
        const failure = error instanceof ExecutionFailure ? error : undefined;
        const reason = failure
          ? localizedText(
              language,
              failureMessages[failure.code],
              (
                {
                  model_auth: "Model authentication failed.",
                  model_rate_limit:
                    "Model requests were rate limited or the account quota is exhausted.",
                  model_network: "The model service connection failed.",
                  model_unavailable:
                    "The model service is temporarily unavailable.",
                  model_context: "The input exceeds the model context limit.",
                  model_output_limit: "Model output reached its limit.",
                  model_empty: "The model returned an empty result.",
                  model_invalid_output: "The model returned an invalid result.",
                } as Partial<Record<typeof failure.code, string>>
              )[failure.code] ?? "The model request failed.",
            )
          : localizedText(
              language,
              "材料处理未完成。",
              "Material processing is incomplete.",
            );
        const issue = localizedText(
          language,
          `${stage === "translation" ? "翻译" : "摘要"}未完成：${reason} 已保存 ${completed}/${material.chunks.length} 段译文和原文。`,
          `${stage === "translation" ? "Translation" : "Introduction"} failed: ${reason} ${completed}/${material.chunks.length} translated chunks and the original source are saved.`,
        );
        const diagnostic = diagnoseReadingError(error, stage, true);
        material.diagnostic ??= diagnostic;
        material.issue = material.issue
          ? `${material.issue} ${issue}`.slice(0, 1500)
          : issue;
        if (!failures.has(material.id))
          failures.set(material.id, {
            materialId: material.id,
            stage,
            readingDiagnostic: diagnostic,
            message: material.issue.slice(0, 500),
            ...(failure
              ? { code: failure.code, diagnostic: failure.diagnostic }
              : {}),
          });
        save(material);
      }
    }
    const source = materials[0].source;
    if (!source) {
      const failure = failures.get(materials[0].id);
      emit({
        type: "failed",
        taskId: command.taskId,
        stage: "source",
        message: failure?.message ?? "Main source unavailable",
        readingDiagnostic: materialDiagnostic(materials[0]),
      });
      return;
    }
    emit({
      type: "result",
      taskId: command.taskId,
      resultId: command.resultId,
      draft: {
        source,
        materials,
        execution,
        outputLanguage: language,
      },
      ...(failures.size
        ? {
            failure:
              failures.get(materials[0].id) ?? failures.values().next().value,
          }
        : {}),
    });
  } catch (error) {
    if (!signal.aborted)
      emit({
        type: "failed",
        taskId: command.taskId,
        stage: "source",
        readingDiagnostic: diagnoseReadingError(error, "source"),
        message: localizedText(
          language,
          "材料读取未完成；可查看已保存内容和原文",
          "Material reading is incomplete; saved content and the original source remain available",
        ),
      });
  } finally {
    command.config.credential = "";
  }
}
