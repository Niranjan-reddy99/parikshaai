# AI chat header cleanup

On staging-redesign, removed the Unlimited Queries badge, History control and
Guide control requested in the screenshot. Removed the automatic AI guide tour
and its local UI state so it does not reopen after the Guide is removed. The
shared tour component remains available to other features.

Back and the active-conversation New chat action remain. Chat requests, model
selection, voice input, bookmarks, commission scope, and backend access/limits
are unchanged. No messages, stored preferences or production data were deleted.

Validation: TypeScript and student build passed. Mocked Chromium checks at 320,
390, 768 and 1440px in both themes verified absence of the controls, sending a
query/receiving a fixture reply, starting a fresh chat, Back and no horizontal
overflow. Live AI/provider requests were not used. Preview-only publication;
rollback by reverting this source commit and republishing the redesign channel.
