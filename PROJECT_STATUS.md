# Project Status — ClairoVid.ai

Last updated: December 25, 2026 (Asia/Kolkata).

This is the source of truth for development progress. Product and design documents describe intent; a feature is complete here only when its implementation and verification are recorded. A design approval or visible control is not evidence of working functionality.

## Current checkpoint

**M3 — Generate, edit, and approve a storyboard: generated, saved, and marked approved.** The river-flow storyboard was generated through the Gemini fallback and saved in the signed-in app on November 3. The app now reports it approved; scene and visual acceptance has not been independently recorded. **Current: F10, silent video generation.** The primary path uses OpenAI Image API stills for each approved scene, then renders a silent MP4 with estimated-timing captions. This uses OpenAI API credits; signed-in R2 playback/download acceptance is pending.

Project-library pagination, Remotion rendering, and related generation/API changes are in the current branch. Local Remotion rendering and silent MP4 smoke checks passed with sample data. After a Vercel `NEXT_OUTPUT_DIR_MISSING` error, production output is configured to use `.next` while development remains isolated in `.next-dev`; the local production build now completes successfully. Signed-in R2 playback/download acceptance remains pending.

Login and registration support Vercel deployment, branch, and production origins when `BETTER_AUTH_URL` is not set. Production registration still requires Resend email credentials because verification remains enabled; the health route reports email configuration separately.

The application is not launch-ready. Authentication and personal project flows have partial signed-in acceptance, while public email delivery, durable generation orchestration, hosted video rendering, Instagram publishing, and production operations remain incomplete.

## How this document is maintained

