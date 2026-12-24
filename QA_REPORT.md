# ClairoVid Feature QA

Run date: 2026-12-24 UTC
Scope: current working tree and the signed-in local app at `127.0.0.1:4175`.

No project records were created, edited, or deleted during this run. I did not call paid AI providers, start a new render, publish anything, or change credentials.

## Checks run

| Check | Result | Evidence and limits |
| --- | --- | --- |
| `npm run lint` | Passed | ESLint completed with exit code 0. |
| `npx tsc --noEmit` | Passed | TypeScript completed with exit code 0. |
| `npm run build` | Incomplete | Compilation, type/lint validation, and static page generation completed. The command stopped responding at “Collecting build traces”; it was interrupted and returned no final success result. |
| In-memory mocked checks | Passed | Estimated caption grouping, WebVTT formatting, aligned-caption conversion, malformed-alignment rejection, and ElevenLabs HTTP 402 guidance passed with `fetch` stubbed in-process. No provider request was sent. |
| Live health | Passed | `/api/health` returned `status: ok`; database, auth, OpenAI text/images, ElevenLabs, and private storage report configured. Email, Inngest, and Instagram report unconfigured. |
| Authenticated dashboard | Passed | Dashboard opened with the existing session, showed one draft, and status filters showed the expected empty state for Ready. |
| Unapproved draft video gate | Partial / copy mismatch | Video generation controls were disabled, as required, but the page copy said “Your approved storyboard is ready” for the draft without an approved storyboard. |
| Existing storyboard | Partial | An approved storyboard opened and displayed five scenes; the latest-storyboard API returned the same approved record. Approved edit and approval controls were correctly read-only. No new edit was saved. |
| Existing generation restore | Partial / issue found | Latest-generation API restored saved estimated captions and reported `rendering: true` with no MP4 URL. No retry or new provider call was made, so completion and whether the state is stale remain unknown. |

There is no automated test script or test suite in `package.json` or the repository test files. The mocked checks above ran as a one-off in-memory `tsx` command and did not change project code.

## Feature matrix

| ID | Feature | QA result | Evidence or remaining work |
| --- | --- | --- | --- |
| F00 | Local idea-to-video prototype | Not rerun | Historical prototype evidence is separate from the hosted app; no prototype workflow was repeated in this run. |
| F01 | App foundation and Cinema UI | Partial | Homepage, dashboard, settings, and core project routes load. TypeScript and ESLint pass. Production build did not return a final result; responsive and accessibility coverage is incomplete. |
| F02 | Accounts and private sessions | Partial | Existing authenticated session works; sign-in and sign-up redirect an already signed-in user to the dashboard. Fresh sign-up, signed-out form submission, verification, recovery, and disabled-account cases were not exercised. |
| F03 | Private projects and idea drafts | Partial | Existing draft and idea fields survived refresh in the earlier live check. Create, rename, delete, validation, ownership isolation, and forced save-error recovery were not exercised. |
| F04 | Project library pagination | Partial | First page and status filters work with the single existing project. Page two, duplicate merging, and retry cannot be verified without more than 20 owned projects; no sample projects were added. |
| F05 | OpenAI brainstorming | Blocked for live generation | Provider configuration and an API route are present; prior generic provider smoke evidence exists in `PROJECT_STATUS.md`. No new paid OpenAI request was made, so the signed-in generation flow remains unverified. |
| F06 | Storyboard generation, editing, and approval | Partial | The saved approved storyboard loads with five scenes and is read-only. The unapproved edit/save/refresh path was not exercised because there is no suitable existing unapproved storyboard; no record was changed. An earlier unapproved-draft check showed the video gate disabled, but its copy falsely claimed an approved storyboard was ready. |
| F07 | Conversational storyboard/video revisions | Not started | No revision route or complete revision workflow is present. |
| F08 | Narration and timed captions | Blocked | The previous signed-in ElevenLabs request returned HTTP 402. No repeat call was made. Durable narration and caption playback were not verified. |
| F09 | Durable jobs and recovery | Partial / issue found | Existing saved job metadata and caption cues restore. The record reports rendering with no final video URL; polling, cancellation, crash recovery, and completed output were not verified. |
| F10 | Scene visuals and silent MP4 | Partial / blocked for paid generation | Silent-video flow and saved estimated captions exist. The current saved job has no MP4 URL and reports rendering. No new OpenAI scene-image request or render was triggered; MP4 playback/download and no-audio-track acceptance remain open. |
| F11 | Caption editing and video revisions | Not started | No caption-editing or video-revision workflow is present. |
| F12 | Private media storage and access | Partial | Health reports R2 configured; earlier direct R2 access evidence is recorded in `PROJECT_STATUS.md`. App-level playback, download, expiry, and unauthorized-owner cases were not exercised because there is no completed media output to inspect. |
| F13 | Personal preferences | Not started | Settings renders, but persisted timezone and future-project preference workflows are not present. |
| F14 | Instagram connection and publishing | Blocked | Instagram is unconfigured and the settings UI disables connection. No Instagram API route is present. |
| F15 | Scheduling and schedule management | Not started | Scheduling routes/workflows are absent; Inngest is unconfigured. |
| F16 | Homepage, accessibility, and responsive polish | Partial | Homepage and FAQ disclosure work; dashboard and project pages load. Prior dashboard overflow evidence remains, and keyboard, screen-reader, and supported viewport coverage is incomplete. |
| F17 | Security, recovery, and production launch | Partial | This run confirms the app and database health only. Recovery, two-account isolation, abuse limits, backup restoration, outage handling, and deployment were not tested. |

## Follow-up priorities

1. Investigate why the saved generation remains in `rendering` with no MP4 URL, then verify it using the existing job without starting duplicate provider work. Correct the unapproved-draft video page’s misleading “approved storyboard is ready” copy.
2. Resolve the ElevenLabs HTTP 402 account issue before testing narration persistence and playback.
3. Once test data is available, verify page two and the unapproved storyboard edit/save/refresh path.
4. Complete responsive/accessibility checks and add an automated test suite for owner isolation, approval gates, generation restore, and failure recovery.
