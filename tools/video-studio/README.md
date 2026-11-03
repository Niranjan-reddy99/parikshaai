# ParikshaGPT editorial video studio

A standalone, original explainer-video pipeline for TGPSC/APPSC concepts and questions. It uses annotated receipts, measured charts, marker sweeps, worked equations, multiple-choice reasoning and a takeaway. It takes inspiration from explanatory journalism; it does not copy Vox graphics, branding, footage, scripts or voices.

**Status:** editing/assembly and batch rendering implemented. Telugu narration can be imported or generated through an explicitly configured provider adapter. No voice account, Instagram or YouTube publisher is connected. A silent preview is never marked publish-ready.

## What is automated

`Reviewed lesson JSON → Telugu narration segments → measured timing → animated edit + captions → MP4 + SRT + post text`

- Inputs are structured lesson/storyboard data, not an arbitrary PDF automatically turned into a verified documentary.
- Two original draft examples: inflation versus price level; percentage base changes.
- Five reusable visuals: receipt, line/bar chart, equation, question and takeaway.
- Portrait 1080×1920 for Reels/Shorts; landscape 1920×1080 for other YouTube edits.
- Narration is measured with FFprobe, and caption boundaries follow actual segment files. No invented word-level timing.
- A provider-command adapter can generate segments, cache unchanged speech, and emit audio metadata. It never silently switches language/provider.
- Review gates stop a draft or missing/partial narration being assembled as production-ready.
- A manually triggered GitHub workflow renders **silent review drafts only**, with no platform credentials, automatic schedule or social publication.

Topic research, factual/source and Telugu-language approval, authorised voice setup, and final publication remain explicit steps. Arbitrary topic-to-script AI generation is not connected by this implementation. Generated scripts can populate this format after review.

## Run locally

Requirements: Python 3.11+, Node.js 22+, FFmpeg/FFprobe and Chromium/Chrome. The Python runner uses the standard library. HyperFrames is pinned to 0.9.0 and invoked through npx; it is not added to the learner application's dependencies. Render and GitHub Actions usage can consume machine resources or plan allowances.

```bash
# Verify manifests and pipeline logic.
python tools/video-studio/studio.py validate tools/video-studio/examples/inflation.te.json
python -m unittest discover -s tools/video-studio/tests -v

# Build an explicitly silent, unapproved animation preview.
python tools/video-studio/studio.py build \
  tools/video-studio/examples/inflation.te.json \
  --out /tmp/pariksha-inflation --preview

# Add --render to check and export it to /tmp/pariksha-inflation/review.mp4.
# Set HYPERFRAMES_BROWSER_PATH to an installed Chromium/Chrome when necessary.

# Build all draft examples, or add --render for batch MP4 export.
python tools/video-studio/studio.py batch \
  tools/video-studio/examples/queue.json \
  --out /tmp/pariksha-batch --preview
```

Without `--preview`, the batch skips unapproved lessons. Approved lessons still need complete narration files; it does not make silent production videos.

## Telugu narration connection

The example scripts are Telugu with English exam terms. A provider must support the requested language. HyperFrames authentication was checked during implementation and was unconfigured. The bundled local Kokoro route does not support Telugu; it was not used as a substitute.

The HyperFrames media-use workflow requires its sign-in preflight before generating provider speech. Authorise the chosen voice workflow on the machine doing production. Do not paste passwords, refresh tokens or API keys into lesson JSON, source or chat. Do not assume switching Instagram to a professional account authorises an unrelated voice provider.

`voice-adapter.example.json` is deliberately **not configured**. Once a supported provider is authorised, set the explicit argv command and language declaration in a private adapter configuration. The example references HyperFrames' self-contained `heygen-tts.mjs` helper: choose an installed, authorised helper path, not a guessed path. The helper's actual Telugu voice availability, pronunciation and account eligibility must be checked; these were not verified live. A different authorised Telugu provider can implement the same text-file → WAV interface. Credentials should come from that provider's official login/environment, never command arguments committed to the repo.

```bash
# Prepare a provider-neutral request with stable segment IDs.
python tools/video-studio/studio.py speech-request \
  tools/video-studio/examples/inflation.te.json --out /tmp/speech-request.json

# After authorising/configuring a provider, generate measured files.
python tools/video-studio/studio.py narrate \
  tools/video-studio/examples/inflation.te.json \
  --adapter /private/path/voice-adapter.json --out /tmp/inflation-audio

# Import recorded or provider-generated segments and build a narrated preview.
python tools/video-studio/studio.py build \
  tools/video-studio/examples/inflation.te.json \
  --audio-meta /tmp/inflation-audio/audio-meta.json \
  --out /tmp/narrated-inflation --preview --render
```

Imported metadata shape:

```json
{
  "language": "te",
  "voices": [
    {"id": "hook-1", "path": "hook-1.wav"},
    {"id": "hook-2", "path": "hook-2.wav"}
  ]
}
```

Supply **all** narration segment IDs from the chosen lesson. The runner measures actual files, rather than trusting a declared duration. One speech segment is one caption group. Split long sentences into short natural segments before voice generation. Review pronunciation and real playback; declaring `language: te` cannot itself prove that an audio file contains Telugu.

After fact/language review, an operator can set the lesson's `review.status` to `approved`, record reviewer/time, and explicitly confirm `facts_checked` and `language_checked`. Only then assemble without `--preview`. Re-review after content changes. `ready_for_manual_publish` means automated checks/render finished; it is not a social upload or independent fact verification.

## GitHub review render

The `Render video review drafts` workflow is manual (`workflow_dispatch`) and allows the staging/development branches only. It checks the pipeline, renders an example and uploads a seven-day artifact. It does not run on every push or publish to social platforms. Because this workflow is not being added to production `main`, GitHub's default-branch workflow discovery may not yet expose its Run workflow button; local rendering remains available. Do not change production just to make that button appear.

## Generated files

| File | Purpose |
| --- | --- |
| `index.html`, `studio.css`, `timeline.js`, assets | Editable, deterministic HyperFrames composition |
| `speech-request.json` | Script segments for the configured voice provider |
| `captions.srt` | Actual measured caption timing; empty in silent previews |
| `post.txt` | Caption draft and profile-link call to action |
| `job.json` | Review, language, duration, timing mode and publication state |
| `review.mp4` | Export after checks pass and rendering completes |
| `batch-report.json` | Built/skipped status for each queued lesson |

Keep output directories outside source assets/examples/tests. `.env`, generated audio, render output and caches are ignored. Prefer durable private object storage for real voice files and future publishing queues; do not use temporary Render disks as a permanent media library.

## Verification and limits

Tests cover original arithmetic, malformed lesson data, invalid/duplicate identifiers, zero-baseline bar charts, missing/partial or wrong-language audio declarations, review gates, measured nonoverlapping captions, speech caching, escaping, timestamps and draft-batch behaviour. Test audio is synthetic fixture data and is never presented as a real Telugu voice.

Full HyperFrames checks and visual inspection are required for each new or materially changed template. Automated layout/contrast checks are not a factual review or proof of live OAuth/provider/publishing delivery.

No application frontend, backend, pricing, membership or production deployment is changed by this tool. Publishing adapters and social OAuth remain separate future integration work.

## Assets

All lesson copy, data illustrations and diagrams are original. The existing ParikshaGPT logo is reused. Manrope and Telugu font licence files are in `assets/`. GSAP's original licence header is retained in the local vendor file; its standard licence is linked in that header.
