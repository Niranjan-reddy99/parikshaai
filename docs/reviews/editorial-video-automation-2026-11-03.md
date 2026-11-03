# Editorial video automation — 3 November 2026

## Request and scope

The founder requested explanatory-journalism video editing for ParikshaGPT concepts/questions on Instagram and YouTube, and selected **Telugu narration with English exam terms**. The new standalone `tools/video-studio` builds original diagrams and editing sequences, rather than copying Vox assets or visual branding. Existing source work remains on staging-redesign, with selective integration to staging only.

## Implemented

- A standard-library Python CLI: validate, prepare speech requests, narrate through an explicitly configured command adapter, build and batch.
- Structured reviewable lesson inputs and five visuals: receipt, measured line/bar charts, equations with marker sweeps, multiple-choice question and takeaway.
- Deterministic GSAP animation and local licensed fonts/logo. Portrait and landscape templates.
- Two original Telugu scripts: inflation versus price level, and percentage base changes. Illustrative data is labelled; neither is claimed to be an official PYQ.
- Narration segments measured with FFprobe; caption groups follow their actual start/end. No invented word-level synchronisation. Unchanged speech requests reuse cached files.
- Missing/partial narration, wrong-language declarations and unreviewed content fail production assembly. Silent draft exports explicitly require preview mode. Review declarations still need honest human approval; code cannot independently prove pronunciation, source correctness or language.
- MP4 rendering after full HyperFrames checks, SRT for actual audio, caption text and job metadata. No external provider call occurs during playback/render.
- A manual GitHub review-render workflow with read-only repo permissions and seven-day artifacts. No push/cron trigger, social upload or automatic production promotion. Default-branch workflow discovery remains a limitation while the workflow exists only on staging/development.

## Verified locally

- 15 Python unit/integration tests pass, with inert local synthetic audio fixtures and no real voice-provider calls. Arithmetic, validation, safe identifiers, chart baselines, review/audio gates, measured timing, speech caching, escaping, timestamps and batch skip behaviour covered.
- Both draft lessons built by the batch runner; default production batch skipped both unapproved lessons.
- Portrait visual preview: full HyperFrames check passed, no runtime/layout errors, 64/64 sampled text-contrast checks passed.
- Landscape visual preview: full check passed, no layout issues, 64/64 sampled contrast checks passed.
- Measured-caption integration with synthetic fixture audio: full check passed, no layout errors, 65/65 contrast checks passed. Informational occlusion notices correspond to outgoing scene text being covered during deliberate crossfade transitions. Synthetic audio is not speech; silent-audio warnings are expected for that private test fixture. It is not included in the public review clip.
- Source formatted with Ruff/Prettier; manual workflow YAML parsed and confirmed to have no push/cron trigger.
- A 48-second 1080×1920 H.264 visual preview rendered and its scene snapshots inspected. Only expected visual-preview warning is missing sound.

This does not establish real Telugu speech quality, OAuth success, public social publication, platform scheduling, viewer acquisition or conversions. No full frontend/backend suite was rerun because learner application/runtime code and dependencies were unchanged.

## Voice blocker

`hyperframes auth status --json` returned configured=false. The applied HyperFrames media-use skill requires a voice-provider sign-in preflight and waiting for the user when unconfigured. The local Kokoro route does not support Telugu and was not substituted. No existing paid model credential was used. The command adapter is intentionally unconfigured; provider voice availability, account eligibility and actual pronunciation remain to be verified after authorisation.

The user can supply authorised recorded/provider-generated segment audio in the documented metadata shape, or complete one-time authorisation for the chosen multilingual provider. The media-use workflow's self-contained HeyGen TTS helper is an example adapter, not a claim of a configured or tested Telugu service. Secrets must stay outside committed files and the learner frontend.

## Publication and deployment

No Instagram or YouTube account is connected, and no messages/posts have been sent. The review MP4 and storyboard are placed under `docs/previews/social/editorial-inflation` for browser access through GitHub because workspace attachment links failed in this chat. The source and example workflow are selectively integrated into staging, with no production or website deployment needed for this standalone tool.
