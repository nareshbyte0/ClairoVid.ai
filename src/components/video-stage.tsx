"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WordCue } from "@/pipeline/captions";

function CaptionedAudio({ src, cues }: { src: string; cues: WordCue[] }) {
  const [time, setTime] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const active = cues.find(cue => time >= cue.start && time <= cue.end);
  return <div className="audioResult"><b>Narration preview</b><small>Your selected ClairoVid voice, generated for this approved storyboard.</small><audio ref={audio} controls src={src} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} /><div className="liveCaption" aria-live="polite" aria-label="Synchronized caption preview">{active?.text || "Captions will follow the narration here."}</div></div>;
}

type VideoQuality = "720p" | "1080p";
type VideoResult = { jobId?: string; mode?: "narrated_video" | "silent_video"; audioUrl?: string | null; notice: string; cues: WordCue[]; previewOnly?: boolean; rendering?: boolean; videoUrl?: string | null; downloadUrl?: string | null; durationSeconds?: number | null; quality?: VideoQuality };

function renderFailureMessage(reason: unknown) {
  if (reason instanceof TypeError && /fetch/i.test(reason.message)) {
    return "The render server disconnected before it returned a result. Your storyboard and saved scene images are safe. Refresh the page and retry.";
  }
  return reason instanceof Error ? reason.message : "Video rendering failed. Your saved work is safe; refresh and retry.";
}

