import { ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/auth/server";
import { getOwnedProject } from "@/domain/project";
import { getDb } from "@/db/mongo";
import { estimateSceneWordCues, wordCuesToVtt } from "@/pipeline/captions";
import { deletePrivateObject, putPrivateObject } from "@/storage/r2";
import { generateStoryboardSceneImage, OpenAIImageError } from "@/providers/openai-images";

export const runtime = "nodejs";
export const maxDuration = 300;

const scenesSchema = z.array(z.object({ title: z.string().min(2).max(70), narration: z.string().min(15).max(700), visual: z.string().min(8).max(300) })).min(4).max(8);

function storageConfigured() {
  return Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = (await auth.api.getSession({ headers: await headers() }))?.user;
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const project = await getOwnedProject(user.id, (await params).id);
  if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
  if (!storageConfigured()) return Response.json({ error: "Private R2 storage is required to save a silent MP4 and its captions. No AI provider was called." }, { status: 503 });

  const body = await request.json().catch(() => null);
  if (typeof body?.storyboardId !== "string" || !ObjectId.isValid(body.storyboardId)) return Response.json({ error: "Choose an approved storyboard." }, { status: 422 });
  const db = await getDb();
  const storyboard = await db.collection("storyboards").findOne({ _id: new ObjectId(body.storyboardId), ownerId: user.id, projectId: project._id, reviewState: "approved" });
  const scenes = scenesSchema.safeParse(storyboard?.content?.scenes);
  if (!storyboard || !scenes.success) return Response.json({ error: "Approve a complete storyboard before generating its silent video." }, { status: 422 });

  const cues = estimateSceneWordCues(scenes.data);
  if (!cues.length || cues.length > 2_000) return Response.json({ error: "The storyboard did not produce usable caption timings." }, { status: 422 });
  const jobId = new ObjectId();
  const generatedKeys: string[] = [];
  try {
    const images: { image: Buffer; sha256: string; model: string }[] = [];
    for (let offset = 0; offset < scenes.data.length; offset += 2) {
      const pair = await Promise.all(scenes.data.slice(offset, offset + 2).map((scene, pairIndex) => generateStoryboardSceneImage({
        ownerId: user.id,
        title: storyboard.content.title,
        learningObjective: storyboard.content.learningObjective,
        scene,
        index: offset + pairIndex,
      })));
      images.push(...pair);
    }
    const captionAssetId = new ObjectId();
    const captionKey = `owners/${user.id}/projects/${project._id.toHexString()}/jobs/${jobId.toHexString()}/captions-${randomUUID()}.vtt`;
    generatedKeys.push(captionKey);
    const now = new Date();
    const imageAssets = images.map((entry, index) => ({ _id: new ObjectId(), ownerId: user.id, projectId: project._id, jobId, kind: "scene_image", sceneIndex: index, objectKey: `owners/${user.id}/projects/${project._id.toHexString()}/jobs/${jobId.toHexString()}/scene-${index + 1}-${entry.sha256}.jpg`, sha256: entry.sha256, bytes: entry.image.length, contentType: "image/jpeg", state: "ready", model: entry.model, createdAt: now }));
    for (let index = 0; index < images.length; index++) {
      generatedKeys.push(imageAssets[index].objectKey);
      await putPrivateObject(imageAssets[index].objectKey, images[index].image, "image/jpeg");
    }
    await putPrivateObject(captionKey, new TextEncoder().encode(wordCuesToVtt(cues)), "text/vtt; charset=utf-8");
    await db.collection("assets").insertMany([{ _id: captionAssetId, ownerId: user.id, projectId: project._id, jobId, kind: "captions", objectKey: captionKey, contentType: "text/vtt; charset=utf-8", state: "ready", cueCount: cues.length, timing: "estimated_from_text", createdAt: now }, ...imageAssets]);
    await db.collection("jobs").insertOne({ _id: jobId, ownerId: user.id, projectId: project._id, storyboardId: storyboard._id, captionAssetId, sceneImageAssetIds: imageAssets.map(asset => asset._id), captionCues: cues, mode: "silent_video", type: "generation", state: "partial", stage: "render", progress: { stage: "OpenAI scene images and estimated captions ready", completed: 1, total: 1 }, createdAt: now, updatedAt: now });
  } catch (error) {
    await db.collection("assets").deleteMany({ ownerId: user.id, projectId: project._id, jobId }).catch(() => undefined);
    await Promise.allSettled(generatedKeys.map(key => deletePrivateObject(key)));
    const message = error instanceof OpenAIImageError ? error.message : "Could not save the generated scene images or estimated captions. The storyboard remains safe; retry this step.";
    const status = error instanceof OpenAIImageError && error.status === 429 ? 429 : error instanceof OpenAIImageError && error.status === 401 ? 502 : 503;
    return Response.json({ error: message }, { status });
  }
  return Response.json({ jobId: jobId.toHexString(), mode: "silent_video", state: "partial", stage: "render", cues, previewOnly: false, notice: "OpenAI generated one visual for each storyboard scene. The MP4 has no audio; captions use estimated reading-time timing." }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
