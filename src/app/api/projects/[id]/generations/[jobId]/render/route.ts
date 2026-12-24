import { ObjectId } from "mongodb";
import { headers } from "next/headers";
import { auth } from "@/auth/server";
import { getOwnedProject } from "@/domain/project";
import { getDb } from "@/db/mongo";
import { getPrivateObjectBytes, getPrivateObjectUrl, putPrivateObject, deletePrivateObject } from "@/storage/r2";
import { renderExplainer } from "@/pipeline/remotion-renderer";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

const cuesSchema = z.array(z.object({ text: z.string().min(1).max(200), start: z.number().finite().nonnegative(), end: z.number().finite().nonnegative() })).min(1).max(2_000);
const scenesSchema = z.array(z.object({ title: z.string().min(2).max(70), narration: z.string().min(15).max(700), visual: z.string().min(8).max(300) })).min(4).max(8);

function storageConfigured() {
  return Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);
}

function filename(title: string) {
  const stem = title.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "clairovid-explainer";
  return `${stem}.mp4`;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string; jobId: string }> }) {
  const user = (await auth.api.getSession({ headers: await headers() }))?.user;
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const requestBody = await request.json().catch(() => ({}));
  const renderOptions = z.object({ quality: z.enum(["720p", "1080p"]).default("1080p"), regenerate: z.boolean().default(false) }).safeParse(requestBody);
  if (!renderOptions.success) return Response.json({ error: "Choose 720p or 1080p video quality." }, { status: 422 });
  const { quality, regenerate } = renderOptions.data;
  const { id, jobId: rawJobId } = await params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
  if (!ObjectId.isValid(rawJobId)) return Response.json({ error: "Generation job not found." }, { status: 404 });
  if (!storageConfigured()) return Response.json({ error: "Private media storage is required to render and save an MP4." }, { status: 503 });

  const jobId = new ObjectId(rawJobId);
  const db = await getDb();
  const job = await db.collection("jobs").findOne({ _id: jobId, ownerId: user.id, projectId: project._id, type: "generation" });
  if (!job) return Response.json({ error: "Generation job not found." }, { status: 404 });

  const silentVideo = job.mode === "silent_video";
  const existingVideo = job.videoAssetId instanceof ObjectId
    ? await db.collection("assets").findOne({ _id: job.videoAssetId, ownerId: user.id, projectId: project._id, jobId, kind: "video", state: "ready" })
    : null;
  if (job.state === "complete" && job.videoAssetId instanceof ObjectId) {
    if (existingVideo && typeof existingVideo.objectKey === "string" && (existingVideo.quality ?? "1080p") === quality && !regenerate) {
      const [videoUrl, downloadUrl] = await Promise.all([
        getPrivateObjectUrl(existingVideo.objectKey, "inline"),
        getPrivateObjectUrl(existingVideo.objectKey, "attachment", filename(project.title)),
      ]);
      return Response.json({ jobId: jobId.toHexString(), state: "complete", videoUrl, downloadUrl, durationSeconds: existingVideo.durationSeconds, quality }, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  if (job.state === "running") return Response.json({ error: "This video is already rendering. Wait for it to finish before retrying." }, { status: 409 });
  const canRender = (job.state === "partial" && job.stage === "render") || (job.state === "complete" && job.stage === "review" && Boolean(existingVideo));
  if (!canRender || (!silentVideo && !(job.assetId instanceof ObjectId)) || !(job.storyboardId instanceof ObjectId)) {
    return Response.json({ error: "Prepare an approved storyboard and its captions before rendering the video." }, { status: 409 });
  }

  const [storyboard, audioAsset] = await Promise.all([
    db.collection("storyboards").findOne({ _id: job.storyboardId, ownerId: user.id, projectId: project._id, reviewState: "approved" }),
    silentVideo ? Promise.resolve(null) : db.collection("assets").findOne({ _id: job.assetId, ownerId: user.id, projectId: project._id, jobId, kind: "narration", state: "ready" }),
  ]);
  const scenes = scenesSchema.safeParse(storyboard?.content?.scenes);
  const cues = cuesSchema.safeParse(job.captionCues);
  if (!storyboard || !scenes.success || !cues.success || (!silentVideo && (!audioAsset || typeof audioAsset.objectKey !== "string"))) {
    return Response.json({ error: "The approved storyboard, narration, or timed captions are incomplete. Keep the storyboard approved and retry after restoring the saved assets." }, { status: 503 });
  }
  if (audioAsset && audioAsset.contentType !== "audio/mpeg" && audioAsset.contentType !== "audio/wav") {
    return Response.json({ error: "Saved narration uses an unsupported audio format. Retry narration generation." }, { status: 503 });
  }
  let renderScenes = scenes.data;
  if (silentVideo) {
    const sceneImageIds = Array.isArray(job.sceneImageAssetIds) ? job.sceneImageAssetIds.filter((assetId): assetId is ObjectId => assetId instanceof ObjectId) : [];
    if (sceneImageIds.length !== scenes.data.length) return Response.json({ error: "OpenAI scene artwork is incomplete. Prepare the silent video again." }, { status: 503 });
    const imageAssets = await db.collection("assets").find({ _id: { $in: sceneImageIds }, ownerId: user.id, projectId: project._id, jobId, kind: "scene_image", state: "ready", contentType: "image/jpeg" }).toArray();
    if (imageAssets.length !== scenes.data.length || imageAssets.some(asset => typeof asset.objectKey !== "string" || typeof asset.sceneIndex !== "number")) {
      return Response.json({ error: "Saved OpenAI scene artwork is incomplete. Prepare the silent video again." }, { status: 503 });
    }
    try {
      const orderedAssets = imageAssets.sort((first, second) => first.sceneIndex - second.sceneIndex);
      const sceneImages = await Promise.all(orderedAssets.map(async asset => `data:image/jpeg;base64,${(await getPrivateObjectBytes(asset.objectKey)).toString("base64")}`));
      renderScenes = scenes.data.map((scene, index) => ({ ...scene, imageSrc: sceneImages[index] }));
    } catch {
      return Response.json({ error: "Private scene artwork could not be loaded. Your storyboard and images are saved; retry shortly." }, { status: 503 });
    }
  }

  const claim = await db.collection("jobs").updateOne(
    { _id: jobId, ownerId: user.id, projectId: project._id, state: job.state, stage: job.stage },
    { $set: { state: "running", stage: "render", progress: { stage: `Rendering ${quality} vertical MP4`, completed: 0, total: 1 }, renderStartedAt: new Date(), updatedAt: new Date() } },
  );
  if (!claim.modifiedCount) return Response.json({ error: "This video job changed. Refresh the video page and try again." }, { status: 409 });

  let videoKey: string | undefined;
  let videoAssetId: ObjectId | undefined;
  try {
    const audio = audioAsset ? await getPrivateObjectBytes(audioAsset.objectKey) : undefined;
    const rendered = await renderExplainer({
      title: storyboard.content.title,
      learningObjective: storyboard.content.learningObjective,
      scenes: renderScenes,
      cues: cues.data,
      quality,
      ...(audio ? { audio, audioContentType: audioAsset?.contentType as "audio/mpeg" | "audio/wav" } : {}),
    });
    videoKey = `owners/${user.id}/projects/${project._id.toHexString()}/jobs/${jobId.toHexString()}/video-${rendered.sha256}.mp4`;
    videoAssetId = new ObjectId();
    await putPrivateObject(videoKey, rendered.video, "video/mp4");
    const [videoUrl, downloadUrl] = await Promise.all([
      getPrivateObjectUrl(videoKey, "inline"),
      getPrivateObjectUrl(videoKey, "attachment", filename(project.title)),
    ]);
    await db.collection("assets").insertOne({
      _id: videoAssetId,
      ownerId: user.id,
      projectId: project._id,
      jobId,
      kind: "video",
      objectKey: videoKey,
      sha256: rendered.sha256,
      bytes: rendered.video.length,
      contentType: "video/mp4",
      durationSeconds: rendered.durationSeconds,
      quality,
      width: quality === "720p" ? 720 : 1080,
      height: quality === "720p" ? 1280 : 1920,
      fps: 30,
      hasAudio: !silentVideo,
      mode: silentVideo ? "silent_video" : "narrated_video",
      state: "ready",
      createdAt: new Date(),
    });
    await db.collection("jobs").updateOne({ _id: jobId, ownerId: user.id, state: "running", stage: "render" }, { $set: {
      state: "complete",
      stage: "review",
      progress: { stage: "Video ready for review", completed: 1, total: 1 },
      videoAssetId,
      durationSeconds: rendered.durationSeconds,
      completedAt: new Date(),
      updatedAt: new Date(),
    }, $unset: { renderError: "", renderStartedAt: "" } });
    return Response.json({ jobId: jobId.toHexString(), state: "complete", videoUrl, downloadUrl, durationSeconds: rendered.durationSeconds, quality }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (videoAssetId) await db.collection("assets").deleteOne({ _id: videoAssetId, ownerId: user.id, projectId: project._id, jobId }).catch(() => undefined);
    if (videoKey) await deletePrivateObject(videoKey).catch(() => undefined);
    const isDurationIssue = error instanceof Error && error.message.startsWith("Estimated video duration is ");
    const savedAssets = silentVideo ? "Your approved storyboard and estimated captions are safe; retry rendering." : "Your saved narration and captions are safe; retry rendering.";
    await db.collection("jobs").updateOne({ _id: jobId, ownerId: user.id, state: "running", stage: "render" }, { $set: {
      state: "partial",
      stage: "render",
      renderError: isDurationIssue ? error.message : `Video rendering failed. ${savedAssets}`,
      progress: { stage: "Video render needs a retry", completed: 0, total: 1 },
      updatedAt: new Date(),
    }, $unset: { renderStartedAt: "" } });
    if (!isDurationIssue) console.error("Video render failed.", { jobId: jobId.toHexString(), error });
    return Response.json({ error: isDurationIssue ? error.message : `Video rendering failed. ${savedAssets}` }, { status: isDurationIssue ? 422 : 503 });
  }
}
