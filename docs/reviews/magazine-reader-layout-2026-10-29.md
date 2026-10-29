# Magazine reader layout and copy

The reader now separates issue information, page controls and invitation access.
On desktop the reader occupies the left column and a compact access card sits
alongside it. On mobile the reader comes first; an unlock link jumps to the
access card below it. The last sample page also links to the unlock steps.

The access card explains three steps: get a personal link, invite two new
friends who verify their email, and read the complete issue. Real referral
progress sits immediately above the copy/check buttons. Once unlocked, the card
confirms full access and removes the invitation prompt. Detailed eligibility
rules use an expandable disclosure. The long implementation footnote is replaced
by “Online reading only · For personal study.” A single-issue catalogue no longer
shows a redundant issue selector.

Verification:

- 495 frontend tests passed; type check and magazine-enabled learner build pass.
- Chromium review at 360, 390, 768 and 1440px covered guest and signed-in fixture
  states, zero/one/two verified friends, light/dark themes, issue navigation,
  preview-end actions, text view, and the existing sign-in dialog. No outer
  horizontal overflow or uncaught page errors. Controls have 44px minimum height.
- Browser checks used fictional accounts, mocked API responses, and a locally
  watermarked page from the supplied booklet. No real login/referral credit or
  unlock was performed. A separate full-app mobile check confirms routing and
  sign-in dialog integration with the actual app styles.

Existing access checks, private storage, referrals, watermark rendering and
feature flags are unchanged. This frontend update is prepared on
staging-redesign for staging integration only. No dependencies were added.
