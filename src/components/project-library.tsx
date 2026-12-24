"use client";
import Link from "next/link";
import { useState } from "react";
import type { ProjectCounts } from "@/domain/project";

type Project = { id: string; title: string; topic: string; state: string; updatedAt: string };
const filters = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "ready", label: "Ready" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
  { id: "needs_attention", label: "Needs attention" },
] as const;
function category(state: string) {
  if (state === "ready" || state === "complete") return "ready";
  if (state === "scheduled") return "scheduled";
  if (state === "published") return "published";
  if (state === "needs_attention" || state === "failed") return "needs_attention";
  return "draft";
}
function stateLabel(state: string) {
  const normalized = category(state);
  if (normalized === "draft") return "IDEA DRAFT";
  return normalized === "needs_attention" ? "NEEDS ATTENTION" : normalized.toUpperCase();
}

function ProjectArtwork({ state }: { state: string }) {
  const current = category(state);
  const stage = current === "draft" ? "IDEA STAGE · NO VIDEO YET" : `PROJECT · ${stateLabel(state)}`;
  return <div className={`projectThumb projectThumb--${current}`} aria-hidden="true">
    <div className="projectThumbMeta"><span>CLAIROVID / EXPLAINER</span><span>{stateLabel(state)}</span></div>
    <div className="projectThumbFlow">
      <span className="projectThumbNode">01</span><i/><span className="projectThumbNode active">02</span><i/><span className="projectThumbNode">03</span>
    </div>
    <div className="projectThumbFooter"><span>{stage}</span><b>→</b></div>
  </div>;
}

export function ProjectLibrary({ projects: initialProjects, initialCounts, initialCursor }: { projects: Project[]; initialCounts: ProjectCounts; initialCursor: string | null }) {
  const [projects, setProjects] = useState(initialProjects);
  const [counts, setCounts] = useState(initialCounts);
  const [nextCursor, setNextCursor] = useState(initialCursor);
  const [active, setActive] = useState<(typeof filters)[number]["id"]>("all");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  async function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch(`/api/projects?cursor=${encodeURIComponent(nextCursor)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load more projects.");
      const incoming = (data.projects as Array<{ id: string; title: string; state: string; updatedAt: string; draft?: { topic?: string } }>).map(project => ({
        id: project.id,
        title: project.title,
        topic: project.draft?.topic || "",
        state: project.state,
        updatedAt: project.updatedAt,
      }));
      setProjects(current => {
        const existing = new Set(current.map(project => project.id));
        return [...current, ...incoming.filter(project => !existing.has(project.id))];
      });
      if (data.counts) setCounts(data.counts as ProjectCounts);
      setNextCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load more projects.");
    } finally {
      setLoading(false);
    }
  }

  const visible = active === "all" ? projects : projects.filter(project => category(project.state) === active);

  if (!projects.length) return <div className="emptyState"><div className="emptyOrb">✳</div><h2>Your next clear explanation starts with an idea.</h2><p>Write a topic, add a little context, and ClairoVid will help shape it into a storyboard.</p><Link href="/projects/new" className="button">Start your first explainer <span>↗</span></Link></div>;

  return <>
    <div className="libraryFilters" role="group" aria-label="Filter videos by status">
      {filters.map(filter => <button type="button" key={filter.id} className="libraryFilter" aria-pressed={active === filter.id} onClick={() => setActive(filter.id)}>{filter.label}<b>{counts[filter.id]}</b></button>)}
    </div>
    {visible.length ? <div className="projectGrid">{visible.map(project => <Link className="projectCard" key={project.id} href={`/projects/${project.id}/idea`} aria-label={`Continue ${project.title}`}>
      <ProjectArtwork state={project.state}/>
      <div className="projectCardBody"><h3>{project.title}</h3><p>{project.topic || "Add the idea you want to explain"}</p><div className="projectCardMeta"><small>Updated {new Date(project.updatedAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", timeZone: "Asia/Kolkata" })}</small><span className="projectCardAction">Continue <b aria-hidden="true">→</b></span></div></div>
    </Link>)}</div> : <div className="filterEmpty"><h2>No {filters.find(filter => filter.id === active)?.label.toLowerCase()} yet</h2><p>Your videos will appear here when they reach this stage. Your other projects are still in the library.</p><button type="button" onClick={() => setActive("all")}>Show all videos</button></div>}
    {nextCursor && <div className="libraryPaging">
      <p aria-live="polite">Showing {projects.length} {projects.length === 1 ? "project" : "projects"} so far.</p>
      {loadError && <p className="libraryPagingError" role="alert">{loadError}</p>}
      <button type="button" className="secondaryButton" onClick={loadMore} disabled={loading} aria-busy={loading}>{loading ? "Loading projects…" : loadError ? "Try again" : "Load more"}</button>
    </div>}
  </>;
}

