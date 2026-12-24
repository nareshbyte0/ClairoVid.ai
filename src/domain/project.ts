import { ObjectId } from "mongodb";
import { createHash } from "node:crypto";
import { getDb } from "@/db/mongo";

export type ProjectDraft = { topic: string; audience: string; notes: string; voicePreset: "indian_male" | "indian_female" };
export class ProjectCreateConflictError extends Error {}

export async function createProject(ownerId: string, title: string, idempotencyKey: string) {
  const db = await getDb();
  const normalizedTitle = title.trim().replace(/\s+/g, " ").slice(0, 100) || "Untitled explainer";
  const requestHash = createHash("sha256").update(JSON.stringify({ title: normalizedTitle })).digest("hex");
  const requestId = createHash("sha256").update(`${ownerId}\0project.create\0${idempotencyKey}`).digest().subarray(0, 12);
  const id = new ObjectId(requestId);
  const now = new Date();
  const draft: ProjectDraft = { topic: "", audience: "", notes: "", voicePreset: "indian_male" };
  try {
    await db.collection("projects").insertOne({ _id: id, ownerId, title: normalizedTitle, draftRevision: 0, draft, state: "draft", creationRequestHash: requestHash, createdAt: now, updatedAt: now, deletedAt: null });
    return { id: id.toHexString(), title: normalizedTitle, draft, draftRevision: 0, state: "draft", updatedAt: now, replayed: false };
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== 11000) throw error;
    const existing = await db.collection("projects").findOne({ _id: id, ownerId });
    if (!existing) throw error;
    if (existing.creationRequestHash !== requestHash || existing.deletedAt) throw new ProjectCreateConflictError("This project-creation request cannot be repeated with different input.");
    return { id: existing._id.toHexString(), title: existing.title, draft: existing.draft, draftRevision: existing.draftRevision, state: existing.state, updatedAt: existing.updatedAt, replayed: true };
  }
}
const PROJECT_PAGE_SIZE = 20;

type ProjectCursor = { updatedAt: Date; id: ObjectId };
export type ProjectCounts = { all: number; draft: number; ready: number; scheduled: number; published: number; needs_attention: number };

export function decodeProjectCursor(value: string): ProjectCursor | null {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { updatedAt?: unknown; id?: unknown };
    if (typeof decoded.updatedAt !== "string" || typeof decoded.id !== "string" || !ObjectId.isValid(decoded.id)) return null;
    const updatedAt = new Date(decoded.updatedAt);
    if (!Number.isFinite(updatedAt.getTime())) return null;
    return { updatedAt, id: new ObjectId(decoded.id) };
  } catch {
    return null;
  }
}

function encodeProjectCursor(project: { _id: ObjectId; updatedAt: Date }) {
  return Buffer.from(JSON.stringify({ updatedAt: project.updatedAt.toISOString(), id: project._id.toHexString() })).toString("base64url");
}

export async function listProjects(ownerId: string, cursor: ProjectCursor | null = null) {
  const db = await getDb();
  const filter = {
    ownerId,
    deletedAt: null,
    ...(cursor ? { $or: [
      { updatedAt: { $lt: cursor.updatedAt } },
      { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } },
    ] } : {}),
  };
  const [page, stateCounts] = await Promise.all([
    db.collection("projects").find(filter).sort({ updatedAt: -1, _id: -1 }).limit(PROJECT_PAGE_SIZE + 1).toArray(),
    db.collection("projects").aggregate<{ _id: string; count: number }>([
      { $match: { ownerId, deletedAt: null } },
      { $group: { _id: "$state", count: { $sum: 1 } } },
    ]).toArray(),
  ]);
  const counts: ProjectCounts = { all: 0, draft: 0, ready: 0, scheduled: 0, published: 0, needs_attention: 0 };
  for (const { _id, count } of stateCounts) {
    counts.all += count;
    const category = _id === "ready" || _id === "complete" ? "ready"
      : _id === "scheduled" ? "scheduled"
        : _id === "published" ? "published"
          : _id === "needs_attention" || _id === "failed" ? "needs_attention" : "draft";
    counts[category] += count;
  }
  const hasMore = page.length > PROJECT_PAGE_SIZE;
  const projects = hasMore ? page.slice(0, PROJECT_PAGE_SIZE) : page;
  const lastProject = projects[projects.length - 1] as { _id: ObjectId; updatedAt: Date } | undefined;
  return { projects, counts, nextCursor: hasMore && lastProject ? encodeProjectCursor(lastProject) : null };
}
export async function getOwnedProject(ownerId: string, id: string) {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db.collection("projects").findOne({ _id: new ObjectId(id), ownerId, deletedAt: null });
}
export async function saveDraft(ownerId: string, id: string, expectedRevision: number, draft: ProjectDraft) {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const now = new Date();
  const titleFromIdea = draft.topic.trim().replace(/\s+/g, " ").slice(0, 100) || "Untitled explainer";
  return db.collection("projects").findOneAndUpdate(
    { _id: new ObjectId(id), ownerId, deletedAt: null, draftRevision: expectedRevision },
    [{ $set: {
      draft: { $literal: draft },
      updatedAt: now,
      title: { $cond: [{ $eq: ["$title", "Untitled explainer"] }, { $literal: titleFromIdea }, "$title"] },
      draftRevision: { $add: ["$draftRevision", 1] },
    } }],
    { returnDocument: "after", includeResultMetadata: false },
  );
}
