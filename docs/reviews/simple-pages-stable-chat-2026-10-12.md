# Stable AI chat and simpler learner pages

Scope: staging-redesign and its hosted preview, as requested by the user.
No production/staging publication, backend changes or account-data edits.

## AI chat

The app content column scrolled a viewport-sized chat while the composer was
sticky on desktop and fixed on mobile. The mobile navigation stylesheet also
reserved 124px of bottom clearance even when chat hid the bottom navigation.
Message scrollIntoView could move ancestor scroll containers.

A bounded flex layout now keeps the navigation header and composer outside the
conversation scroller. Chat alone scrolls. Automatic scrolling targets that
container and follows replies only when the learner is near the bottom; sending
a question resumes following the latest message. The composer has a bounded
draft height, safe-area padding and 44px navigation targets. The original chat
modes, model/commission choices, speech, saved replies and rendering remain.

Follow-up: the user requested the original welcome composition. Restored the
large centered logo, Ask Pariksha AI heading, original tagline and commission
selector; removed the small header branding introduced during stabilization.
The welcome centers within the available conversation area. Browser checks at
320/390/768/1440px confirm that wheel scrolling does not move the welcome when
it fits, while long conversations scroll independently and preserve the docked
composer and reading position. Type checking and the student build pass.

## Profile and Current Affairs

- Profile has a direct heading and fewer decorations. Removed the repeated daily
  practice/goal promotion already available on Home. Overview keeps avatars,
  summary metrics and the three most-practised subjects; the existing My Progress
  action opens detailed results. Preferences, exam interests, account editing,
  membership, support and sign-out are retained.
- Current Affairs has a smaller masthead and date/search/saved/reading controls.
  Exam, paper and source selections are available under native More filters,
  with an active-filter count. Story quizzes, sources and reader navigation remain.

## Validation and limits

Type checking, 368 frontend tests and student build passed. Existing filter tests
now open More filters before selecting an exam. Profile checks at
320/390/768/1024/1440px exercise all sections, both themes, preference saving,
editing focus, sign-out and sidebar widths. Current Affairs checks at 390/1440px
exercise direct questions, feedback, shorts and reader return navigation.

Chat browser checks at 320/390/768/1440px use a 70-paragraph reply, manual scrolling,
a delayed second reply and a 500px viewport with a long draft. Header/composer
bounds stay fixed during conversation scrolling; new replies preserve the reading
position and the composer remains at the viewport bottom. Both themes and
horizontal overflow were checked. Integrations/auth are mocked; resizing is not
a physical iOS/Android keyboard test or a live AI-quality evaluation.

Rollback: revert this source commit on staging-redesign and republish its preview.
No migration or stored preference changes require rollback.
