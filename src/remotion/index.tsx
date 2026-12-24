import React from "react";
import { Composition, registerRoot } from "remotion";
import { ExplainerVideo, type ExplainerProps } from "./explainer";

const defaults: ExplainerProps = {
  title: "A clear explanation",
  learningObjective: "Follow one idea at a time.",
  scenes: [{ title: "Start with one idea", narration: "Start with one idea.", visual: "A simple visual cue." }],
  cues: [],
  audioSrc: "",
  durationInFrames: 1800,
};

function Root() {
  return <Composition
    id="ClairoVidExplainer"
    component={ExplainerVideo}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={1800}
    defaultProps={defaults}
    calculateMetadata={({ props }) => ({ durationInFrames: props.durationInFrames })}
  />;
}

registerRoot(Root);
