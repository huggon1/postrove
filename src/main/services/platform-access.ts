import { readNoteImages } from "./note-image-text";
import { readingSkillFor } from "../../platforms/browser/reading-guides";
import { videoIdentity, videoMatchesUrl } from "../../shared/video-contracts";
import {
  readingDiagnostic,
  diagnoseReadingError,
} from "../../shared/reading-diagnostics";
import {
  sourcePlatform,
  youtubeVideo,
  redditPost,
} from "../../shared/source-profiles";
import type { ReadingMaterial } from "../../shared/reading-contracts";
import { readingMaterialsSchema } from "../../shared/reading-contracts";
import { webUrlSchema } from "../../shared/source-contracts";
import type { PlatformBrowser } from "./platform-browser";
import { randomUUID } from "node:crypto";
import {
  bilibiliShortUrlSchema,
  sourceSchema,
  imageUrlSchema,
  xPostUrlSchema,
  xhsNoteUrlSchema,
} from "../../shared/source-contracts";
import {
  canonicalPost,
  type SearchSection,
} from "../../shared/focus-search-contracts";
import type { ModelExecutionConfig } from "../../shared/model-contracts";
import {
  materialCollectionInstruction,
  platformSearchInstruction,
} from "../../platforms/browser/prompts";
import type {
  BrowserAgent,
  BrowserCapture,
  SearchProgress,
} from "./browser-agent";
function samePage(left: string, right: string) {
  const a = new URL(left),
    b = new URL(right);
  a.hash = "";
  b.hash = "";
  if (a.href === b.href) return true;
  const canonical = youtubeVideo(right) || redditPost(right);
  const video = videoIdentity(right);
  if (video) return videoIdentity(left)?.sourceKey === video.sourceKey;
  if (canonical)
    return (youtubeVideo(left) || redditPost(left))?.key === canonical.key;
  const platform = xPostUrlSchema.safeParse(right).success
    ? "x"
    : xhsNoteUrlSchema.safeParse(right).success
      ? "xiaohongshu"
      : undefined;
  return (
    !!platform &&
    canonicalPost(platform, left)?.key === canonicalPost(platform, right)?.key
  );
}
function authorProfile(capture?: BrowserCapture) {
  return capture?.links
    .find((link) => {
      const url = new URL(link.url);
      return (
        (url.hostname === "x.com" &&
          /^\/[A-Za-z0-9_]{1,15}\/?$/.test(url.pathname) &&
          link.title.startsWith("@")) ||
        (url.hostname.endsWith("xiaohongshu.com") &&
          url.pathname.startsWith("/user/profile/"))
      );
    })
    ?.url.toLowerCase();
}
export class PlatformAccess {
  constructor(
    private agent: BrowserAgent,
    private browser?: PlatformBrowser,
    private imageRoot?: string,
  ) {}
  async collect(
    taskId: string,
    url: string,
    config: ModelExecutionConfig,
    signal: AbortSignal,
    includeReferences = true,
    onProgress?: (
      materials: ReadingMaterial[],
      changedId?: string,
    ) => Promise<void>,
    accessToken?: string,
    attemptId = taskId,
  ) {
    const platform = sourcePlatform(url);
    const browserUrl = new URL(url);
    if (platform === "xiaohongshu" && accessToken)
      browserUrl.searchParams.set("xsec_token", accessToken);
    const result = await this.agent.run(
      platform,
      taskId,
      config,
      materialCollectionInstruction(url, includeReferences, browserUrl.href),
      signal,
      "collect",
      undefined,
      undefined,
      undefined,
      attemptId,
      { url, browserUrl: browserUrl.href, includeReferences },
    );
    const main = result.output.materials[0];
    if (main.role !== "main" || main.url !== url)
      throw new Error("Main material identity changed");
    const mainPage = result.navigations.get(browserUrl.href) ?? browserUrl.href;
    const verifiedVideo = [...result.captureData.values()].find(
      (capture: BrowserCapture) =>
        capture.evidence &&
        "video" in capture.evidence &&
        videoMatchesUrl(capture.evidence.video, url) &&
        videoMatchesUrl(capture.evidence.video, mainPage),
    );
    if (
      (platform === "youtube" ||
        platform === "reddit" ||
        platform === "bilibili") &&
      (videoIdentity(mainPage)?.sourceKey ?? redditPost(mainPage)?.key) !==
        (videoIdentity(url)?.sourceKey ?? redditPost(url)?.key) &&
      !verifiedVideo
    )
      throw new Error("Original source identity changed");
    const provenance = new Set<string>([
      ...(main.sourceCaptureIds ?? []),
      ...(result.output.authorCaptureIds ?? []),
    ]);
    const mainAuthor = (main.sourceCaptureIds ?? [])
      .map((id: string) => result.captureData.get(id))
      .filter(
        (c: BrowserCapture | undefined) => c && samePage(c.pageUrl, mainPage),
      )
      .map(authorProfile)
      .find(Boolean);
    const seen = new Set<string>();
    const resolved = new Set<string>();
    const materials: ReadingMaterial[] = [];
    for (const item of result.output.materials) {
      if (!webUrlSchema.safeParse(item.url).success || seen.has(item.url))
        continue;
      if (item !== main) {
        const citing = result.captureData.get(item.citedFromCaptureId);
        if (
          !citing ||
          !samePage(citing.pageUrl, mainPage) ||
          !includeReferences ||
          (!provenance.has(item.citedFromCaptureId) &&
            !(mainAuthor && authorProfile(citing) === mainAuthor)) ||
          !citing?.links.some(
            (link) =>
              link.url === item.url ||
              result.navigations.get(link.url) === item.url,
          )
        )
          continue;
      }
      const finalUrl =
        item === main
          ? mainPage
          : (result.navigations.get(item.url) ?? item.url);
      const diagnostic =
        result.sourceDiagnostics?.get(item.url) ??
        result.sourceDiagnostics?.get(finalUrl) ??
        [...(result.sourceDiagnostics ?? [])].find(([address]) =>
          samePage(address, finalUrl),
        )?.[1];
      if (resolved.has(finalUrl)) continue;
      resolved.add(finalUrl);
      seen.add(item.url);
      const material: ReadingMaterial = {
        id: item === main ? "main" : `ref-${materials.length}`,
        role: item === main ? "main" : "reference",
        url: item.url,
        title: String(item.title ?? item.url).slice(0, 500),
        chunks: [],
        summary: "",
        state: "pending",
      };
      const ids: string[] = item.sourceCaptureIds ?? [];
      const captures = ids
        .map((id) => result.captureData.get(id))
        .filter(
          (capture): capture is BrowserCapture =>
            !!capture &&
            (samePage(capture.pageUrl, finalUrl) ||
              (!!capture.evidence &&
                "video" in capture.evidence &&
                videoMatchesUrl(capture.evidence.video, finalUrl))),
        );
      if (!captures.length) {
        material.state = item.error === "pending" ? "pending" : "failed";
        if (item.error !== "pending")
          material.diagnostic =
            diagnostic ?? readingDiagnostic("capture_incomplete", "source");
        material.issue =
          item.error === "pending"
            ? undefined
            : "来源正文尚未获取；可打开原链接或重试";
      } else {
        const markdown = captures
          .map((capture) => capture.markdown)
          .join("\n\n");
        const images = [
          ...new Map<string, { url: string; alt: string }>(
            captures
              .flatMap((c) => c.images)
              .filter((image) => imageUrlSchema.safeParse(image.url).success)
              .map((image) => [image.url, image] as const),
          ).values(),
        ].slice(0, 100);
        const storedImages = [];
        for (const [index, image] of images.entries()) {
          if (signal.aborted) throw new Error("Cancelled");
          let cachedUrl: string | undefined;
          if (this.browser && this.imageRoot) {
            try {
              const { cacheMaterialImage } = await import("./material-images");
              const context = await this.browser.context(platform);
              cachedUrl = await cacheMaterialImage(
                context,
                this.imageRoot,
                image.url,
                this.browser.userAgent(context),
              );
            } catch {}
          }
          storedImages.push({
            imageId: `image-${index + 1}`,
            url: image.url,
            alt: image.alt.slice(0, 1000),
            ...(cachedUrl ? { cachedUrl } : {}),
          });
        }
        const resolvedVideo = videoIdentity(finalUrl);
        const xhsSource = resolvedVideo?.platform === "xiaohongshu";
        const sourceUrl = item.url;
        const submittedVideo = videoIdentity(sourceUrl);
        const bilibiliShare =
          resolvedVideo?.platform === "bilibili" &&
          bilibiliShortUrlSchema.safeParse(sourceUrl).success;
        const savedVideo =
          submittedVideo ??
          (xhsSource || bilibiliShare ? resolvedVideo : undefined);
        const readerCoverage = captures.find(
          (c) => c.readerCoverage,
        )?.readerCoverage;
        const evidence = captures.find((c) => c.evidence)?.evidence;
        if (
          this.imageRoot &&
          !evidence &&
          readingSkillFor(finalUrl) === "xiaohongshu-reading" &&
          !captures.some((c) => c.sourceReader)
        ) {
          await readNoteImages(this.imageRoot, storedImages, signal);
        }
        material.source = sourceSchema.parse({
          sourceUrl,
          readingSkill: readingSkillFor(finalUrl),
          ...(bilibiliShare || (xhsSource && !submittedVideo)
            ? { resolvedSourceUrl: finalUrl }
            : {}),
          platform:
            xhsSource || bilibiliShare
              ? resolvedVideo.platform
              : item === main
                ? platform
                : sourcePlatform(item.url),
          title: material.title,
          sourceIdentity: String(item.sourceIdentity ?? material.title).slice(
            0,
            300,
          ),
          ...(savedVideo &&
          (resolvedVideo?.platform === "bilibili" ||
            captures.some(
              (capture: BrowserCapture) =>
                capture.evidence && "video" in capture.evidence,
            ))
            ? {
                sourceKey: savedVideo.sourceKey,
              }
            : sourcePlatform(finalUrl) === "youtube" ||
                sourcePlatform(finalUrl) === "reddit"
              ? {
                  sourceKey: canonicalPost(
                    sourcePlatform(finalUrl) as "youtube" | "reddit",
                    finalUrl,
                  )?.key,
                }
              : {}),
          fetchedAt: new Date().toISOString(),
          markdown,
          contentBlocks: Array.from(
            { length: Math.ceil(markdown.length / 300000) },
            (_, i) => ({
              type: "text",
              text: markdown.slice(i * 300000, (i + 1) * 300000),
            }),
          ),
          images: storedImages,
          completeness:
            readerCoverage?.completeness ??
            (["complete", "partial", "unknown"].includes(item.completeness)
              ? item.completeness
              : "unknown"),
          ...(evidence ? { evidence } : {}),
          completenessNote: String(
            readerCoverage?.note ??
              item.completenessNote ??
              "Captured readable page body",
          ).slice(0, 1500),
        });
      }
      const readerDiagnostic = captures.find(
        (capture: BrowserCapture) => capture.readerDiagnostic,
      )?.readerDiagnostic;
      if (
        readerDiagnostic ||
        (material.source?.completeness !== "complete" &&
          !captures.some(
            (capture: BrowserCapture) =>
              capture.evidence || capture.sourceReader,
          ))
      )
        material.diagnostic ??= readerDiagnostic ?? diagnostic;
      materials.push(material);
    }
    readingMaterialsSchema.parse(materials);
    await onProgress?.(structuredClone(materials));
    if (includeReferences)
      for (const material of materials.slice(1)) {
        if (signal.aborted) throw new Error("Cancelled");
        if (material.source) continue;
        try {
          const collected = await this.collect(
            taskId,
            material.url,
            config,
            signal,
            false,
            undefined,
            undefined,
            attemptId,
          );
          material.source = collected[0].source;
          material.title = collected[0].title;
          material.state = material.source ? "pending" : "failed";
          material.issue = collected[0].issue;
          material.diagnostic = collected[0].diagnostic;
        } catch (error) {
          if (signal.aborted) throw new Error("Cancelled");
          material.state = "failed";
          material.issue = "来源读取未完成；主内容与其他材料已保存，可重试";
          material.diagnostic = diagnoseReadingError(error, "source");
        }
        await onProgress?.(structuredClone(materials), material.id);
      }
    return readingMaterialsSchema.parse(materials);
  }
  async search(
    section: SearchSection,
    config: ModelExecutionConfig,
    signal: AbortSignal,
    taskId = section.sectionId,
    onProgress?: (progress: SearchProgress) => Promise<void>,
  ) {
    const result = await this.agent.run(
      section.platform,
      taskId,
      config,
      platformSearchInstruction(
        section.platform,
        section.prompt,
        section.checkpoint,
        section.routeId,
      ),
      signal,
      "search",
      onProgress,
      section.checkpoint && section.checkpoint.state !== "prepared"
        ? {
            prompt: section.platformPrompt || section.prompt,
            conversationUrl: section.checkpoint.conversationUrl,
          }
        : undefined,
      section.routeId,
    );
    if (
      typeof result.output.rawReply !== "string" ||
      !result.output.rawReply.trim() ||
      !result.captures.includes(result.output.rawReply)
    )
      throw new Error("Reply did not match captured source");
    const { platform } = section;
    const { output, sourceOpened, sourceFailures, readableSources } = result;
    const xhs = platform === "xiaohongshu";
    const capture = (id: string) =>
      result.sourceCaptures.has(id) ? result.captureData.get(id) : undefined;
    const sources = [...result.sourceCaptures].map(capture).filter((s) => !!s);
    type Link = BrowserCapture["links"][number];
    type Post = NonNullable<ReturnType<typeof canonicalPost>>;
    type Address = { url: string; source?: BrowserCapture; link?: Link };
    const addresses = new Map<string, Address>();
    const openedCards = new Map<string, BrowserCapture>();
    const failures = new Map<string, string>();
    const postAt = (url: string) => canonicalPost(platform, url);

    // A card opened from the sources panel takes precedence over a card link.
    // A verified, readable note is the only fallback for a bare inline URL.
    if (xhs) {
      const card = (source: BrowserCapture, url: string, link?: Link) => {
        const post = postAt(url);
        if (!post || addresses.has(post.key) || sourceFailures.has(url)) return;
        if (new URL(url).searchParams.get("xsec_token"))
          addresses.set(post.key, { url, source, link });
      };
      for (const [url, ids] of sourceOpened) {
        const source = [...ids]
          .map(capture)
          .find((s) => s?.sourceKind === "source_panel");
        if (!source) continue;
        openedCards.set(url, source);
        card(source, url);
      }
      for (const source of sources)
        if (source.sourceKind === "source_panel")
          for (const link of source.links) card(source, link.url, link);
      for (const [key, url] of readableSources)
        if (!addresses.has(key) && !sourceFailures.has(url))
          addresses.set(key, { url });
      for (const [url, error] of sourceFailures) {
        const post = postAt(url);
        if (post && !failures.has(post.key)) failures.set(post.key, error);
      }
    }

    const candidates: SearchSection["candidates"] = [];
    const seen = new Set<string>();
    let excluded = false;
    let unverified = false;
    let sourceFailure: string | undefined;
    const admit = (
      post: Post,
      source: BrowserCapture,
      link?: Link,
      claim?: { title?: string; description?: string; publishedAt?: string },
    ) => {
      if (seen.has(post.key)) return true;
      const address = addresses.get(post.key);
      if (xhs && !address) {
        sourceFailure ??= failures.get(post.key);
        return false;
      }
      seen.add(post.key);
      const url = address?.url ?? post.url;
      const text = (address?.source ?? source).text;
      const requested =
        typeof claim?.title === "string" ? claim.title.trim() : "";
      const title =
        requested && text.includes(requested)
          ? requested
          : (address?.link ?? link)?.title?.trim() || url;
      const date = claim?.publishedAt;
      candidates.push({
        candidateId: randomUUID(),
        postKey: post.key,
        url,
        title: title.slice(0, 1000),
        description: String(claim?.description ?? "").slice(0, 5000),
        ...(typeof date === "string" && text.includes(date)
          ? { publishedAt: date.slice(0, 120) }
          : {}),
      });
      return true;
    };

    for (const item of Array.isArray(output.candidates)
      ? output.candidates
      : []) {
      const post = postAt(item?.url);
      const source = capture(item?.sourceCaptureId);
      const link = source?.links.find(
        (link) =>
          link.url === item.url ||
          result.navigations.get(link.url) === item.url ||
          (post && postAt(link.url)?.key === post.key),
      );
      const opened = sourceOpened.get(item?.url)?.has(item?.sourceCaptureId);
      if (!post || !source || (!link && !opened)) {
        excluded = true;
        continue;
      }
      // Redirects may cross post identities. Keep the observed locator only
      // when it belongs to this post (e.g. a YouTube timestamp).
      const original = link && postAt(link.url);
      if (
        !admit(original?.key === post.key ? original : post, source, link, item)
      ) {
        unverified = true;
        excluded = true;
      }
    }

    const requestedState = output.citationState;
    const recover = () => requestedState === "failed" || !candidates.length;
    if (recover())
      for (const source of sources)
        for (const link of source.links) {
          const post = postAt(link.url);
          if (post) admit(post, source, link);
        }
    if (recover())
      for (const [url, source] of openedCards) {
        const post = postAt(url);
        if (post && addresses.has(post.key))
          admit(post, source, undefined, { title: result.observed.get(url) });
      }
    const sourceIds: string[] = Array.isArray(output.sourceCaptureIds)
      ? output.sourceCaptureIds
      : [];
    const capturedSources = sourceIds.map(capture).filter((s) => !!s);
    const observedPosts = capturedSources.some((s) =>
      s.links.some((link) => postAt(link.url)),
    );
    const citationState =
      requestedState === "completed" && candidates.length && !unverified
        ? "completed"
        : requestedState === "empty" &&
            output.citationsPending === false &&
            capturedSources.length &&
            !observedPosts &&
            !candidates.length
          ? "empty"
          : "failed";
    if (
      typeof output.platformPrompt !== "string" ||
      !result.fills.includes(output.platformPrompt)
    )
      throw new Error("Search question must match browser input");
    return {
      rawReply: output.rawReply,
      candidates,
      platformPrompt: output.platformPrompt,
      citationExtraction: {
        state: citationState,
        ...(citationState === "failed"
          ? {
              error: String(
                sourceFailure ??
                  (unverified
                    ? "source_unverified: 小红书原帖地址尚未核验"
                    : (output.error ?? "browser_interaction_failed")),
              ),
            }
          : {}),
      } as NonNullable<SearchSection["citationExtraction"]>,
      warnings: excluded ? ["部分链接未通过来源校验，已从帖子列表中排除"] : [],
    };
  }
}