1. Work on one feature at a time. Mark it In progress and list its acceptance criteria before implementation.
2. Implement the bounded feature and run its relevant checks.
3. Record the command or user-acceptance evidence, result, date, and practical limits. Link evidence files where available.
4. Mark a feature Done only when its acceptance criteria pass. Use Partial, Needs acceptance, or Blocked when work or evidence remains.
5. Update this file with every code or configuration change, including fixes to completed features. Keep the checkpoint, feature table, and change log consistent.
6. Commit and push each completed development milestone to [nareshbyte0/ClairoVid.ai](https://github.com/nareshbyte0/ClairoVid.ai). Verify the remote commit and report blocked or unpushed work. Exclude credentials, generated media, dependencies, and build output.

## Feature backlog — build in order

| ID | Feature | Status | Completion evidence required |
| --- | --- | --- | --- |
| F00 | Local idea-to-video proof of concept | Done (local prototype) | Historical prototype exports and recovery results; see `prototype/` and the pipeline design. Not evidence of hosted app behavior. |
| F01 | Next.js application foundation and Cinema UI | Implemented | App routes, shared UI, type/lint checks, production build and responsive route review. Current implementation exists; see checks below for recorded results and limits. |
| F02 | Database, internal accounts and private sessions | Needs acceptance | Isolated MongoDB setup; sign-up/sign-in, session persistence, disabled-user and email-verification behavior verified with configured services. |
| F03 | Private projects and idea drafts | Implemented (happy path) | Owner isolation, create/list/rename/delete behavior, autosave/reload, validation, retries and failure recovery. Create and autosave happy paths were accepted October 26; edge cases remain. |
| F04 | Project library pagination and responsive behavior | In progress | More than 20 owned projects; verify page two, deduplication, filters, retry, ownership and narrow-screen layout. Pagination code is present in the current working tree; page-two acceptance is pending. |
| F05 | OpenAI brainstorming | Implemented — provider smoke passed | Uses the server-side `OPENAI_API_KEY` and `OPENAI_MODEL` with strict structured output. Generic OpenAI brainstorm smoke returned three ideas; signed-in project flow acceptance pending. |
| F06 | Storyboard generation, editing and approval | Partial — owner review pending | Generate and persist a valid storyboard; edit scenes, refresh and retain edits; approve the exact version; keep video generation gated until approval. Generation and saving passed November 3; owner review and edit persistence remain. |
| F07 | Conversational storyboard and video revisions | Not started | Request revisions in chat, apply only intended scene changes, recover stale results and preserve approved versions. |
| F08 | Narration and timed captions | In progress — acceptance pending | Generate from an approved storyboard, persist audio/cues in private R2, reload and restore a fresh authorized preview URL, and recover errors. Code exists; no narration has been generated because storyboard approval is pending. |
| F09 | Durable generation jobs and recovery | Partial | Durable queue/workflow, idempotency, progress, cancellation and resumable stages verified under interruption. Current preview restoration does not provide the full workflow. |
| F10 | OpenAI scene visuals and silent MP4 rendering | In progress — app acceptance pending | Silent route calls OpenAI Image API once per approved storyboard scene, stores the returned stills and estimated-timing VTT privately in R2, and renders H.264 1080×1920 with no audio input/track. Narration remains optional. The configured `OPENAI_API_KEY` is confirmed present without exposing its value. TypeScript/ESLint pass and generic OpenAI image/text smoke calls succeeded. Duration policy is now 30–90 seconds. Signed-in R2 playback/download and a finished no-audio MP4 remain to verify. OpenAI's Sora Videos API is retired and has no direct replacement. |
| F11 | Caption editing and video revisions | Not started | Persist caption changes as versions and rerender; spoken changes return through storyboard approval; prior output remains recoverable. |
| F12 | Private media storage and access | Needs app acceptance | Verify owner-authorized upload/read, short-lived URLs, expiry and missing assets through authenticated app flows. Direct R2 access passed; the full app flow remains unverified. |
| F13 | Personal preferences | Not started | Persist timezone and future-project voice preferences without changing existing projects. |
| F14 | Instagram connection and publishing | Not started | Official OAuth, eligibility, owner isolation, reviewed post intent, confirmed status and duplicate/unknown-outcome protection. |
| F15 | Scheduling and schedule management | Not started | Timezone/DST and lead-time validation, durable dispatch, cancel/replace/reconnect races and status reconciliation. |
| F16 | Full homepage, accessibility and responsive polish | Partial | Approved homepage behavior, motion, real example playback, keyboard/screen-reader review and supported viewport checks. Current dashboard showed horizontal overflow in the inspected Edge viewport. |
| F17 | Security, recovery and production launch | Partial | Password recovery, configured email, abuse controls, privacy/deletion, tested backups/restore, two-user isolation, outage recovery, generation benchmarks and reviewed deployment. |

Do not add billing, public signup, teams, or brand kits to V1 without an explicit product decision. Record infrastructure and account blockers against the affected feature.

## M3 — implementation and acceptance record

On November 3, the configured primary Gemini model `gemini-3.8-flash` returned HTTP 503 twice. The 503-only fallback to `gemini-3.6-flash` generated a six-scene, 208-word river-flow storyboard through the signed-in application, and the app saved it for review.

Acceptance checklist:

1. **Passed:** Generate and validate a storyboard through the fallback model.
2. **Passed:** Save it through the signed-in app and open it in review.
3. **Pending:** Owner reviews the storyboard and confirms scenes and visuals.
4. **Pending:** Edit a scene, save, refresh and confirm it persists.
5. **Pending:** Confirm video generation remains unavailable until this storyboard is approved.

## M4 — narration and caption restoration

Generation records now retain storyboard references, narration/caption asset IDs and grouped caption cues. An authenticated latest-generation route checks project ownership and issues a fresh private audio URL; the video page attempts to restore the preview on entry. A signed-in narration request on November 4 passed the approved-storyboard gate but ElevenLabs returned HTTP 402 (payment required or insufficient credits). The provider error now maps 402 to actionable billing guidance. No narration or captions were persisted; app acceptance is blocked until the provider account can synthesize speech.

Acceptance checklist:

1. **Blocked:** The storyboard is marked approved; narration generation returned HTTP 402 from ElevenLabs. Resolve provider credits/payment, then generate narration once.
2. **Pending:** Verify audio and timed captions are persisted to private R2.
3. **Pending:** Reload the video page and restore playback and captions using a fresh authorized URL.
4. **Pending:** Verify failed or expired media recovery without losing the saved storyboard or triggering unintended duplicate synthesis.

## Verification record

Checks recorded through December 25, 2026:

| Check | Evidence | Result and limits |
| --- | --- | --- |
| TypeScript and ESLint | `npx tsc --noEmit`; targeted ESLint on the renderer, API and UI files | Passed November 4 after the silent-video API/UI changes. |
| Signed-out route protection | Browser smoke check and unauthenticated `GET /api/projects` | `/dashboard` and `/projects/new` redirected to `/sign-in`; API returned 401. |
| Signed-in project and draft flow | User acceptance on October 26 | Created a project, saved a topic, refreshed and reopened it; topic remained. Duplicate-create and forced save-failure paths were not fault-injected. |
| Gemini fallback | Signed-in app on November 3 | Primary model returned HTTP 503 twice; fallback generated and saved a six-scene, 208-word storyboard. Owner approval is pending. |
| R2 direct access | `.env.local` configuration and temporary bucket round trip on November 3 | List and temporary write/read/delete succeeded in `clairovid-dev`; temporary object was removed. This is not app-level media acceptance. No credentials were printed or committed. |
| Narration provider and error handling | Signed-in video page on November 4; mocked provider response after error-message change | The app request reached ElevenLabs and returned HTTP 402. Local key and voice-ID variables are configured, but the provider indicates payment/credit is required. The API now surfaces status 402 with billing guidance; a mocked 402 test passed without a provider call. Narration/R2 output remains unverified. |
| Project pagination | Current uncommitted API and dashboard changes | Owner-scoped 20-item keyset pagination, load-more merge, deduplication and retry are implemented. Targeted checks passed November 3; page two remains unaccepted because the account has fewer than 20 projects. |
| Remotion renderer | Current uncommitted implementation | Composition bundle passed; inspected a 1080×1920 still; a 60.3-second sample rendered to a 7.2 MB H.264 MP4 using local Chrome. This used sample data and no Gemini/ElevenLabs calls. A separate silent path is now wired to omit audio; signed-in R2 render/download with an owner-approved storyboard is pending. |
| Vercel output directory | User-reported `NEXT_OUTPUT_DIR_MISSING`; `next.config.ts` and `next-env.d.ts` | Production `distDir` now resolves to `.next`, matching Vercel's configured default; development remains `.next-dev`. `next typegen` generated `.next/types/routes.d.ts`, and the production output includes `.next/routes-manifest.json` and `.next/BUILD_ID`. A new Vercel deployment after this fix has not yet been observed. |
| Authentication origins | `src/auth/urls.ts`; in-memory Vercel environment cases | Better Auth uses the configured canonical origin or Vercel production/deployment URL fallback and trusts Vercel branch and deployment origins; localhost is excluded from Vercel production origins. Mocked production and development origin checks passed. Live login, registration, and verification email remain to be accepted on the Vercel deployment. |
| Production build | `npm run build` | The November 4 build failed with Windows `EPERM` while creating `.next-build/server/app/api/projects/[id]`. On December 25, after switching production output to `.next`, the build completed with exit code 0, including lint/type validation, static page generation, and build traces. |
| Browser layout | Available Edge viewport | Dashboard inspected; horizontal overflow was visible. Narrow-layout follow-up remains. |

Earlier app health reported MongoDB, auth, Gemini and ElevenLabs configured, while email, R2, Inngest and Instagram were not configured. R2 was subsequently configured and direct access verified on November 3. Email delivery, Inngest workflows and Instagram are still not verified as operational. No deployment or external publication has been performed.

## Earlier prototype evidence

The local `prototype/` pipeline predates the web application. Its provider and rendering results apply only to the local evaluation pipeline. They do not prove that app-hosted jobs, media persistence, MP4 downloads or Instagram publishing work. See [Pipeline Technical Design](./ClairoVid.ai%20-%20Pipeline%20Technical%20Design.md) and [prototype README](./prototype/README.md).

## Product and design references

- [Final V1 PRD](./Product%20Requirements%20Document%20-%20AI%20Educational%20Video%20Generation%20SaaS.md)
- [Application System Design](./ClairoVid.ai%20-%20Application%20System%20Design.md)
- [Pipeline Technical Design](./ClairoVid.ai%20-%20Pipeline%20Technical%20Design.md)
- [Public Homepage Design](./ClairoVid.ai%20-%20Public%20Homepage%20DESIGN.md)
- [Dashboard Design](./ClairoVid.ai%20-%20Dashboard%20Design.md)

## Change log

| Date | Feature | Change | Verification |
| --- | --- | --- | --- |
| 2026-12-25 | F02 Vercel auth origins | Derived Better Auth base and trusted origins from configured URLs plus Vercel deployment variables; kept localhost for local development and preserved required production email verification. Updated health reporting to reflect the resolved auth base URL. | Mocked production/development origin checks, TypeScript, ESLint, and production build passed. Live sign-in/sign-up and Resend delivery on Vercel remain unverified. |
| 2026-12-25 | F01 Vercel build output | Changed production `distDir` back to `.next` to match Vercel's output directory; kept development output isolated in `.next-dev`. Removed the stale `.next-build` TypeScript type include and regenerated the route type reference. | `npx next typegen`, `npm run lint`, and `npm run build` passed. The build produced `.next/routes-manifest.json` and `.next/BUILD_ID`. Vercel redeployment is pending. |
| 2026-11-04 | Status workflow | Reorganized this file around the current checkpoint, ordered feature backlog, acceptance records, and evidence limits. Added the in-progress pagination and Remotion changes to the register. | Compared against repository status, recent commit history, existing acceptance notes, and current working-tree changes. No tests or builds run for this documentation update. |
| 2026-11-04 | F10 MP4 renderer | Added a deterministic Remotion composition, owner-authenticated render endpoint, R2 video assets, private preview/download links, and a retry action that reuses saved narration. | Full TypeScript and ESLint, Remotion bundle, still rendering, and a 60.3-second silent-audio MP4 smoke render passed. Production build failed on Windows `EPERM`; the dev server starts. End-to-end app acceptance is pending an approved storyboard. |
| 2026-11-04 | F10 silent video path | Added an approved-storyboard-only route that estimates caption times from text, saves VTT privately, and renders with no audio input. Updated restore and video UI to show silent MP4 as the primary action while retaining optional narration. | TypeScript and targeted ESLint passed; signed-in R2 playback/download and no-audio-track verification remain pending. |
| 2026-11-04 | F10 silent MP4 smoke attempt | Ran the full-length sample render with no audio bytes supplied. | Remotion/Chrome did not return within three minutes, so the smoke process was stopped. No sample file was produced for independent audio-track inspection. The running dev server is available on `127.0.0.1:4173`; signed-in render acceptance remains pending. |
| 2026-11-04 | F10 OpenAI visual integration | Added server-only OpenAI Images API scene artwork generation using the configured key, persisted scene stills with private R2 assets, rendered them into the silent MP4 composition, and added provider availability to the health response. The video API itself is not used because Sora's API has been shut down. | TypeScript/ESLint passed. A generic low-quality image request to `gpt-image-2.6-flare` succeeded (194,137-byte JPEG); no storyboard content was sent. Full MP4 render and signed-in R2 playback/download remain pending. Image API usage is billable to the configured OpenAI account. |
| 2026-11-04 | OpenAI planning provider | Replaced app brainstorming and storyboard planning with OpenAI Responses API structured JSON output. Removed the Gemini provider and Gemini key/model variables from the app environment and config example. | TypeScript/ESLint passed; generic OpenAI text smoke returned three ideas using `gpt-6-luna`. No project content was sent. |
| 2026-11-04 | F10 duration range | Changed renderer validation, storyboard target, and homepage copy from 60–90 to 30–90 seconds after the active silent render was rejected for being below 60 seconds. | A 57.13-second silent MP4 rendered successfully at 1080 × 1920 and was saved to private R2 storage. |
| 2026-11-04 | F10 render recovery | Cleared the stale Next.js build cache, recovered a render job left marked `running` after its server stopped, and added a ten-minute stale-render recovery in the latest-generation route. | TypeScript/ESLint passed. Signed-in page recovered the job and rendered the saved storyboard without regenerating its OpenAI scene images. |
| 2026-11-04 | F10 quality exports | Added 720p/1080p export selection, quality-aware MP4 download, and regeneration at the selected quality. Older outputs stay in private storage while the job points at the latest export. | Verified 1080 × 1920 57-second MP4 and regenerated 720 × 1280 57-second MP4. Downloaded the 720p MP4 successfully (3,995,880 bytes). No audio is shown in the player and the render route supplies no audio for this silent job. TypeScript and targeted ESLint passed. |
| 2026-11-04 | Local app server recovery | Started the signed-in development app on port 4175 after port 4173 returned `EADDRINUSE` and its existing tab timed out. | Browser page and generation API worked on 4175; the video page stayed open with the completed MP4 and export controls. |
| 2026-11-04 | MongoDB connection | Owner updated MongoDB credentials and Atlas cluster URI. Converted the SRV URI to the equivalent standard host-list form using Atlas SRV/TXT metadata, avoiding the Node SRV resolver issue. | Read-only ping to `clairovid` succeeded; the restarted app's read-only session endpoint returned HTTP 200. No login/sign-up writes were performed. `.env.local` remains git-ignored. |
| 2026-11-04 | M4 narration errors | Mapped common ElevenLabs statuses to actionable messages and preserved HTTP 402 through the generation API for billing/credit failures. | TypeScript, targeted ESLint and mocked HTTP 402 handler passed. The signed-in provider request still requires available ElevenLabs credits/payment before narration and R2 acceptance can complete. |
