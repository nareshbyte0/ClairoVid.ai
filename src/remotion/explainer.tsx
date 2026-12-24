import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { WordCue } from "@/pipeline/captions";

export type ExplainerProps = {
  title: string;
  learningObjective: string;
  scenes: { title: string; narration: string; visual: string; imageSrc?: string }[];
  cues: WordCue[];
  audioSrc?: string;
  durationInFrames: number;
};

const background = "#F4F0E8";
const ink = "#17221E";
const orange = "#D77932";
const teal = "#527B70";

export function ExplainerVideo({ title, learningObjective, scenes, cues, audioSrc }: ExplainerProps) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const seconds = frame / fps;
  const wordCounts = scenes.map(scene => Math.max(1, scene.narration.trim().split(/\s+/).length));
  const totalWords = wordCounts.reduce((sum, count) => sum + count, 0);
  let accumulated = 0;
  const boundaries = wordCounts.map(count => {
    const start = Math.round(accumulated / totalWords * durationInFrames);
    accumulated += count;
    return start;
  });
  const sceneIndex = Math.min(scenes.length - 1, boundaries.filter(start => start <= frame).length - 1);
  const scene = scenes[Math.max(0, sceneIndex)];
  const sceneStart = boundaries[Math.max(0, sceneIndex)] || 0;
  const reveal = interpolate(frame - sceneStart, [0, 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const activeCue = cues.find(cue => seconds >= cue.start && seconds <= cue.end);
  const progress = frame / Math.max(1, durationInFrames - 1);
  const movement = Math.sin((frame - sceneStart) / fps * 1.4) * 8;

  return <AbsoluteFill style={{ background, color: ink, fontFamily: "Arial, sans-serif", overflow: "hidden" }}>
    {audioSrc ? <Audio src={audioSrc} /> : null}
    <div style={{ position: "absolute", inset: 0, padding: "92px 82px 120px", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "2px solid #D8D1C5", paddingBottom: 22 }}>
        <span style={{ fontSize: 25, fontWeight: 800, letterSpacing: 2 }}>CLAIROVID<span style={{ color: orange }}>.AI</span></span>
        <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: 3, color: teal }}>A CLEAR EXPLANATION</span>
      </header>
      <div style={{ marginTop: 74, fontSize: 22, fontWeight: 700, letterSpacing: 3, color: teal }}>THE IDEA</div>
      <div style={{ marginTop: 18, fontSize: 58, lineHeight: 1.12, fontWeight: 800, letterSpacing: -2 }}>{title}</div>
      <div style={{ marginTop: 25, maxWidth: 850, fontSize: 28, lineHeight: 1.4, color: "#59615B" }}>{learningObjective}</div>

      <div style={{ flex: 1, minHeight: 420, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ height: 410, position: "relative", border: "2px solid #D9D1C3", borderRadius: 30, background: "#FBF9F4", padding: 42, overflow: "hidden" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: teal, fontSize: 20, fontWeight: 800, letterSpacing: 2 }}>
            <span>SCENE {String(sceneIndex + 1).padStart(2, "0")}</span><span>{String(scenes.length).padStart(2, "0")} PARTS</span>
          </div>
          <div style={{ position: "absolute", top: 112, left: 58, right: 58, display: "flex", alignItems: "center", gap: 0 }}>
            {scenes.map((item, index) => <React.Fragment key={`${item.title}-${index}`}>
              <div style={{ width: 18, height: 18, flex: "0 0 18px", borderRadius: 18, background: index <= sceneIndex ? orange : "#C9C2B6", transform: index === sceneIndex ? `scale(${1 + reveal * 0.45})` : "scale(1)" }} />
              {index < scenes.length - 1 && <div style={{ height: 4, flex: 1, background: index < sceneIndex ? teal : "#D9D1C3" }} />}
            </React.Fragment>)}
          </div>
          <div style={{ position: "absolute", left: 66, right: 66, top: 160, bottom: 46, borderRadius: 24, background: "#E8E4DA", display: "flex", alignItems: "center", justifyContent: "center", transform: `translateY(${(1 - reveal) * 24 + movement}px)`, opacity: reveal, overflow: "hidden" }}>
            {scene?.imageSrc && <Img src={scene.imageSrc} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
            <div style={{ position: "absolute", inset: 0, background: scene?.imageSrc ? "linear-gradient(180deg, rgba(12,20,17,.12), rgba(12,20,17,.78))" : "transparent" }} />
            <div style={{ position: "relative", maxWidth: 670, padding: 30, textAlign: "center", color: scene?.imageSrc ? "#FFFFFF" : ink, textShadow: scene?.imageSrc ? "0 2px 18px rgba(0,0,0,.7)" : "none" }}>
              <div style={{ color: scene?.imageSrc ? "#F3A75D" : orange, fontSize: 20, fontWeight: 800, letterSpacing: 3 }}>NOW EXPLAINING</div>
              <div style={{ marginTop: 16, fontSize: 45, lineHeight: 1.16, fontWeight: 800 }}>{scene?.title}</div>
              {!scene?.imageSrc && <><div style={{ margin: "22px auto 0", height: 4, width: 130, background: teal, borderRadius: 4 }} /><div style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden", marginTop: 18, color: "#545D56", fontSize: 23, lineHeight: 1.35 }}>{scene?.visual}</div></>}
            </div>
          </div>
        </div>
      </div>

      <div style={{ minHeight: 116, display: "flex", alignItems: "center", justifyContent: "center", padding: "18px 32px", borderRadius: 22, background: ink, color: "#FFFFFF", fontSize: 34, lineHeight: 1.2, fontWeight: 700, textAlign: "center" }}>
        {activeCue?.text || ""}
      </div>
      <div style={{ marginTop: 28, height: 7, borderRadius: 10, background: "#D7D0C4", overflow: "hidden" }}><div style={{ width: `${progress * 100}%`, height: "100%", background: orange }} /></div>
      <footer style={{ marginTop: 18, display: "flex", justifyContent: "space-between", color: "#737A73", fontSize: 17, fontWeight: 700 }}><span>IDEA → STORYBOARD → VIDEO</span><span>{Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, "0")}</span></footer>
    </div>
  </AbsoluteFill>;
}
