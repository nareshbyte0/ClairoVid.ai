export const runtime="nodejs";
import { resolveAuthUrls } from "@/auth/urls";

export async function GET() {
  const authUrls = resolveAuthUrls();
  return Response.json({
    status: "ok",
    product: "ClairoVid.ai",
    configured: {
      database: Boolean(process.env.MONGODB_URI),
      auth: Boolean(process.env.BETTER_AUTH_SECRET && authUrls.baseURL),
      email: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
      openAiText: Boolean(process.env.OPENAI_API_KEY),
      openAiImages: Boolean(process.env.OPENAI_API_KEY),
      elevenLabs: Boolean(process.env.ELEVENLABS_API_KEY),
      maleVoice: Boolean(process.env.ELEVENLABS_VOICE_ID_INDIAN_MALE),
      femaleVoice: Boolean(process.env.ELEVENLABS_VOICE_ID_INDIAN_FEMALE),
      privateStorage: Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET),
      inngest: Boolean(process.env.INNGEST_EVENT_KEY && process.env.INNGEST_SIGNING_KEY),
      instagram: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
