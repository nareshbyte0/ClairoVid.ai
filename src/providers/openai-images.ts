import { createHash } from "node:crypto";

export class OpenAIImageError extends Error {
  constructor(message: string, readonly status?: number) { super(message); this.name = "OpenAIImageError"; }
}

export async function generateStoryboardSceneImage(input: { ownerId: string; title: string; learningObjective: string; scene: { title: string; narration: string; visual: string }; index: number }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new OpenAIImageError("OpenAI image generation is not configured. Set OPENAI_API_KEY on the server.");
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare";
  const safetyIdentifier = createHash("sha256").update(input.ownerId).digest("hex").slice(0, 64);
  const prompt = [
    "Create one polished, full-bleed vertical educational explainer video scene image.",
    "Style: premium cinematic editorial illustration, clear visual hierarchy, warm off-white light, deep forest-green shadows, restrained burnt-orange accents, tactile but clean, suitable for a modern learning video.",
    "Show the visual idea directly. Use accurate, understandable science or educational imagery. Leave the bottom 20 percent calm and low detail for a separate caption overlay.",
    "Do not render any words, letters, numbers, labels, logos, watermarks, borders, or subtitles in the image.",
    `Overall video topic: ${input.title}`,
    `Learning objective: ${input.learningObjective}`,
    `Scene ${input.index + 1}: ${input.scene.title}`,
    `Narration context: ${input.scene.narration}`,
    `Storyboard visual direction: ${input.scene.visual}`,
  ].join("\n");
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, size: "1024x1536", quality: "low", output_format: "jpeg", output_compression: 75, n: 1, safety_identifier: safetyIdentifier }),
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    throw new OpenAIImageError("OpenAI image generation could not be reached. Your storyboard remains saved; retry when the provider is available.");
  }
  if (!response.ok) {
    const status = response.status;
    const message = status === 401 || status === 403
      ? "OpenAI rejected this API key or image model access. Check the configured key and project permissions."
      : status === 429
        ? "OpenAI image generation is rate limited or the project has no remaining API quota. Check the OpenAI project limits."
        : "OpenAI image generation is temporarily unavailable. Your storyboard remains saved; retry this video later.";
    throw new OpenAIImageError(message, status);
  }
  const payload = await response.json().catch(() => null) as { data?: { b64_json?: unknown }[] } | null;
  const encoded = payload?.data?.[0]?.b64_json;
  if (typeof encoded !== "string" || encoded.length < 100) throw new OpenAIImageError("OpenAI returned no usable scene image.");
  const image = Buffer.from(encoded, "base64");
  if (image.length < 20_000 || image.length > 15 * 1024 * 1024) throw new OpenAIImageError("The generated scene image failed size validation.");
  return { image, sha256: createHash("sha256").update(image).digest("hex"), model };
}
