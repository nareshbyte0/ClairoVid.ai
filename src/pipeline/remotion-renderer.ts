import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { WordCue } from "./captions";
import type { ExplainerProps } from "@/remotion/explainer";

const fps = 30;
let bundlePromise: Promise<string> | undefined;

function findBrowserExecutable() {
  if (process.env.REMOTION_BROWSER_EXECUTABLE) return process.env.REMOTION_BROWSER_EXECUTABLE;
  if (process.platform !== "win32") return undefined;
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter((root): root is string => Boolean(root));
  return roots.map(root => path.join(root, "Google/Chrome/Application/chrome.exe")).find(existsSync);
}

async function getBundle() {
  bundlePromise ??= bundle(path.resolve(process.cwd(), "src/remotion/index.tsx"), () => undefined);
  try { return await bundlePromise; }
  catch (error) { bundlePromise = undefined; throw error; }
}

export async function renderExplainer(input: Omit<ExplainerProps, "audioSrc" | "durationInFrames"> & { audio?: Uint8Array; audioContentType?: "audio/mpeg" | "audio/wav"; cues: WordCue[]; quality?: "720p" | "1080p" }) {
  const lastCueEnd = Math.max(0, ...input.cues.map(cue => cue.end));
  const durationInFrames = Math.ceil(lastCueEnd * fps) + 8;
  const durationSeconds = durationInFrames / fps;
  if (durationSeconds < 30 || durationSeconds > 90) {
    throw new Error(`Estimated video duration is ${durationSeconds.toFixed(1)} seconds. Videos must be 30–90 seconds; revise the storyboard before rendering.`);
  }
  if (input.audio && (!input.audio.byteLength || input.audio.byteLength > 80 * 1024 * 1024)) throw new Error("Narration audio is empty or larger than the V1 render limit.");
  if (!input.scenes.length || input.scenes.length > 8 || !input.cues.length) throw new Error("The approved storyboard or timed captions are incomplete.");

  const directory = await mkdtemp(path.join(os.tmpdir(), "clairovid-render-"));
  const outputLocation = path.join(directory, "explainer.mp4");
  const audioDataUrl = input.audio ? `data:${input.audioContentType || "audio/mpeg"};base64,${Buffer.from(input.audio).toString("base64")}` : undefined;
  const inputProps: ExplainerProps = {
    title: input.title,
    learningObjective: input.learningObjective,
    scenes: input.scenes,
    cues: input.cues,
    ...(audioDataUrl ? { audioSrc: audioDataUrl } : {}),
    durationInFrames,
  };
  const quality = input.quality ?? "1080p";

  try {
    const serveUrl = await getBundle();
    const browserExecutable = findBrowserExecutable();
    const composition = await selectComposition({ serveUrl, id: "ClairoVidExplainer", inputProps, ...(browserExecutable ? { browserExecutable } : {}) });
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation,
      inputProps,
      concurrency: 2,
      scale: quality === "720p" ? 2 / 3 : 1,
      ...(browserExecutable ? { browserExecutable } : {}),
      onProgress: () => undefined,
    });
    const video = await readFile(outputLocation);
    if (video.length < 100_000 || video.length > 500 * 1024 * 1024) throw new Error("The MP4 output failed size validation.");
    return { video, durationSeconds, sha256: createHash("sha256").update(video).digest("hex") };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
