# Profile portraits and actionable current-affairs revision

Scope: `staging-redesign` preview. Eight original bundled SVG portraits support
both desktop and mobile profile views. The shared picker previews a choice,
requires Save avatar before persisting, reports failures and permits retries.
It writes only `pariksha_avatar_id` in Supabase user metadata. Known IDs resolve
to same-origin assets in the authentication adapter; navigation already uses
that adapter's photo URL. Unknown IDs fall back to the existing account photo.
Account photo clears the portrait preference without deleting an uploaded or
provider photo. Uploading a new photo on mobile clears a selected portrait and
now checks the metadata update result before claiming success.

No external avatar service, generated-photo claims, storage bucket migration,
subscription modification or manual account/database write. Supabase metadata
changes happen only when the signed-in user presses Save avatar. Existing
display names and uploaded/provider photo metadata are retained. No changes to
bottom-navigation or question-navigator placement.

The current-affairs sidebar now offers related PYQs only when actual linked IDs
exist. Otherwise, when a valid supplied article quiz exists, it offers Try a
quick check and opens that quiz directly. When neither action exists, the
inactive practice card is absent. Reading guidance remains informational.

Validation: 342 frontend tests across 37 files pass. TypeScript and the preview
student build pass. Browser checks at 320, 390, 768, 1024 and 1440 px cover light
and dark themes, loading all eight SVGs, selection, mocked save and overflow.
Unit checks cover valid IDs, provider-photo fallback, explicit writes, failed
save/retry, preference restoration and the current-affairs quick-check action.
Actual Supabase account writes, live cross-device persistence and device photo
uploads have not been exercised. No live test account was altered.

Rollback: revert this source commit on `staging-redesign`, then redeploy the
preview. The optional user metadata key is inert under earlier clients, which
continue to use the retained account photo. No data rollback is required.