function formatDuration(seconds: number) {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

export function VideoStage({ projectId, storyboardId }: { projectId: string; storyboardId: string }) {
  const [busy, setBusy] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [restoring, setRestoring] = useState(Boolean(storyboardId));
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [result, setResult] = useState<VideoResult | null>(null);
  const [quality, setQuality] = useState<VideoQuality>("1080p");
  const [error, setError] = useState("");

  const restoreSavedPreview = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`/api/projects/${projectId}/generations/latest?storyboardId=${encodeURIComponent(storyboardId)}`, signal ? { signal } : undefined);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not restore the saved video preview.");
    if (data.available) {
      setResult(data);
      if (data.quality === "720p" || data.quality === "1080p") setQuality(data.quality);
    }
  }, [projectId, storyboardId]);

  useEffect(() => {
    if (!storyboardId) { setRestoring(false); return; }
    const controller = new AbortController();
    restoreSavedPreview(controller.signal).catch(reason => {
      if (!controller.signal.aborted) { setRestoreFailed(true); setError(reason instanceof Error ? reason.message : "Could not restore the saved preview."); }
    }).finally(() => { if (!controller.signal.aborted) setRestoring(false); });
    return () => controller.abort();
  }, [restoreSavedPreview, storyboardId]);

  async function retryRestore() {
    setRestoring(true); setRestoreFailed(false); setError("");
    try { await restoreSavedPreview(); }
    catch (reason) { setRestoreFailed(true); setError(reason instanceof Error ? reason.message : "Could not restore the saved preview."); }
    finally { setRestoring(false); }
  }

  async function createNarration() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/generations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ storyboardId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not generate narration.");
      setResult(data);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Generation failed."); }
    finally { setBusy(false); }
  }

  async function renderExisting(jobId: string, silent: boolean, options: { quality?: VideoQuality; regenerate?: boolean } = {}) {
    const targetQuality = options.quality ?? quality;
    setRendering(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/generations/${jobId}/render`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quality: targetQuality, regenerate: options.regenerate ?? false }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not render the MP4.");
      setResult(current => current ? { ...current, ...data, mode: silent ? "silent_video" : "narrated_video", audioUrl: silent ? null : current.audioUrl, quality: data.quality ?? targetQuality, notice: silent ? "Silent MP4 saved. Caption timings are estimated from text; the video has no audio track." : "Your MP4, narration, and timed captions are saved privately." } : current);
      setQuality(data.quality ?? targetQuality);
      return data;
    } catch (reason) { throw reason; }
    finally { setRendering(false); }
  }

  async function createSilentVideo() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/generations/silent-video`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ storyboardId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not prepare silent video.");
      setResult({ ...data, mode: "silent_video", audioUrl: null });
      await renderExisting(data.jobId, true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Silent video generation failed."); }
    finally { setBusy(false); }
  }

  async function render() {
    if (!result?.jobId || result.previewOnly || rendering) return;
    try { await renderExisting(result.jobId, result.mode === "silent_video"); }
    catch (reason) { setError(renderFailureMessage(reason)); }
  }

  async function regenerate() {
    if (!result?.jobId || result.previewOnly || rendering) return;
    try { await renderExisting(result.jobId, result.mode === "silent_video", { quality, regenerate: true }); }
    catch (reason) { setError(renderFailureMessage(reason)); }
  }

  async function downloadSelectedQuality() {
    if (!result?.jobId || result.previewOnly || rendering) return;
    try {
      const download = result.quality === quality && result.downloadUrl
        ? result.downloadUrl
        : (await renderExisting(result.jobId, result.mode === "silent_video", { quality, regenerate: true })).downloadUrl;
      if (download) window.location.assign(download);
    } catch (reason) { setError(renderFailureMessage(reason)); }
  }

  const silent = result?.mode === "silent_video";
  return <section className="videoStage">
    <div className="eyebrow">STEP 03 — GENERATE AND REVIEW</div>
    <h1>Bring the storyboard<br/><em>to the screen.</em></h1>
    <p>Render the approved storyboard as a vertical MP4. Choose silent visuals or add narration as a separate option.</p>
    <div className="renderPreview">
      <div className="previewGlyph">{silent ? "▣" : result?.audioUrl ? "♫" : "✳"}</div>
      {result?.audioUrl ? <CaptionedAudio src={result.audioUrl} cues={result.cues} /> : <div><b>{silent ? "Silent video generation" : "Your approved storyboard is ready."}</b><small>{silent ? "No audio track · Caption timing estimated from text" : "Silent MP4 is the default; narration is optional."}</small></div>}
    </div>
    {result && <div className="integrationNotice"><b>{result.videoUrl ? "MP4 ready for review" : result.previewOnly ? "Temporary local audio preview" : silent ? "Silent render" : "Saved narration preview"}</b><p>{result.notice}</p></div>}
    {result?.videoUrl && <div className="generatedVideo"><video controls playsInline preload="metadata" src={result.videoUrl} aria-label="Generated educational video preview"/><div className="videoExportControls"><span className="videoMetadata">{result.durationSeconds ? formatDuration(result.durationSeconds) : "MP4"} · {result.quality === "720p" ? "720 × 1280" : "1080 × 1920"}{silent ? " · No audio" : ""}</span><label className="qualityPicker">Download quality<select aria-label="Download quality" value={quality} onChange={event => setQuality(event.target.value as VideoQuality)}><option value="720p">720p · smaller file</option><option value="1080p">1080p · higher detail</option></select></label><button className="button" disabled={rendering} onClick={downloadSelectedQuality}>{rendering ? "Preparing MP4…" : result.quality === quality ? `Download ${quality} MP4` : `Create & download ${quality}`} <span aria-hidden="true">↓</span></button><button className="secondaryButton" disabled={rendering} onClick={regenerate}>{rendering ? "Regenerating…" : `Regenerate at ${quality}`}</button></div></div>}
    {!result && (restoreFailed
      ? <button className="secondaryButton" disabled={restoring} onClick={retryRestore}>{restoring ? "Checking saved video…" : "Retry loading saved video"}</button>
      : <div className="renderAction"><button className="button" disabled={busy || restoring || !storyboardId} onClick={createSilentVideo}>{restoring ? "Checking for a saved video…" : busy ? "Generating scene artwork…" : "Generate silent video"}<span>→</span></button><button className="secondaryButton" disabled={busy || restoring || !storyboardId} onClick={createNarration}>Generate narration and captions</button><p className="videoAvailability">Creates one OpenAI image per storyboard scene, then renders a captioned MP4 without audio. OpenAI API usage is billed to your account.</p></div>)}
    {result && !result.videoUrl && <div className="renderAction"><button className="button" disabled={!result.jobId || result.previewOnly || rendering || result.rendering} onClick={render}>{rendering || result.rendering ? "Rendering video… this may take a few minutes" : "Render vertical MP4"}<span aria-hidden="true">→</span></button><p className="videoAvailability">{silent ? "No audio is added. Caption timing is estimated from the storyboard text." : result.previewOnly ? "Save narration to private storage before rendering an MP4." : "Your saved narration is reused; rendering makes no new provider call."}</p></div>}
    {error && <div className="formError" role="alert">{error}</div>}
    <div className="qualityNote"><span>✓</span><p>Your storyboard remains approved and unchanged. OpenAI generated scene images and the MP4 are stored in private media storage.</p></div>
  </section>;
}
