import { ObjectId } from "mongodb";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/auth/server";
import { getOwnedProject } from "@/domain/project";
import { getDb } from "@/db/mongo";
import { getPrivateObjectUrl } from "@/storage/r2";

export const runtime = "nodejs";

const cueSchema = z.object({ text: z.string().min(1).max(200), start: z.number().finite().nonnegative(), end: z.number().finite().nonnegative() });

function privateStorageConfigured() {
  return Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = (await auth.api.getSession({ headers: await headers() }))?.user;
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });

  const project = await getOwnedProject(user.id, (await params).id);
  if (!project) return Response.json({ error: "Project not found." }, { status: 404 });

  const storyboardId = new URL(request.url).searchParams.get("storyboardId");
  if (!storyboardId || !ObjectId.isValid(storyboardId)) return Response.json({ error: "Choose a valid storyboard." }, { status: 422 });

  if (!privateStorageConfigured()) {
    return Response.json({ available: false, previewOnly: true, notice: "This development preview is temporary and cannot be restored after leaving the page. Configure private R2 storage to keep narration and captions." }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const db = await getDb();
  const job = await db.collection("jobs").findOne({
    ownerId: user.id,
    projectId: project._id,
    storyboardId: new ObjectId(storyboardId),
    type: "generation",
    state: { $in: ["partial", "running", "complete"] },
    stage: { $in: ["render", "review"] },
    developmentPreviewOnly: { $ne: true },
  }, { sort: { updatedAt: -1 } });
  if (!job) {
    return Response.json({ available: false, previewOnly: false }, { headers: { "Cache-Control": "private, no-store" } });
  }

  let recoveredStaleRender = false;
  const renderStartedAt = job.renderStartedAt instanceof Date ? job.renderStartedAt : null;
  const staleRenderBefore = new Date(Date.now() - 10 * 60 * 1000);
  if (job.mode === "silent_video" && job.state === "running" && job.stage === "render" && renderStartedAt && renderStartedAt < staleRenderBefore) {
    const recovered = await db.collection("jobs").updateOne(
      { _id: job._id, ownerId: user.id, projectId: project._id, state: "running", stage: "render", renderStartedAt },
      { $set: { state: "partial", progress: { stage: "Previous render stopped; ready to retry", completed: 0, total: 1 }, renderError: "The previous render process stopped. Your storyboard and saved scene images are safe; retry rendering.", updatedAt: new Date() }, $unset: { renderStartedAt: "" } },
    );
    recoveredStaleRender = recovered.modifiedCount > 0;
    if (recoveredStaleRender) job.state = "partial";
  }

  if (job.mode === "silent_video") {
    const cues = z.array(cueSchema).max(2_000).safeParse(job.captionCues);
    if (!(job.captionAssetId instanceof ObjectId) || !cues.success || cues.data.length === 0) {
      return Response.json({ error: "The saved silent-video captions are incomplete. Prepare the silent video again." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
    const [captionAsset, videoAsset] = await Promise.all([
      db.collection("assets").findOne({ _id: job.captionAssetId, ownerId: user.id, projectId: project._id, jobId: job._id, kind: "captions", state: "ready" }),
      job.videoAssetId instanceof ObjectId ? db.collection("assets").findOne({ _id: job.videoAssetId, ownerId: user.id, projectId: project._id, jobId: job._id, kind: "video", state: "ready" }) : Promise.resolve(null),
    ]);
    if (!captionAsset) return Response.json({ error: "Saved silent-video captions are unavailable." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    try {
      const videoUrl = videoAsset && typeof videoAsset.objectKey === "string" ? await getPrivateObjectUrl(videoAsset.objectKey, "inline") : null;
      const downloadUrl = videoAsset && typeof videoAsset.objectKey === "string" ? await getPrivateObjectUrl(videoAsset.objectKey, "attachment", `${project.title.replace(/[^\p{L}\p{N}-]+/gu, "-").slice(0, 60) || "clairovid-explainer"}.mp4`) : null;
      return Response.json({ available: true, jobId: job._id.toHexString(), mode: "silent_video", audioUrl: null, cues: cues.data, videoUrl, downloadUrl, durationSeconds: videoAsset?.durationSeconds ?? null, quality: videoAsset?.quality ?? "1080p", rendering: job.state === "running", previewOnly: false, notice: videoAsset ? "Silent MP4 saved privately. Caption timings are estimated from the storyboard text." : recoveredStaleRender ? "The previous render stopped. Your saved storyboard and images are safe; render the silent MP4 again." : "Storyboard and estimated captions are saved privately. Render the silent MP4 when ready." }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return Response.json({ error: "Private silent-video storage is temporarily unavailable. Your storyboard remains safe." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
  }

  if (!(job.assetId instanceof ObjectId) || !(job.captionAssetId instanceof ObjectId)) {
    return Response.json({ available: false, previewOnly: false }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const [audioAsset, captionAsset, videoAsset] = await Promise.all([
    db.collection("assets").findOne({ _id: job.assetId, ownerId: user.id, projectId: project._id, jobId: job._id, kind: "narration", state: "ready" }),
    db.collection("assets").findOne({ _id: job.captionAssetId, ownerId: user.id, projectId: project._id, jobId: job._id, kind: "captions", state: "ready" }),
    job.videoAssetId instanceof ObjectId ? db.collection("assets").findOne({ _id: job.videoAssetId, ownerId: user.id, projectId: project._id, jobId: job._id, kind: "video", state: "ready" }) : Promise.resolve(null),
  ]);
  const cues = z.array(cueSchema).max(2_000).safeParse(job.captionCues);
  if (!audioAsset || typeof audioAsset.objectKey !== "string" || !captionAsset || !cues.success || cues.data.length === 0) {
    return Response.json({ error: "The saved narration or caption data is incomplete. Retry narration generation." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  try {
    const audioUrl = await getPrivateObjectUrl(audioAsset.objectKey);
    const videoUrl = videoAsset && typeof videoAsset.objectKey === "string" ? await getPrivateObjectUrl(videoAsset.objectKey, "inline") : null;
    const downloadUrl = videoAsset && typeof videoAsset.objectKey === "string" ? await getPrivateObjectUrl(videoAsset.objectKey, "attachment", `${project.title.replace(/[^\p{L}\p{N}-]+/gu, "-").slice(0, 60) || "clairovid-explainer"}.mp4`) : null;
    return Response.json({
      available: true,
      jobId: job._id.toHexString(),
      audioUrl,
      cues: cues.data,
      videoUrl,
      downloadUrl,
      durationSeconds: videoAsset?.durationSeconds ?? null,
      quality: videoAsset?.quality ?? "1080p",
      previewOnly: false,
      notice: videoAsset ? "Your MP4, narration, and timed captions are saved privately." : "Narration and timed captions are saved privately. Render an MP4 when you are ready.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Private narration storage is temporarily unavailable. Your storyboard remains safe; retry loading this preview shortly." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
