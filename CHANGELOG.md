# Changelog

Plain-language history of real changes to this project. Newest first. This only
records changes that affect what the app does, how safe it is, or how the codebase
is organized — not every commit.

## 2026-12-19 — Test Series: hall tickets, reminders, district rank and promotion across the site (not live yet)

### Added
- After registering, students get a hall ticket with a roll number (like G2-00427), their district, date and start window. They can save it as a picture, share it on WhatsApp or Telegram, add the test to their phone calendar, and turn on reminders.
- Reminder notifications to registered students the day before a test and about 35 minutes before it opens. Each reminder goes out once.
- The result page now also shows the student's rank inside their own district.
- The mock tests are promoted only when one is actually scheduled: a card at the top of the signed-in home page, a thin bar and a "Free All-AP Mock Tests" section on the landing page, "Free mocks" in the landing menu, a strip on the Group 1 and Group 2 paper pages (app and Google pages), and square and tall poster pictures the owner can download for WhatsApp status and Instagram.
- On computers the Test Series page has a side column with the next test's countdown and links to previous papers; on phones a Register button stays at the bottom of the test page. Labels carry Telugu next to English.

### Changed
- The daily Test Series job now runs every 5 minutes between 7:30 AM and 10:25 PM so reminders go out on time. This needs the updated database change, which has not been applied yet.

## 2026-12-19 — Test Series: student screens and owner screen for APPSC Group 1 and Group 2 (not live yet)

### Added
- A Test Series page in the menu, open to everyone, with an APPSC Group 1 / Group 2 switch and four tabs: Upcoming, Live now, Results and My tests. When nothing is scheduled it says the next mock will be announced there, with no made-up dates.
- Each test has its own page to share (parikshagpt.in/test-series/<name>) with date, start window, time allowed, marking, results time, a countdown and the real number registered. Students register with one tap (district, English or Telugu explanations, and whether their name shows on the rank list).
- A full-screen exam: the clock follows the server, answers save every minute and whenever the phone goes to the background, they are also kept on the phone if the internet drops, there is a question grid with answered / marked / skipped colours, and the test submits itself when time ends.
- The result page: rank, marks, percentile, right / wrong / left, time, comparison with the topper and the average, subject-wise marks with the weakest subject picked out, a review of every question with filters and Telugu explanations, the top-100 rank list, and a rank card picture to share on WhatsApp.
- After results, a student who missed the test can write it as practice; the score shows straight away and does not change anyone's rank.
- An owner screen in the admin app: create a test, pick its Group 1 or Group 2 series, fill the paper from checked bank questions of the chosen papers (each subject keeps its share; repeated questions and ones used in earlier tests are left out), fix any key or explanation, then lock it.

## 2026-12-18 — Current affairs: stricter story choice, up to 12, regional papers as backup (not live yet)

### Changed
- The daily current affairs now put quality before quantity. A story is picked only if it fits a real syllabus topic with a fact an exam could ask; crime, raids, protests, political visits, film news, daily prices, temple crowds, local civic events and routine match results are left out. The AI is no longer told to fill a full list, and a weak spare story never pads a thin day: such a day simply publishes fewer stories.
- A day can now have up to 12 stories (7 national, 5 Andhra Pradesh / Telangana) instead of 10. This needed the database limit on story numbers raised from 10 to 12.

### Added
- On days with too few good AP or Telangana stories, the build also reads Deccan Chronicle (its AP and Telangana sections only) and Hans India, and picks again from their stories. On normal days these papers are not read. For state stories they count as a trusted source on their own, the way The Hindu does.

## 2026-12-18 — Current affairs cards are more exam-first (not live yet)

### Changed
- Each story in the phone swipe reader now shows, under the headline, which exam papers it belongs to (for example "TGPSC Gr-I P-III · Gr-II P-II · UPSC GS-II"). The line is built from the story's exam tags and syllabus area, not written by the AI. APPSC shows only "Gr-I & II Mains" until its paper numbers are checked.
- A "Practise N past questions" button on the card opens past questions on the story's syllabus topic (sign-in first for signed-out visitors).
- The card is shorter: the summary paragraph only appears when a story has no key facts, "Remember" is hidden when it just repeats the headline's name, and "Why it matters" is replaced by one line on how the exam can ask it.
- The daily writer is told that "Remember" must add something the headline does not say, and to keep the exam line to 20 words.

## 2026-12-18 — Mock exam handles a dropped connection (not live yet)

### Fixed
- In a full mock exam the app loads questions 20 at a time. If the internet dropped during that load (for example while the phone was put down), the error went unhandled and the Next button could keep spinning with no message. PostHog showed this happen to a student on 17 Dec, though the app recovered by itself that time. Now the exam shows "Could not load the next questions. Check your internet. Your answers are kept." with a Try again button. It also retries by itself when the connection comes back or the student returns to the app, and it no longer keeps re-requesting while the phone is offline.

## 2026-12-17 — Current Affairs link stays in the menu (not live yet)

### Fixed
- The Current Affairs link in the side menu sometimes went missing. It only appeared after the server confirmed there was an edition, so it was hidden while the server was slow to answer, and one failed check hid it until a later check worked. Now the link shows straight away, a failed check keeps the last good answer, and only the server itself saying there is no edition hides it.

## 2026-12-17 — Paper pages lead to practice (not live yet)

### Changed
- On the public paper pages and exam pages, the sample questions can now be answered: tap an option to see if it is right, with the explanation. After three answers a short box offers the full paper. PostHog showed visitors came to study but every practise button sent them to the home page, so none started.
- "Practise" buttons now sit at the top of each paper page, in the header, and next to "Open" in each exam page's paper list. They say plainly whether the paper is the free one for that board or part of Premium (₹299 for 6 months), and link to the free paper when it is not.
- Tapping Practise without being signed in now opens the Google sign-in box named for that paper, and after sign-in the student lands straight on that paper instead of the home page and welcome screens. Closing the box takes them back to the paper page.

## 2026-12-17 — Test Series: free ranked open mocks, server side (not live yet)

### Added
- The server side of the new Test Series: students register for a free open mock, start any time inside a start window (e.g. 9–10 AM) and get the full time from their own start. Answers are autosaved, and correct answers never reach the phone before results. A scheduled job scores everyone on the server after the last student's time is up and publishes rank, percentile, subject marks, a top-100 leaderboard and a question-by-question review at the set results time (e.g. 9 PM), with a notification. The owner can build a paper from bank questions or new ones, check it and lock it.
- Five new database tables and a scheduled job for this. The database change has not been run on the live database yet, and the student screens come next.

## 2026-12-16 — Faster discovery of new pages by search engines (not live yet)

### Added
- After every deploy the site now tells Bing (and the other search engines that use IndexNow) which pages are new or changed, instead of waiting for them to come and look. ChatGPT search and Copilot use Bing. On the evening current-affairs run it sends only that day's new pages. Google does not take part in IndexNow; it still reads the sitemap.
- The footer of the main pages now links the exam pages (TS SI & AP SI, TSPSC Group 1/2/3, APPSC Group 1/2, AP High Court, TS Constable), so Google finds them from the pages it visits most. On phones the footer sections now fold up: each is one row you tap to open, so the footer stays short. The links stay in the page, so search engines still see them.

## 2026-12-16 — More Google and AI-search traffic (not live yet)

### Added
- One page per exam that lists every paper of that exam, for example "TSPSC Group 2 Previous Year Question Papers with Answers". Students search for the exam, not for one paper, and we had no page for those searches (Search Console showed us at positions 28–53 for them). Each page has the paper list, the subject split and most-asked topics across all papers, solved sample questions and FAQs. 14 pages are made automatically from the papers we have (TSPSC Group 1/2/3 and AEE, APPSC Group 1/2, DEO, ATWO, EO Grade 3, NTR University Junior Assistant, AP High Court, TS Constable, UPSC Prelims and CAPF). New papers join their exam's page automatically.
- PostHog now records visits to the static paper and current-affairs pages, so we can see which Google pages bring sign-ups and payments. Before this, those visits were invisible.
- `llms.txt` (the summary file AI answer engines read) now lists every exam page and paper page.

### Changed
- Paper page titles now say "Previous Year Question Paper with Answers", the words people search with, and each paper page links to its exam's page.

### Fixed
- Several pages claimed every answer is checked against the commission's final key, and paper pages said every full paper is free to practise. Neither is true: many keys are our own (marked unofficial in the app), and one paper per exam board is free. The wording now says exactly that.

## 2026-12-16 — Police SI page rebuilt for Google (not live yet)

### Changed
- The /police-si-pyq page now targets what students search for ("TS SI previous year question papers with answers"). It lists all 11 TS SI and AP SI papers (2016–2023) plus the 4 TS Constable papers, each linking to its solved-paper page, shows question counts and whether the answers follow the board's final key or our own (unofficial) key, and the most-asked subjects across those papers. It also has a Telugu line, a new title and description, and its own FAQs. Two wrong claims were removed: that every key is checked against the official key (only 5 of the 11 SI papers are), and that nothing is in Telugu. No PDF download, by choice. The list is kept by hand in one file, so it must be updated when a police paper is added or renamed.

## 2026-12-16 — Student-reported questions (live in the database)

### Fixed
- 4 questions that students reported as "wrong answer" really had a wrong key: TSLPRB SI 2018 Arithmetic & Reasoning Q52 (SUW), Q53 (YRVQJ) and Q100 (6), and TSLPRB SI GS 2022 Q29 (75 minutes). Keys corrected, and their explanations cleaned up: the old "Note: the recorded key shows…" lines are gone, and Q100's explanation now includes the survey details it depends on. The Madras Native Association explanation now says 1852 (it said 1849). All logged in `question_repairs` (source `owner_review_2026_12_16`).
- TSLPRB SI 2018 prelims: 12 questions that couldn't be answered without the original paper are now complete, using the owner's copy of the question paper. Q80, Q82, Q83, Q90, Q93 and Q94 now show their figures, and Q95–Q96 show the heat-index table. The pictures are cut from the paper with the pen marks removed and stored in `question-images/TSLPRB_SI_PRELIMS/2018/`. Q89 now carries the coding rule, and Q98–Q100 carry the survey details. Each key was worked out again from the figures and all were already right. Eight new step-by-step explanations were written. Q81 (number crosses) is hidden for review, because no rule fits all its figures for certain.
- 39 questions marked "explanation contradicts the answer" were read in full (question, options, key, explanation) and put back for students. Their keys were right. Most were false alarms: the checker read "Statement A is correct" as "the answer is A". One explanation really was wrong (TSPSC Group 2 2024 Paper 4 Q73, Telugu identity) and was rewritten. About a dozen other explanations got small fixes: "Option B" where they meant "Statement B", one made-up figure and two made-up dates removed, the GCI 2016-17 topper added, and TSPSC CDPO Q41's broken option labels cleaned. Still hidden: APPSC ATWO 2025 Q137 (its graph is missing) and TSPSC CDPO 2023 Q31 (two of its options are both right for September 2022).
- 6 questions the commission had deleted were still treated as normal questions, with an answer, an explanation and a place in mock scores, even though their own text said "deleted by the commission": UPSC Prelims GS 2026 Q64, APPSC Group 2 Prelims 2023 Q127, Q130 and Q144, APPSC FSO 2025 Q36 and APPSC EO Grade 3 2025 Q111. They are now marked deleted, so students see the "deleted by the commission" note and they don't count in the score.
- The last 12 doubtful questions were read in full and settled:
  - 4 keys corrected:
    - TSLPRB SI Mains GS 2018 Q28 → B (Article 324(2) covers the appointment).
    - TSLPRB SI Mains GS 2018 Q132 → A (the Reason is plainly false).
    - TSPSC AEE Civil 2023 Q48 → D (all three statements are wrong).
    - TSPSC AO 2023 Q138 → C (both sentences are correct).
  - TSPSC CDPO 2023 Q31 now accepts both Chhattisgarh and Himachal Pradesh, which were both in the September 2022 decision.
  - TSLPRB 2018 Q141's garbled question was rebuilt as "who may direct that an Act of Parliament shall not apply to a Scheduled Area" (Governor).
  - Q191's cut-off option now reads "P. Laxma Goud".
  - All of these have new explanations and are logged in `question_repairs`.
  - 5 are hidden until the original paper is checked, because what we stored doesn't match any key: TSLPRB 2018 Q147 (no option is right as stored), TSLPRB 2016 Q40 (statements mixed up with another reserve), TSPSC Group 4 2023 Q104 (says the Supreme Court impeaches the President), and APPSC ATWO 2025 Q136–137 (data and graph missing).

### Fixed (code, not live yet)
- The answer-vs-explanation checker no longer counts "Statement A is correct", "Conclusion B is correct", "Assertion …" or "Reason …" as naming an option, so statement-type questions stop being hidden by mistake. A real "Option C is correct" in the same text is still caught.

## 2026-12-15 — Question fixes (live in the database)

### Fixed
- 16 questions had a wrong answer key, so students picking the right answer were marked wrong (7 in UPSC Geo-Scientist 2026, 4 in AP High Court English/reasoning, 2 in UPSC CAPF 2025, and 1 each in UPSC CDS-2 2025, APPSC FBO 2025 and APSLPRB SI 2018). Each was checked in full (question, options, key, explanation) and fixed; every change is recorded in `question_repairs` (source `owner_review_2026_12_15`) with the old key and the reason. Two explanations were rewritten (APSLPRB SI 2023 Q153 argued for the wrong statement; a floating-block physics one had a confusing line). Past answers are not re-scored.

## 2026-12-15 — After go-live (not live yet)

### Changed
- Leaving a Sprint game mid-way now asks "Leave this game?" in the game's own popup instead of the browser's plain "parikshagpt.in says" box. "Keep playing" is the default (Escape and tapping outside also keep playing), and the round clock stops while the popup is open.
- No browser pop-ups are left in the app. Ask AI's "voice typing doesn't work in this browser" message is now a small in-app notice, and the owner's "Delete Question" button asks "Delete forever?" with "Keep it" / "Yes, delete" inside the edit popup. (The "Leave site?" box on closing the tab during a mock test stays: browsers don't let any website change that one.)

### Fixed
- Uploading your own profile photo never worked: the storage folder it saves to was never created on the live database, so every try said "Could not upload the photo". The folder now exists (applied live), photos only (JPG, PNG, WebP, up to 3 MB), and each student can write only to their own folder. With the next release, an uploaded photo also stays after signing in again (Google used to overwrite it), a new upload deletes the old one, and it clears any illustrated avatar on the leaderboard too.
- The "came through Cloudflare without the Worker password" log line now shows that request's host, path and browser name, so we can tell who is sending it.

## 2026-12-15 — Review follow-ups (not live yet)

### Added
- The server log now says whether the Cloudflare Worker password works ("password OK", "PASSWORD MISMATCH", or "without the Worker password"), so a typo in either place is caught in minutes instead of students quietly sharing one request limit.

### Fixed
- Saving a mock test that was submitted before (for example the next day) saved nothing, because the backup save named the wrong uniqueness rule. It now uses the real one (student + answer ID), keeps answers already saved and adds only the missing ones. This bug was already on the live site.

On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Security: the smaller audit items (not live yet)

### Fixed
- Owner-only actions (admin pages, current affairs and review approval, Telegram controls, AI explainer mode) now also need the owner's email to be verified, and accounts are only linked by a verified email. Today every account signs in with Google, which always verifies, so nothing changes for anyone; this protects against email sign-up being turned on later.
- `FORCE_PREMIUM` and `DISABLE_EXAM_GATING`, which give everyone Premium for local testing, now do nothing on Cloud Run, and the "request from this computer" shortcut past the Premium check for AI is gone.
- The signed-in question list is now marked private, so a shared cache could never hand one student's Premium list to another.
- A made-up Telegram header no longer skips the request limit; only the real secret does.

### Added
- Website security headers: a content policy in report-only mode (it reports, blocks nothing), a rule that blocks camera and location use and keeps the microphone for Ask AI voice input, and "don't index" on the staging site.

On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Analytics: one sign-in counts once (not live yet)

### Fixed
- PostHog recorded `user_signed_in` up to 3 times for one sign-in, because Supabase repeats the sign-in signal as a page opens, so sign-in numbers were inflated. It is now sent once per student per browser tab, and the student's subscription and profile are also loaded once instead of up to 3 times. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Security: server libraries updated (not live yet)

### Changed
- Updated the backend's web framework libraries and image library to versions without known security holes: Starlette 0.52 → 1.10, FastAPI 0.128 → 0.136, python-multipart 0.0.22 → 0.0.34, Pillow 11.0 → 13.0, python-dotenv 1.0 → 1.2. FastAPI is held at 0.136 on purpose: newer versions change how routes are stored, which would quietly stop the public server from removing its admin addresses. setuptools stays below 82 because the Razorpay library still needs it; its remaining warnings are about install tools the live server doesn't run. All backend tests pass on the new versions. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Telegram: channel name without "@" now works (not live yet)

### Fixed
- Today's 6:30 PM post and 7 PM quiz did not reach the channel because the channel setting on Cloud Run was `ParikshaGPT` without the `@`, and Telegram answered "chat not found". The backend now adds the `@` itself and also accepts a pasted `t.me/...` link. On branch `claude/quirky-wozniak-z6r9lq`, not live yet; the live fix is setting `@ParikshaGPT` on Cloud Run.

## 2026-12-15 — Security: the request limit can no longer be dodged (not live yet)

### Fixed
- The limit of 120 requests a minute per visitor used an address the visitor's own browser or script writes, so a scraper could send a different made-up address each time and never be limited. The backend now only trusts addresses added by Google's servers or by Cloudflare. Reporting a current affairs card uses the same address. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

### Added
- An optional `TRUSTED_PROXY_SECRET` setting, plus an updated Cloudflare Worker in the Cloud Run guide, so the Worker can pass on the visitor's real address in a way nobody else can fake.

## 2026-12-15 — Security: visitors can no longer hide current affairs cards (not live yet)

### Fixed
- Anyone who wasn't signed in could hide a current affairs card from everyone by sending 3 reports with different browser names, and a script could hide a whole day's edition. Now only reports from 3 different signed-in students hide a card. Reports from visitors still reach the owner's email but never hide anything, and are capped at 20 per card. Checked the live data: no card has ever been reported or hidden. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Security: Ask AI only shows question-bank questions (not live yet)

### Fixed
- When the question bank had nothing on a topic, Ask AI asked Gemini to write 3 new questions and showed them like real exam questions. It now says "No questions found" instead, so Ask AI only ever shows real questions from the bank.
- A script with a Premium account could ask for the hidden "explainer" mode, which runs a paid AI answer on every request. Students are now always answered in questions mode; only the owner's accounts can still use explainer mode.
- Asking about a topic the question bank doesn't cover (for example "Riemann") said "No more questions — all questions have been loaded", as if some had been shown, and pointed to an Explainer Mode students can't use. It now says no questions were found on that topic and suggests syllabus topics; "no more questions" only shows when the topic really had questions.
- Ask AI requests now have size limits: the question box takes up to 2,000 characters, and long chat history is cut to the last 10 messages. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Security: reporting a question can no longer hide it (not live yet)

### Fixed
- One account could hide any question from every student by reporting it three times, or by sending other students' IDs. Now the report is tied to the signed-in student, each student can report a question once, a question is only hidden when 3 different students report it, a student can send at most 20 reports a day, and the note is limited to 500 characters. Checked the live data: no question was ever hidden this way. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

## 2026-12-15 — Security: Premium answers and leaderboard points (not live yet)

### Fixed
- A free account could learn the answer to any Premium question: the server said "right" or "wrong" for any question, so trying A, B, C and D gave the answer away, and the whole paid question bank could be copied this way. The server now only judges a question the student may open (their plan, the free papers, the free topic questions or their own Daily 10), the same rule as when they open the question itself.
- Leaderboard points could be made up: mock exam results with made-up question numbers were counted as right when the app said so, and answering the same question again and again earned points every time. The server now decides right or wrong itself, skips questions that don't exist, accepts at most 300 answers at once, and counts a question at most once a day per student (plus once more if the first answer was wrong and a later one is right).

## 2026-12-15 — Security: one payment can no longer be replayed (not live yet)

### Fixed
- One Razorpay payment could be sent to the server again later to restart Premium, so a single ₹299 payment could keep Premium running forever. Each order now counts once: the server marks it paid before switching Premium on, and a repeat (a double tap, a retry, Razorpay sending the same notice twice, or a deliberate replay) gets "already applied" with no extra days. If switching Premium on fails, the order is freed again so a retry still works. On branch `claude/quirky-wozniak-z6r9lq`, not live yet.

### Changed
- A student who buys again while their Premium is still running now gets the new days added to the days they have left, instead of starting from the day of payment.

### Added
- A security audit of the whole platform (code, live database, deploys) in `docs/SECURITY-AUDIT-2026-12-15.md`, with what to fix now, later, and not at all.

## 2026-12-14 — Project documentation brought up to date

### Changed
- New documentation in `docs/`, checked against the code and the live setup on 14 Dec 2026: how the parts fit together, every website page, every API address and who may use it, every database table and daily job, how things go live, where settings live, and which hand-run scripts are still useful. `docs/README.md` is the index.
- The main README and the facts in CLAUDE.md (architecture, files, commands, settings, AI model names) now describe today's setup: Cloud Run instead of Render, Supabase sign-in instead of Firebase, and the backend split into routers. The working rules in CLAUDE.md are unchanged.
- Old plans, reviews and the first project guide moved to `docs/history/`, marked as no longer kept up to date. No code changed.

## 2026-12-14 — Telegram channel auto-poster (owner approves every post)

### Added
- A Telegram bot that posts to the ParikshaGPT channel using only content the app already has, with no new AI cost. Every day once current affairs are published: the top 5 stories at 6:30 PM (headline, one key point, exam tags, a link to all stories), the day's MCQs as Telegram quiz polls at 7 PM, and 3 real past exam questions on the same topics at 8 AM the next morning. On Sundays at 6 PM it posts the week's questions the channel found hardest, with answers hidden until tapped. Telugu and English when there is Telugu, set by one switch.
- Nothing reaches the channel unless the owner taps Approve. About 6:10 PM the bot sends the owner a private preview of each post with Approve and Skip buttons; quiz questions can be switched off one by one. With no answer, nothing is posted, and a post approved more than 3 hours late is dropped. If there is nothing to post, the owner gets one "nothing to post today" message instead.
- Each post is saved in a new table before it is sent and after every message, so a rerun, a retry or a double tap never posts anything twice, and a post cut off halfway carries on where it stopped. A dry-run mode only writes to the log. The bot's token and the two chat IDs live only in the server's settings, never in the code.
- A "test now" call for the owner: it sends today's previews straight away, and each post goes out the moment it is approved, so the bot can be tried on a test channel without waiting for the evening.
- Long questions are never cut: if a question does not fit a Telegram poll, the full question goes as a message first and the poll just asks for the answer. Match-the-following questions are written out as List I and List II. Questions, options and explanations have a blank line between them so they are easy to read.

## 2026-12-14 — Daily current affairs notification and daily email

### Added
- Students now get one notification a day on their phone or laptop when the day's current affairs are published at 6 PM: "Today's current affairs are ready", with the number of stories and the quiz. If their Today's 10 streak is at risk, the same notification mentions it. The 7 PM Today's 10 reminder now only goes to browsers that got nothing that day (for example, a day the current affairs could not be built), so nobody gets two daily notifications. Each browser is marked before it is sent to, so a second publish run never sends it again.
- A daily email with the day's headlines, each linking to its story page, a "Read all and take the quiz" button, any papers added that day, and a link to Today's 10. It goes to every signed-up student who has not unsubscribed, between 6 PM and 10 PM, once per address per day, most recently active students first, with the one-click unsubscribe link mail apps show. It replaces the old "come back" reminder emails. It stays off until it is switched on, and at most 90 go out a day (the free mail plan's limit) unless that setting is raised.
- A "Get today's current affairs at 6 PM" card on the current affairs page and on the last screen of the phone swipe stories, for signed-in students whose browser can show notifications and has not turned them on. Closing it hides it for two weeks. Works in Telugu, light and dark.
- Students now get asked where they actually are, since almost nobody opens the Profile page: a popup on the home page ("Get today's current affairs every evening", with "Turn on notifications" and "Not now"), and the same card as above under the current affairs card on the home page. The popup asks at most three times, at least five days apart, never on top of another popup, and on a day it appears the plans popup waits for another visit. It doesn't appear where notifications are already on, blocked, or not possible (the Play Store app, and iPhone Safari unless the site is added to the home screen).

### Changed
- Notifications have one switch now. The Profile page had two ("Daily reminder" and "Updates"); it now has one "Notifications" switch that turns both on or off together. A browser that had only one of the two on counts as on. The Today's 10 results card now offers the same thing ("Turn on notifications").

## 2026-12-14 — Current Affairs: swipe stories on phones

### Added
- On phones, Current Affairs now opens as swipe stories: one story fills the screen and the student swipes up for the next, like short videos. Each card is all text, with no picture area since we have no pictures to show: the topic, the headline, the summary, the number to remember, the key facts and why it matters, with buttons for the full story, the quiz question on that story, and sharing. The last screen offers the day's quiz and the previous day. It opens at the first story not read yet, works in Telugu, light and dark, and marks a story read once it has been on screen for a moment.
- The × button (or the phone's back button) closes it and shows the usual list, and the phone remembers that choice; a "Swipe through the stories" button above the list opens it again. Laptops and tablets keep the list and reading pane as before.

## 2026-12-14 — Website: fresh light look

### Changed
- The public website has a new, lighter look. The top section is now light, with soft teal, sky and lilac washes instead of the dark panel. The headline is dark navy, the exam name keeps its see-through teal tag (as on the old dark design, with darker teal letters so it reads on the light background). Dark mode keeps a deep navy top section with the same layout and the same tag as before.
- The rest of the website matches it. Buttons and cards are flat with soft shadows instead of the raised "game" edges, every button uses one deeper teal that keeps white text easy to read, each section's small label above its heading is now a pill with a saffron dot, and headings are slightly lighter. The closing "Stop guessing" banner is now deep navy instead of teal.

### Fixed
- The "Daily current affairs" section on the website showed grey loading bars until the API server answered, which took 1–2 seconds and longer when the server had to wake up. The nightly website build (and every deploy) now also saves the latest day's headlines as a small file on the website itself, which shows at once. The section still asks the API at the same time and switches to its copy when it arrives, so an edition published after the build still shows. In a test with the API held back for 8 seconds, the headlines showed after about 1 second instead of 9.
- The practice demo at the top of the website showed an empty card for a moment between questions. The next question now slides in while the last one slides out, so the card is never empty.

## 2026-12-14 — Popups and phone menu: shared building blocks (step 1)

### Added
- Two shared building blocks, from the shadcn/ui collection: a popup and a side panel. They use our own colours, and they take care of the details each screen used to do on its own: keyboard focus stays inside while they are open, Escape and a tap outside close them, screen readers announce them by name, and the page behind does not scroll. More popups can now move to these one at a time.

### Changed
- The "Submit your exam?" popup in mock tests now uses the shared popup. It looks the same and still starts on "Keep going", so an accidental Enter never submits the exam. Escape or a tap outside still means "Keep going". The Tab key can no longer move to the exam page behind it.
- The phone menu now uses the shared side panel. It looks the same. It now also keeps keyboard focus inside, has a name for screen readers ("Menu"), and puts the focus back on the menu button when it closes.

## 2026-12-14 — Current affairs: PIB and Indian Express feeds read again

### Fixed
- The PIB press-release feed had been giving nothing. A check from the live server showed PIB refuses the server's feed reader (error 403) but serves the same public feed to a normal browser. The server now asks PIB like a browser does, and gets the day's releases again.
- Indian Express refuses every request from the live server, whatever it sends, because it blocks Google Cloud addresses. The same feeds load fine from the database server, so Indian Express feeds and articles are now fetched through the database. That route only works for Indian Express addresses and only the server can use it. The feed check now also tests this route.
- The first version of that route queued each fetch and waited for the answer. On the live check the answers came back only after the server had stopped waiting, because the database works through its queue in batches and the daily build is itself started from that queue. It now fetches directly and answers within 7 seconds. If the route fails, Indian Express still comes as headlines through Google News, as before.

## 2026-12-13 — Current affairs: missed days fixed, page opens instantly

### Added
- The public website now shows daily current affairs. A new "Daily current affairs" section, right after "How it works", shows the latest edition's date, how many stories and quiz questions it has, and up to 6 headlines with their topic and exams. Each headline opens that story on the free Current Affairs page, and a button opens the whole day. If the edition can't be loaded, the section still links to the page. The top menu, the footer and the pre-built pages Google reads also link to Current Affairs. On narrow laptops the top menu items are a little tighter so the extra link fits on one line.
- Every current-affairs story now gets its own public page that Google can find, for example /current-affairs/2026-12-13/india-and-canada-conclude-negotiations-for-cepa-trade-pact. Each page has the headline, summary, key fact, key points for prelims, why it matters for the exam (with the syllabus topic), background and related terms, the practice question with its answer, the mains question, the sources it was checked against, and links to the rest of that day. There is also a page per month (/current-affairs/2026-12) and an archive of all months (/current-affairs/archive), and all of them are listed in the sitemap. The website is rebuilt every evening at 6:50 PM IST, after the 6 PM edition, so each day's pages go up the same evening. The app's Share button now shares the story's page, and opening a story page address in the app opens that story. Signed-out readers see an "All stories from <month>" link under the day's list.
- A check of every news feed from the live server (owner or scheduled job only). For each feed it shows whether the server can read it and, if not, why (blocked, timed out, error code). The daily build stats now also record the exact reason a feed failed, instead of "no response".

### Changed
- Daily current affairs now cover more exam areas. Each day's national stories include the best story on Polity, International relations, Environment and Defence when the day has one that passed the fact check. No area takes more than two of the six national places unless the day is thin. Constitutional and legal landmarks are always picked and shown first: constitutional amendments, the President's assent to a bill, bills passed by Parliament, laws coming into force, ordinances, Constitution Bench or law-changing Supreme Court rulings, delimitation, and treaties India signs or ratifies. The story picker is also told these rules. New daily news searches were added for Parliament and the Constitution, the courts, defence, foreign affairs, and climate and pollution. On 13 December the 107th Constitution Amendment story was missed; it would now be picked first.
- The PIB feed is now also tried at its address without "www" when the main address fails.

### Fixed
- On 9 and 11 December no current affairs were published, even though all 11 stories had been written. The database only accepts story numbers 1 to 10, so saving the 11th story failed and the day was never marked ready. Each day now has at most 10 stories: 6 national/international and 4 Andhra Pradesh/Telangana, and when one side is short the other fills in (for example 7 + 3). The save step also drops anything the database would refuse, so one extra story can no longer block a whole day.
- When the final save fails for any other reason, the error is now recorded, and the next scheduled run tries the save again at no extra cost. Before, nothing was recorded and the day stayed stuck.
- On 12 December only 3 stories were published because two of the three writing batches failed and were silently dropped. A failed batch is now tried once more, and failures show in the admin preview ("writing batches failed").

### Changed
- Current Affairs opens instantly. The home card now shows as soon as the home page opens, using the last known status. While the student is on the home page, the app quietly loads the day's edition and the page code, so tapping the card needs no wait. The last edition is also kept on the phone, so a returning student sees it at once while the newest copy loads. On the server, the edition and status replies are kept for one minute instead of being read from the database on every open (they took 1–3 seconds). Publishing, hiding a card or reports that hide a card refresh this copy at once.
- The day picker on the Current Affairs page is now a month calendar instead of the phone's plain system list. Days with news have a dot and can be tapped, other days are greyed out, today has a ring and the day being read is filled. Students can move to earlier months and jump back to today; it works in Telugu, in dark mode and with a keyboard. On narrow phones the button reads "Today · 13 Dec" so it is never cut off.
- 9 and 11 December, which were written but never published, are now published, so the day list has no gaps.
- The Current Affairs page was redesigned to look like the rest of the site. The heading and language switch now match other pages. The day calendar and exam buttons sit in one bar, and the second row of topic chips became one "All topics" menu. On a laptop, the day's stories are a list on the left and the chosen story reads on the right; the quiz opens there too. On a phone, each story is a short row that opens in place. Each story shows the outlets it was checked against (for example "Source: PIB, The Hindu", official sources first, at most three), and has Previous / Next buttons, with "Take the quiz" after the last story. The back button and the "Earlier days" strip were removed because the calendar does that job.
- The Study Material page now matches the rest of the site. It has the same plain heading as other pages instead of the big banner with the parrot. Emoji were replaced with line icons in small tinted tiles. The page count no longer appears three times. The download (or sign-in) button sits right under the cover, and on a laptop it stays in view while the student reads the contents. On narrow phones the buttons no longer wrap onto two lines.
- Signed-out visitors now see the same top bar on Current Affairs and Study Material: the logo (which goes home) and a teal "Sign in" button. Before, Study Material had a blue "Sign In" button and an extra "Back to Home" button.
- The "Today's current affairs" card on the home page now sits under the greeting and lines up with the other home cards. Before, it sat above the greeting and was wider than the rest of the page. It also looks like the other home cards now: plain white, a soft blue icon, and a "Read now" link on laptops.

### Fixed
- On phones the Current Affairs heading row was a few pixels wider than the screen, which cut off the next-day arrow and the Telugu button. It now fits at every phone width.

## 2026-12-09 — Student reports now arrive by email

### Added
- Every new feedback message, wrong-question report and current-affairs error report is now emailed to the owner within seconds, as one email per batch: the student's message or note, which paper and question (with its answer key and whether it is now hidden), or which current-affairs card, and when. If a send fails, the hourly job sends it again; the same report is never emailed twice, even with several servers. Recipients come from OWNER_ALERT_EMAILS (or ADMIN_EMAILS), and sending needs RESEND_API_KEY on the server. Reports sent before this went live are not emailed.

## 2026-12-08 — Google sign-in error address tidied

### Fixed
- After a Google sign-in, some phones open the sign-in return page twice. The first visit signs the student in; the second fails because the one-time sign-in code was already used, and the student ends up on an address full of "error=invalid_request&error_code=bad_oauth_state". The app now removes that from the address. If the student is really not signed in, it opens the sign-in box again, and it records each case in PostHog ("auth_callback_error") so we can see how often it happens.

## 2026-12-08 — Current affairs: 7 national + 4 state stories a day

### Changed
- Each day's current affairs now aims for up to 7 national/international stories and up to 4 Andhra Pradesh/Telangana stories (10–11 in all). Before, one combined pick asked for AP and Telangana stories first, so the first two editions had only 4–5 cards, mostly state news. National and state stories are now picked separately, about twice as many as needed, so the fact check can drop some and still leave a full edition. If one side is thin on a given day, the other fills in up to 10.
- The news list now takes items from every feed in turn instead of filling up from the first few feeds. Before, the Google News searches never reached the picking step at all.
- More national sources: The Hindu Economy, Science and Health, Indian Express Economy, and Google News searches for PIB and Indian Express headlines. A feed that is not valid XML is still read, and each edition now records why a feed gave nothing.
- Cards are written in batches of 8, so one bad reply no longer sinks the day. Background notes are written only for the cards likely to be published.

### Added
- Each edition now saves its national/state split, why cards were dropped, and the day's Gemini token use with an estimated cost in rupees (shown in the admin preview line).

## 2026-12-08 — 5 free questions in every topic

### Added
- Free students can now open "Practise by topic" and practise 5 real questions in every topic, with answers and explanations. Before, every subject tile on the home screen sent a free student straight to the plan page. After the 5th question the results screen shows how many more questions that topic has and offers Premium.
- The free questions are picked automatically, only from clean ones: a verified answer key, the full question with four different options (and its picture if it has one), a proper stored explanation that does not doubt the key, no open quality issues or student flags, and no repeats of the same question from another paper. The 5 are spread across different papers. Today this gives 747 free questions in 162 of the 169 topics (139 topics have the full 5; the rest are small topics with fewer clean questions).
- The list rebuilds itself every 6 hours. It keeps the questions it already chose, so a student's free 5 don't change from day to day. It refuses to replace a good list with a much smaller one (that would mean bad data), and logs every run. The server checks each question again when it serves it, so a question hidden in between never reaches a student. Not live yet: the database change and the app need to be released.

### Fixed
- Explanations fetched in bulk were not checked against Premium, so a free account could read explanations, and through them the answers, for any paper. Free students now get bulk explanations only for free papers and free topic questions; anything else goes through the normal per-question check.

## 2026-12-08 — Hidden questions rebuilt from the original papers; wrong APPSC answers fixed

### Fixed
- Match-the-following, statement and figure questions that had been hidden because their lists or statements were missing were rebuilt from the original question papers and are visible again: TSLPRB SI Prelims 2016 (29), SI Prelims 2018 (24), Constable Prelims 2018 (13) and Constable Prelims 2022 (7, so all 200 of that paper now show). Every answer was checked by working the question out, not just copied from the paper's marks.
- Constable Prelims 2018 was missing 14 questions; they were added from the paper, so the full 200 are now there. Two of the paper's own circled answers were wrong (Q73 and Q127) and were corrected.
- APPSC Group 1 Prelims 2019 had 15 wrong answers. They now match the official final key, and the old explanations that argued for the wrong answer were removed (a fresh one is made when a student opens the question). Students' earlier attempts at these 15 were marked against the old answers.
- TSPSC Group 3 Paper 3 (2023 notification, exam held 18 November 2024) was missing 10 questions, all match-the-following. They were added from a scanned question paper, so all 150 now show. The question with the GDP measurement methods also got its missing list back. The answers to the 10 new questions were worked out and checked against official figures, not taken from the official key, so they carry the app's "unofficial source" note.
- Questions officially deleted by APPSC, questions whose options do not match the official key, and placeholder rows with options like "Option A" (APPSC Group 1 2019, TSPSC CDPO 2023) are now hidden so students never see a doubtful answer.

### Not done yet
- APPSC Group 1 2019 Q91 and Q106, and Paper II, need the question-booklet PDF, because the final-key PDF has no answer choices.

## 2026-12-08 — Sprint opens inside the app; refreshing keeps your page

### Changed
- Signed-in students now open Sprint inside the app, with the sidebar on laptop and the bottom bar on phone, like every other page. Before, it opened as a separate phone-style page with no way back. The top of the page has the same back arrow and title as Battle and Study Hall. The public Sprint page (for people who are not signed in) keeps its own header with the logo, and signed-in students who land there are taken to the in-app version.

### Fixed
- Refreshing the browser on Battle, Study Hall or Sprint took signed-in students back to Home, because the app reset the address before it knew they were signed in. It now waits, so a refresh keeps the page. Signed-out visitors who open one of these pages go to the home page (or the public Sprint page) instead of a blank screen.

## 2026-12-08 — Question bank repair: duplicated options removed, broken questions hidden

### Fixed
- 298 questions showed their four answer choices twice: once written inside the question and again as the clickable options (for example the UPSC CDS 2025 question on Seventh Schedule subjects). The copy inside the question has been removed, and the real question, its statements and its match lists are kept.
- 174 questions that students could open but could not answer properly are now hidden from practice and mock tests and marked for review. Most are match-the-following questions whose two lists were never saved (only codes like "(a)-(iv), (b)-(iii)" remained), mostly from TSLPRB SI Prelims 2016 and 2018 and TSLPRB Constable Prelims 2018 and 2022. The others are statement questions whose statements are missing, figure or graph questions without the figure, and questions with blank, repeated or cut-off options. Every changed question's old text and settings are saved in a backup table, so any change can be undone.

## 2026-12-08 — Current Affairs is now a simple news list

### Changed
- The owner did not like the dark "story cards" page, and on laptop the story list moved down the page while scrolling. After studying how a leading UPSC app lays out its daily news, the page is now a plain scrolling list in the app's normal colours: a day picker (previous / next / pick a date), exam filters (APPSC, TGPSC, UPSC), topic filters (Polity, Economy, Environment, Andhra Pradesh, Telangana and so on), then one card per story with its topic, exams, headline, a two-line summary and how many past exam questions it links to. Tapping "Read full story" opens the rest in place (Remember box, key facts, Explained, For the exam, practise past questions). The quiz sits after the list, earlier days at the bottom, and nothing stays fixed while scrolling. It follows the app's dark mode too.

### Fixed
- The 7 December edition's two Telangana stories were tagged for all three exams (made before the state-tag fix); they now show only under TGPSC.

## 2026-12-08 — Pages no longer crash after an update

### Fixed
- When a student had ParikshaGPT open while a new version went live, opening another page (Home, Browse, Bookmarks…) could crash, because that page's old file was gone. The app tried to reload but crashed first, and on a second try left the student on a "Something went wrong" screen showing a technical error. Now the page quietly reloads into the new version; if that still fails, the student sees "ParikshaGPT was updated — tap Reload" instead of a raw error.

## 2026-12-08 — Faster pages and database fixes from the full audit

### Changed
- Pages load less JavaScript up front. The chart library (about 106 KB) used to download on every page because a tiny helper it shares with the app was bundled with it; it now loads only on the Report page. PostHog analytics (about 75 KB) now downloads after the page has finished loading; anything tracked before then waits and is sent once it is ready.
- The UPSC, APPSC, TSPSC, TS Police and AP Police emblems were shrunk from up to 588 KB each to 10–30 KB, with no visible change. The browser-tab icon no longer uses a 196 KB image.
- Production database: 17 security rules are now checked once per query instead of once per row, 5 missing indexes were added for links between tables, and a duplicate index was removed. Who can read or write what is unchanged.

## 2026-12-08 — Current Affairs page redesigned

### Changed
- The Current Affairs page was rebuilt to read like a clean daily newspaper. The dark banner, the coloured band on every card, the big outlined numbers, the pink and yellow boxes, the tab bars and the second row of story tiles on phones are gone. Each story is now one plain white card: a small category label, the headline, a short summary, one "Remember" line and the key points. "Explained" and "For the exam" open under the story when tapped. On laptop the list of stories and the quiz button sit in a column on the right; the quiz is a plain card too.
- The owner did not like that version either, so after choosing from three mock-ups (story cards, newspaper, revision notes) the page became **story cards**: one story at a time on a dark background, like Instagram stories. A progress bar at the top shows where you are; you move with "Next story", by swiping on a phone or with the arrow keys on a laptop, and the quiz is the last card. Each card has a large headline, a big "Remember" box with the one fact to learn, the key points, and "Explained" / "For the exam" buttons. On laptop the list of stories sits on the left; on phones the Previous / Next buttons stay at the bottom of the screen. A story counts as read when you move past it.

### Fixed
- Current Affairs published only 4 stories on 7 December. The build picked at most 14 news items and wrote at most 10 cards, then the fact check dropped half of them, so nothing was left to replace them. It now picks up to 22 items, writes up to 16 cards (each with a quiz question), and keeps the best 10 that pass the check, with the 5 best quiz questions.
- The exam filter (APPSC / TGPSC / UPSC) showed nearly the same stories under every exam, because the AI tagged most stories with all three. Andhra Pradesh news is now tagged only APPSC, and Telangana news only TGPSC (plus Police when it applies). National and international news stays under all three. The AI is also asked for 3 to 5 stories from each state every day.

## 2026-12-07 — Current Affairs: first live build fixed

### Fixed
- Tonight's first Current Affairs build stopped at its first step because Google no longer serves the AI model it asked for (`gemini-2.5-flash-lite` answered "not found"), so nothing was published and the menu item never appeared. The build now asks for a model *kind* and, on "not found", moves on to the next name in a list (newest first) and to Google's global region, remembering whichever works. The lists can be changed with a setting, without new code, the next time Google retires a model.
- The "today's current affairs are ready" notification always promised a 5-question quiz, whatever the edition had. Tonight's edition had 3, so the notice would have been wrong. It now states the real number (and leaves the quiz out if there is none). Tonight's pending notice was corrected by hand before it went out.

### Changed
- The fact check now lets a story stand on one national paper of record (The Hindu or Indian Express) when every line is supported by that paper's full article. Other outlets still need a second outlet or an official source. Before, tonight's first edition was blocked because 7 of its 8 stories came from a single outlet. When the check blocks an edition, the reason for each dropped story is now saved, so problems can be diagnosed.

## 2026-12-07 — plan popup fixes and real student reviews (branch `claude/serene-newton-011m9r`, not live yet)

### Added
- Real student reviews. After a good moment (a strong mock, a 70%+ practice session, a 3+ day streak, or "Rate ParikshaGPT" in Profile) a small card asks for a star rating and a line of feedback. Students who give 4–5 stars can tick "Show my review on parikshagpt.in"; it appears on the landing page only after an admin approves it in Profile, with just the first name and exam. Low ratings stay private. The card asks at most 3 times, 14 days apart, and never again once sent. The landing section stays hidden until there is at least one approved review — nothing is made up. Needs the new `student_reviews` table (migration `20261207_student_reviews.sql`, not applied yet).
- Payment tracking in PostHog: plan popup and Premium page views, checkout opened, closed, failed (with Razorpay's reason) and paid, so we can finally see where buyers drop off.
- When a student closes the payment window, the popup asks "What stopped you?" (price, payment problem, want to try free first, just checking) and answers each honestly — for price it switches to the ₹299 plan.
- A short "Before you pay" FAQ on the Premium page (one-time payment, free paper first, exams covered, payment methods, what to do if Premium does not switch on).

### Changed
- Plan cards show "about ₹1.6 a day", and the popup shows the live question count.
- The 12-month plan's "Best value" badge is now "Full exam year": both plans cost the same per day, so "best value" was not true.
- Payment errors are now plain sentences instead of raw server text; if a payment goes through but Premium is not switched on, the student is told not to pay again and to email support with the payment ID.

### Fixed
- The plan popup counted a view in only 3 of the 11 places it opens, so PostHog showed almost nobody seeing it.
- The floating Ask Pariksha AI button no longer covers the review card's Send button.

## 2026-12-07 — marketing skills for Claude Code (branch `claude/serene-newton-011m9r`)

### Added
- 30 free marketing "skills" (MIT licence, from the open-source marketingskills project) so Claude Code can review and improve the landing page, signup, paywall, pricing, SEO pages, emails and social posts using proven checklists. They are guides for coding sessions only and change nothing on the website. Also a first draft of `.agents/product-marketing.md`, a one-page summary of who ParikshaGPT is for, its prices, competitors and voice, which these skills read first; items marked "to confirm" need the owner's check.

## 2026-12-07 — new "Daily briefing" design for Current Affairs (branch `claude/serene-newton-011m9r`, not live yet)

### Changed
- **Current Affairs page redesigned as a "Daily briefing".** A dark hero at the top shows the date, number of stories, reading time, quiz size and a reading-progress bar (one segment per story). Under it, a row of colourful story tiles you can swipe through on a phone; on a laptop this becomes a sticky "In this edition" list on the left. Each story card has a large number, its category icon, a "Remember" fact, and three tabs — **Key facts**, **Explained** and **For the exam** — so the card stays short and it is always clear what you are reading. A "Mark as read" button fills the progress bar (saved on the device) and finishing every story celebrates and points to the quiz. The quiz now shows one question at a time with progress dots, an explanation after each answer and a score ring at the end. English, Telugu and dark mode all covered. The previous design is kept in git history so it can be switched back.

## 2026-12-07 — current affairs cards linked to the syllabus (branch `claude/serene-newton-011m9r`, not live yet)

### Added
- Each current affairs card can now show the **syllabus topic** it connects to (for example "Economy › Andhra Pradesh Economy"), picked only from the question bank's own topic list, with a **"Practise N past questions"** button that opens real past questions on that topic (Pro; free users see the plans).
- Policy, economy, environment and AP/Telangana cards can carry one **Mains practice question** (Group 1 / UPSC style). It goes through the same source check as the facts and is translated to Telugu.

### Changed
- The card's "Syllabus link" line is now called "Background", since the new syllabus row does that job.
- **Current Affairs page design pass (mostly for phones).** The header is shorter (short date and the number of updates on one line), the exam filter and a "Quiz 0/5" shortcut sit in one row that scrolls sideways instead of wrapping, and the first card now starts much higher on the screen. Cards are calmer: the summary text is darker and easier to read, "Exam angle" is a quiet note instead of another coloured box, and the Mains question is folded away until tapped. The "Practise" button and rank badge use dark text on amber cards so they are readable.

### Added
- **"Understand the news" on current affairs cards**, so students learn the idea behind the news and not just the facts: "What is it?" (e.g. what the repo rate or green hydrogen is), "Why it matters" (e.g. what a repo change does to loans and inflation) and "Also know" — 2 to 4 linked terms an examiner can ask together (reverse repo, CRR, SLR and the MPC next to a repo story; the National Green Hydrogen Mission and its 2030 target next to a green hydrogen story). It is written only from the news article plus the opening of the matching English Wikipedia articles (free, no Google Search), then checked against that text like every other line; any number not in those texts is dropped, and today's values of changing rates appear only when the news itself states them. Also in Telugu. A card with no Wikipedia match simply has no background section.
- A **Share** button on every current affairs card. On a phone it opens the normal share sheet (WhatsApp, Telegram…); elsewhere it copies the link. The shared link opens the page right at that card.

### Fixed
- On phones, the floating "Ask Pariksha AI" button sat on top of the side menu's profile card and Sign out area. It now hides while the side menu is open.

## 2026-12-07 — daily current affairs on branch `claude/serene-newton-011m9r` (not live yet)

### Added
- **Daily current affairs, every evening at 6 PM.** The backend builds up to 10 exam-focused cards and a 5-question quiz each day, fully automatically with Gemini (no Claude needed). It reads only free news feeds: official releases (PIB, RBI), The Hindu, Indian Express, Telangana Today and Google News topic searches. It picks stories using the mix of real APPSC/TSPSC current-affairs questions, writes cards only from the fetched article text, drops any line whose numbers are not in the source, and a second, cheap check removes any line or quiz answer the source text does not support. A card needs an official source or two different news outlets. Gemini's paid Google Search feature is not used, so a day costs roughly ₹4–5 instead of about ₹50. Each card also gets a Telugu version, which keeps the numbers exactly the same; a card whose Telugu does not match shows in English.
- **Current Affairs page** (`/current-affairs`, also readable without signing in): numbered cards with category colours, a "Remember" key-fact box, an "Exam angle" note, exam tags with a filter, an English/తెలుగు switch, the last 30 days, the quiz, and a "Report an error" button. A card is hidden automatically after 3 different people report it. Telugu font added.
- A "Current Affairs" entry in the menu and a card on the home page, shown only once there is an edition to read.
- Starts in **hidden mode**: editions are built every day but only the owner (admin email) can see them, with build numbers and Hide/Show buttons, until `ca_mode` is switched to `live`. When live, publishing also sends a push notification.
- Database tables for editions, cards, quiz questions and reports, plus two scheduled jobs (build from 4:30 PM, publish at 6 PM IST). Migration not applied yet.

### Fixed
- Opening `/battle` or `/study-hall` directly (or refreshing on them) could show a "page not found" error from the hosting; they now load the app.

## 2026-12-07 — security audit fixes on branch `claude/serene-newton-011m9r` (not live yet)

### Fixed
- **AI debug pages were open to anyone.** The AI status, usage stats (which showed the start of recent students' questions), stats reset and library search endpoints now need an admin login.
- **The old "AI tutor" endpoint crashed on every call.** It now checks sign-in and Premium the same way the Ask Pariksha AI page does.
- **One admin page escaped the "public server" lock.** Admin pages are now removed from the public server after every page is registered, so none can slip through.
- **Leaderboard cheating hole (database change, needs to be applied).** Anyone with the website's public key could add points to any student's leaderboard score, and the 2026-12-06 tag backup table could be read or wiped. `backend/migrations/20261207_security_hardening.sql` takes those rights away from the public key; the backend keeps working because it uses its own key.

### Changed
- Updated libraries with known security bugs: the backend web framework (FastAPI/Starlette), encryption, login-token and XML libraries, and on the website side Vite, Capacitor (Android app), DOMPurify and others. Known issues in website packages dropped from 34 (3 critical) to 14 (none critical); the remaining 14 are in Firebase server libraries that don't run in students' browsers.

## 2026-12-06 — question subjects cleaned up (live database) + display fix on branch `claude/serene-newton-011m9r`

### Added
- **Daily reminder switch on the Profile page.** A new "Notifications" card lets students turn the 7 PM reminder on or off at any time, not only from the Today's 10 results screen. If the browser has blocked notifications, or cannot show them (the Android app, or iPhone Safari outside the Home Screen), the card says what to do instead.
- **Update notifications.** Besides the daily reminder, students can now get a notification when a new paper for their exam board goes live, and when the team sends an announcement. Several new papers for one board on the same day arrive as one notification, and updates are only sent between 9 AM and 9 PM. The Profile card now has two switches, "Daily reminder" and "Updates", so each can be turned off on its own. Needs the database change in `backend/migrations/20261206_push_updates.sql`; announcements are sent by adding a row to the new `push_broadcasts` table.

### Fixed
- **"No questions found" when opening a topic after the retag.** Browsers kept the old topic list for up to 12 hours and never re-checked it, so students could tap topics (like "General Studies → Indian Polity, Economy & History") that no longer exist. The app now always fetches the current list when the topic page opens, drops copies saved before the retag, and refreshes the list if a topic comes back empty. The server's own copy now refreshes every 10 minutes, the topic list is rebuilt after every backend deploy, and the premium topic list is no longer marked as cacheable by shared caches.

### Changed
- **Every question now has a proper subject, topic and subtopic (live in the database).** All 11,875 active questions were re-tagged by AI against one fixed list of 20 subjects, about 200 topics and about 1,170 subtopics, replacing about 30 messy subject names (like "General Studies & Arithmetic" or "General Awareness"). Each question's difficulty was set again too. Students' past answers were updated to the same tags, so their progress pages match. The old tags are saved in a backup table, so the change can be undone. Cost: about ₹370 of Google Cloud credits in total.
- **New subject: Education & Pedagogy.** The Deputy Educational Officer papers ask about child psychology, teaching methods and evaluation, which had no subject of their own and were scattered into Public Administration, Professional Skill and General Knowledge. 228 such questions now sit under Education & Pedagogy; education policy and scheme questions stay under Social Issues. Farming questions from general papers also moved out of Agriculture into Geography or Economy, and soft-skill questions from police papers out of Professional Skill.

### Fixed
- Question Bank "By subject" list: the tree line ran through the first digit of each topic's question count ("2|73 questions"). The list's left padding was being cancelled by another style; the topics now sit clear of the line on laptop and phone.
- The tree line under each subject was then removed. Topics now show as plain numbered rows (1, 2, 3…) split by thin lines, in the subject's colour, so they still look different from the subject header.
- Every subject card on Practise by topic now follows the same layout: cards side by side are the same height, each subject has its own fixed colour, every topic line reads the same way (questions · years asked, plus "Often asked" when it applies), and opening "Show all topics" widens that card to the full row instead of leaving a gap next to it.
- Subject lists now show only ten subjects: Polity, Economy, Science & Technology, Geography, History, Environment, Current Affairs, Logical Reasoning, Quantitative Aptitude and English. Every other subject (Social Issues, General Knowledge, Agriculture, Education & Pedagogy and the rest) is grouped under "Others", where each topic shows which subject it came from. This applies to Practise by topic, the Question Bank and Saved questions. The tags in the database are unchanged.
- The Practise by topic list on the live site was still showing the old subjects (like "Arithmetic & Reasoning") from before the re-tag. Two causes: the list was saved before the re-tag finished, and an older set of backend rules was renaming topics and moving about 450 questions to other subjects (for example Static GK into "General Awareness"). The backend now keeps the new tags exactly as they are, and the second copy of each question's tags in the database was updated to match (old values saved in a backup table). The list rebuilds on the next backend deploy.
- The Current Affairs topic "Telangana & Andhra Pradesh Affairs" is now called "Telangana & AP Current Affairs" (live in the database, including students' past answers).
- Agriculture questions were shown under History in the app, because "agriculture" contains the word "culture". Agriculture now shows as its own subject with a 🌾 icon, and Education & Pedagogy gets a 🎓 icon. (Code change, not live yet.)

## 2026-12-06 — on branch `claude/playful-redesign` (not on main yet)

### Added
- A free public page for every previous-year paper we have (84 papers), plus a list of them at /papers, so students can find ParikshaGPT on Google. Each page shows how the paper's questions were split by subject, the most-asked topics, how the questions were framed, and 10 solved sample questions with answers and explanations. The rest of each paper stays in the app behind sign-in and the usual free/Premium rules. Samples use only questions with a checked answer and no images or figures; where a paper has too few, the answer is labelled as from an unofficial key. The pages are rebuilt on every website deploy from a new backend address that gives out only those 10 sample answers per paper.

### Fixed
- **Security: the public website key could read every answer, including Premium papers.** The key that ships inside the website (anyone can see it) was allowed to read all questions with their correct answers and all explanations straight from the database, so someone could copy the whole question bank without paying. A new database change removes that: only the backend, with its own private key, can read or change questions and explanations, and the backend keeps applying the free/Premium rules. Tested on staging first, then applied to the live database on 2026-12-06: the public key is now refused there too, and the live backend still reads everything. (This database change is already live; the rest of this section is not.)
- The website sometimes showed a plain text page (the copy made for Google) instead of the app, for example in a tab left open from before a new release. When the app's files fail to load, the page now reloads itself once to get the current version. The plain page shows only if that reload also fails.

### Changed
- The landing page pictures look real now. The exam-mode picture shows a real APPSC Group II 2023 question with its options, on phone too, instead of grey bars. The leaderboard picture shows example names instead of blank bars, under the existing "Pictures use example data" note.

## 2026-12-05 — phone layout fixes, on branch `claude/playful-redesign` (not on main yet)

### Changed
- **Ask Pariksha AI page made simple again.** It opens with Chiluka, one question ("What topic do
  you want to practise?"), four example topics and the typing box. The exam and number-of-questions
  choices sit inside the typing box. Questions in an answer can be tapped: the student picks an
  option, sees right or wrong, then the answer, or taps "Show answer" to just read.
- **"Choose your plan" popup redesigned, and phones now get it too.** Phones were still showing an
  older copy of this popup kept for the Android app. There is now one popup everywhere: a teal header
  with the launch offer, the 12-month and 6-month plans, what Premium includes, and the pay button
  fixed at the bottom. In the Android app the pay button still opens the website, with a
  "Check my subscription" button for after paying.

- **Practise by topic: subjects and topics now look different.** Each subject (Polity, History…)
  is a coloured heading band labelled "Subject", and its topics hang under it on a tree line in
  smaller text. "Often asked" moved into the small line under each topic so the list is calmer.

### Fixed
- **Premium students were asked to "Choose your plan" and saw papers locked.** Two causes. (1) If
  a student tapped a price button on the website before logging in, the plan popup opened right
  after login without checking whether they already had Premium. It now waits for the plan check,
  and a Premium student gets "You already have Premium" instead. Any plan popup opened while the plan
  check was still running now closes itself for Premium students. (2) The plan check gave up after
  one try of 8 seconds, so a slow server left a paying student on the free plan for the whole visit.
  It now waits longer and tries three times.
- **Battle "Getting ready" screen on phone.** The student, VS and ParikshaBot now sit on one row
  with the text below, so the bot and the text stay inside the card.
- **Editing your name on Profile no longer pushes the page sideways.** Save and Cancel move under
  the name box on small phones.
- **"Checking your answer" no longer covers the last option.** It now shows as a small pill below
  the options.
- **Floating "Ask Pariksha AI" button no longer covers content on phone.** It sat on top of
  answer options, the "Start battle" button, the "See Premium" button and other text. It is now
  hidden on screens where students are answering or doing a task (practice, mock test, results,
  Battle, Study Hall, profile, premium, invite, leaderboard, badges). Ask Pariksha AI is still in
  the menu on those screens.
- **Battle result buttons on small phones.** "Share on WhatsApp" and "Change level" now get a row
  each, so the text no longer spills out of the button, and "ParikshaBot" is no longer cut to
  "Pariksha…".
- **Match-the-following tables share their width by content.** A column of short answers such as
  "Borneo" is no longer squeezed while the other column has spare room.
- **Nothing shows through under the bottom menu on phone.** The strip below the floating menu now
  matches the page background, so text no longer peeks out beneath it.

## 2026-12-05 — on branch `main` (merged from `claude/playful-redesign`)

### Added
- **Battle: a quick quiz match against ParikshaBot.** The student and the bot answer 7 real
  questions from their exam, 15 seconds each, and faster right answers score more points. The
  student picks the bot's level (Easy, Medium, Hard). The screen shows a live scoreboard and
  countdown, which answer the bot chose, a win/lose result with confetti, and a question-by-question
  recap. Results can be shared on WhatsApp, and wins and losses are saved on the device. The bot is
  always named as a bot. Matches against other students are shown as "coming soon".
- **Study Hall: a focus timer.** Sessions of 25, 50 or 90 minutes, with pause, resume and end. The
  timer keeps going if the student leaves the page. Finished minutes appear as today's total and a
  bar chart for this week. A live room with other students is shown as "coming soon".
- **Pariksha Score (300–900).** One number made from four parts of the student's own practice:
  accuracy, how many subjects they cover, how many days they practised in the last 14, and how many
  questions they answered. A gauge shows the score and its band ("Just starting" to "Exam-ready").
  The card names the part that would raise the score most, and shows each part as a bar. It is
  worked out from practice on this device and is not a prediction of exam marks.

### Changed
- **Public website rebuilt to show every feature, with motion.** The top of the page now plays a short demo by itself: a question is answered, turns green, the Pariksha Score goes up and the explanation slides in. The exam name in the headline cycles through UPSC, APPSC, TSPSC and Police SI, and the numbers count up. New sections: a scrolling strip of exam boards; a feature tour (Practice, Exam mode, Results, Pariksha Score, Question Bank, Ask Pariksha AI) with an animated screen for each that moves on by itself; three sample questions visitors can answer without signing in, with full explanations and a score at the end; and a "daily habit" section for Battle, Daily 10, Leaderboard, Badges and Study Hall. A bar under the header shows how far down the page you are. The top of the page is now a bold teal-to-violet panel: the headline reads "Crack [exam] with real previous papers", where the exam is a badge in that board's colour that flips between UPSC, APPSC, TSPSC and Police SI; the main button is yellow; Chiluka comments on the demo in a speech bubble; a right answer sets off a small confetti burst; and floating shapes move gently with the mouse. Later the same day the top of the page was recoloured to look more professional: a deep navy panel with a single teal accent, a fine grid and a soft light that follows the mouse; the exam badge is now a teal glass chip, the main button is teal, the facts sit in one quiet row, and the confetti shapes are gone. On phones and tablets the header buttons (theme switch, Start free) now sit on the right instead of bunching up next to the logo. The exam badge in the headline (UPSC, APPSC, TSPSC, Police SI) now lines up exactly with the word "Crack", and "Crack" slides smoothly when the badge changes size. All pictures say they use example data, the sample questions say they are samples, and motion is turned off for visitors who ask their device for less motion.
- Redesigned the account and growth pages (Profile, Leaderboard, Badges, Premium, Invite friends, the sign-in popup, the app's sign-in screen and the first-time exam picker) in the new playful style. Profile and Premium now share one layout on phone and laptop, so both get the same features (photo upload, exam choice, daily goal, plan picker).
- The Leaderboard now explains how points are earned (10 for a right answer, 2 for any other try), lets students switch exams right on the page, and has a "Show more" button. Badges now show how close each locked badge is.
- The referral page promised rewards (free Pro days, cash bonuses, 20% off for friends) that nothing in the app actually gave. It is now an honest "Invite friends" page with share buttons and no reward promises.
- On phones, the bottom "Saved" tab no longer lights up while you are on the Profile page.
- **Daily study pages redesigned (Question Bank, Saved, Practise by topic, Study notes, Ask
  Pariksha AI).** All five now use the new playful design on phone and laptop, in light and dark
  mode. The Question Bank lists exam boards by size with their paper and question counts, and a
  paper's questions show as tidy cards with search and subject filters. Saved questions can be
  practised together, and clearing them now asks for confirmation. The topic feed shows every
  subject's top topics straight away, marks topics asked in five or more years as "Often asked",
  and lets students drill from exam board to paper to topic. Study notes now list what is inside
  each PDF, and Ask Pariksha AI has a clearer start screen with Chiluka.
- Ask Pariksha AI: removed a "History" button that only copied the page link, removed a guide
  step about an "Explainer mode" that no longer exists, and named the answers "Pariksha AI"
  instead of "Pariksha Strategy Engine".
- Study notes: the preview window always said "22-Page PDF"; it now shows the real page count.
- **Public website (landing page) redesigned, phone and laptop.** The page went from about 18
  sections, several repeating the same point, to 11 clear ones: hero with a live-looking example
  question, launch offer, how it works, Sprint, a features grid (practice, exam mode, results,
  Pariksha Score, pattern tags, Daily 10, Battle, Study Hall, Ask Pariksha AI), the demo video,
  exams covered with real question counts, free study notes, pricing with the free plan shown
  next to the paid ones, FAQ and a closing call to action. Removed things we can't back up: three
  unnamed "aspirant" quotes, "No other platform does this", and "free trial / cancel anytime"
  wording. Example screens are labelled as example data.
- **My Progress redesigned around the Pariksha Score, phone and laptop.** The page now leads with
  the Pariksha Score and the four things it is made of, with a plain note that it comes only from
  the student's own practice and is not an exam prediction. Next to it: one clear next step (the
  weakest topic, with a button to practise it), four simple numbers, subject bars coloured by how
  often answers are right, a seven-day chart with the streak, and recent mistakes. Phone and laptop
  now share one page instead of two separate versions, and the old jargon ("preparation signal",
  "No signal", "Intermediate") is gone.
- **Exam results and answer review redesigned, phone and laptop.** The results page now opens with
  a score ring, a plain verdict ("Good work!", "Keep going"…), the subject to work on next, and
  tiles for correct, wrong, skipped, accuracy and time. Subjects show coloured right/wrong/skipped
  bars and open into topics. Answer review is its own page with All / Wrong / Skipped / Correct
  tabs; each question marks the correct option and your answer, and the step-by-step explanation
  opens on tap. Confetti now only plays for scores of 55% or more.
- **Exam mode (timed mock test) redesigned, phone and laptop.** Exam mode now uses violet so it
  looks different from Practice. The top bar shows the paper name, a timer that turns amber in
  the last 10 minutes and red in the last 5, a "Submit exam" button, and how many questions are
  answered. "Mark for review" is now a labelled button instead of a bare icon. The question list
  shows answered (teal), marked (amber) and empty questions; on phone and tablet it opens as a
  drawer. On the last question, Next becomes "Submit exam". The submit dialog shows answered,
  empty and marked counts and starts on "Keep going" so a stray tap does not end the exam.
- **Practice screen redesigned, phone and laptop.** The top bar shows the paper name in readable
  form, a question counter and a thicker progress bar, with pill-shaped subject and topic filters
  that turn teal when one is chosen. The question card puts the number, subject and difficulty in
  one tidy row, with the topic and source paper below it. Explanations use the same step-by-step
  card as Battle ("Key idea", "Why this is right", "Why the others are wrong", "Remember"). The
  question list is now called "Questions", uses teal for the current question and shows a colour
  key. On phone it opens as a proper drawer with a dimmed background (in the phone browser it
  had no backdrop before), and the floating AI button hides while it is open.
- **Papers pages redesigned (exam list and exam page), phone and laptop.** The exam list for a
  board now has a coloured header with the board's emblem and totals. Free papers appear first,
  each with Practice and Exam mode buttons, and Premium papers follow in their own section with a
  calm "Unlock with Premium" button. Paper names written in capitals are shown in readable form
  ("APPSC Agriculture Officer Exam"). The exam page has a year picker, two large cards for Practice
  and Exam mode, the subjects the paper covers with a Practice button for each subject and topic,
  and the student's past Exam-mode attempts with a score ring and a Review button. Phone and laptop
  now share one version of each page, and the old separate versions were removed.
- **Battle review explanations redesigned.** The opened question is now its own card. It lists all
  four options, marking the correct one green and a wrong pick red, with small "You", "Correct" and
  "Bot" tags. The explanation reads as labelled steps ("Key idea", "Why this is right", "Why the
  others are wrong") with a highlighted "Remember" note at the end, instead of a grey box of small
  text. A shimmer shows while it loads. The win confetti is now shorter and lighter, and it stops as
  soon as the student opens a question.
- **Battle review now shows answers and explanations.** After a match, tapping a question in
  "Question by question" opens it. It shows the full question, the correct answer, the student's own
  answer (or "time ran out") and ParikshaBot's answer, then the explanation. The explanation loads
  only when a question is opened, so unopened questions cost nothing. If it fails to load, a
  "Try again" link appears.
- **Battle redesigned as a game "arena" (replaces the two-column layout below).** Feedback was that
  the two-column version looked like a dashboard. Each Battle screen is now built around one wide
  violet arena: the student on the left, ParikshaBot on the right, and "VS", the timer or the result
  in the middle. Before a match, the arena shows the rules. Below it is one row with the three bot
  levels (with a 1–3 bar difficulty meter) and a large Start button. During a match, the arena
  becomes a scoreboard that stays at the top. The question is in larger text, and on laptop the four
  options are in a 2×2 grid. After a match, the arena shows both final scores, and the winner gets a
  gold ring and a "Winner" badge. Below it are the stats and buttons in one row, then the
  question-by-question review at full width. Phone uses the same design, sized down.
- **Battle uses the full width on laptop.** Feedback was that the Battle screens left large empty
  gaps at the sides. On wide screens each Battle screen now has two columns. Before a match: the
  opponent picker on the left, and on the right "Your record" (wins, losses, best score, win rate)
  and "How points work". During a match: the question on the left, and the scoreboard and a live
  list of rounds on the right. After a match: the result on the left and the question-by-question
  review on the right. Phone keeps one column, with the new record and points cards below.
- **Battle no longer shows match-the-following, diagram or picture questions.** These cannot be
  read in 15 seconds, and match questions were showing their raw stored data instead of a table.
- **Home now has a "Play" row on phone and laptop.** It has a large Battle card with the student's
  win/loss record, plus Sprint and Study Hall. On laptop the Pariksha Score card sits next to Today's
  10, replacing "This week". On phone the score card sits below the subjects, and its breakdown opens
  with a tap. The phone bottom bar now has a **Battle** tab where Feed was (Home · Papers · Battle ·
  Progress · Saved). The laptop menu and the phone menu have a new "Play & focus" section (Battle,
  Sprint, Study Hall).
- **Laptop home redesigned around the app's features (redesign v4).** Feedback was that the laptop
  home still did not look professional or easy to use. It now reads top to bottom: a greeting with
  the exam ("Preparing for APPSC ▾"), streak and today's count; a **Today's 10** card with a
  10-step progress strip, one Start button and Chiluka, next to **This week** (a bar per day, days
  practised, accuracy, total answered); **Ways to practise**, which explains each feature in one line
  (full past papers, subject practice, Sprint, study material); then **Subjects**, showing the
  student's accuracy in each, and **Exam boards** with question and paper counts. The calmer
  style uses white cards, one teal accent and small animations (bars grow, steps fill, cards lift on
  hover). Phone keeps the v3 layout.
- **Home page rebuilt into four clearly named parts (redesign v3).** Feedback was that home was still
  cluttered and hard to understand, and that the laptop "Prep plan" and "Progress signals" panels
  and the old question-bank cards made no sense. Phone and laptop now share one home layout:
  **Today** (Chiluka's greeting, the exam picker, today's task with a progress bar and one Start
  button), **Quick play** (Sprint and subject tiles), **Your progress** (streak, today's goal,
  accuracy, this week, and the daily goal and exam in one line), and **Exam papers** (one card per
  exam board with its question and paper count). Each part has a one-line note saying what it is.
  "Prep plan" and "Progress signals" are gone; on laptop, "Your progress" sits on the right. The
  older home styles that this replaces were removed.

### Added
- **Chiluka, a parrot mascot, and a more compact home (redesign v2).** Feedback on the first preview
  was that the home page felt cluttered and not playful. Chiluka, a parrot in a graduation cap
  drawn for the app, now greets students on the phone and laptop home with a line that changes
  with their day (streak, progress, done). Chiluka blinks, bobs and waves, and jumps when today's
  work is done. The big start card is now one slim bar with a progress ring. Sprint and the
  subjects are small game-like tiles under "Quick play". Phone home also has a "Your week" strip
  with one flame per day practised, and a smaller "Previous-year papers" row. On the practice
  screen, Chiluka cheers in the "Correct!" banner and looks sad in the "Incorrect" banner.

### Changed
- **Started a playful redesign of the app (first screens).** A shared set of colours, depth and
  animations now drives the phone home, laptop home, bottom menu and practice question screen:
  a greeting with streak, today's progress and accuracy at the top, a bright "Today's 10" card with
  a 10-step progress strip, colourful subject tiles, chunky answer buttons that pop green when right
  and shake red when wrong, and a thicker progress bar. The laptop menu item "Browse Exams" is now
  called "Home", and the floating "Ask AI" button on phone slides away while scrolling down so it
  no longer covers cards.

## 2026-12-04 — on branch `main`

### Added
- **Sprint section on the landing page.** First-time visitors could not find Sprint, because the only
  links to it were inside the app after login. The landing page now has a "Warm up your brain in
  3 minutes" section with a "Play today's Sprint" button (no sign-in needed), and the top menu on
  laptop has a "Sprint · NEW" link. Clicks are tracked as `sprint_card_clicked` with placement `landing`.
- **Daily Sprint card on the app home page.** A slim card under the start card (phone) and above
  the practice library (laptop) invites students to today's Sprint. Once they have played, it shows
  their score and links to their rank. Clicks are tracked as `sprint_card_clicked`.
- **Neater practice section on the Sprint page.** The three long lists of maths, reasoning and GK
  drills are now one "Practice anytime" block with Maths / Reasoning / GK tabs. Each tab has a
  coloured "mix" card on top and small drill cards below, each with an icon, a short example and
  the student's best score. The page remembers the last tab used.
- **ParikshaGPT Sprint, a quick daily brain-training page at /sprint.** One 3-minute challenge
  a day, the same for every aspirant: 60 seconds of mental maths, then 5 reasoning puzzles and
  5 GK questions, with points, combos and rank titles from Constable to IAS Topper. There is a
  daily leaderboard: guests count towards "players today", and signed-in students appear by
  name. Practice drills (squares, tables, percentages, number series, coding, directions,
  calendar, Polity, AP & Telangana GK and more) can be played any time. Questions a student
  misses come back later in "Recall" so they stick. Maths and reasoning questions are worked
  out by code, so every answer is correct. The GK is a hand-checked list of facts, not taken
  from the past-paper question bank. Works without signing in: progress is kept on the device,
  and only the daily score goes to the server. It is a separate small page, so the main app
  is not slowed down. Its header is the plain ParikshaGPT logo (no separate "/ Sprint" name or
  logo) with the app's theme, and it has a "Sprint" entry in the app's sidebar, so it feels like
  part of the app, not a new product. It is animated to feel like a game: a 3-2-1-Go countdown
  before each round, sparks and floating points on a right answer, "5 in a row!" streak
  call-outs, a pulsing timer in the last 10 seconds, a counting-up score with confetti, a rank
  progress bar, the share grid flipping in tile by tile, a live countdown to the next challenge,
  and the faces of today's players on the home screen. Animations switch off for students who
  ask their phone for reduced motion.
- **Student avatars.** Students can pick one of 8 illustrated avatars (or keep their own photo
  or initials) from the Profile page; the avatar is shown in the sidebar, the phone header, the
  profile, the leaderboard and on Sprint, and blinks now and then. The choice is saved on the
  account, so every device shows it. Leaderboards show other students only their chosen
  avatar or their initials, never their Google photo. On Android, the same sheet also offers
  "Upload a new photo".
- New endpoint `POST /me/avatar` and a new `avatar_id` column on `user_profiles` (migration
  `20261204_user_profiles_avatar.sql`); the leaderboard now returns each student's avatar.
- New database table `sprint_daily` for leaderboard scores. The server rejects scores the
  challenge cannot produce, and only the first score each day counts. It also keeps the student's
  chosen avatar for the Sprint leaderboard.

## 2026-12-03 — on branch `main`

### Fixed
- **Today's 10 took 5–8 seconds to appear the first time each day.** Building the set ran
  about eight filtered reads of the questions table one after another, and each takes
  0.3–1.3 seconds on the production database. Each exam's clean question list is now read
  once into the server's memory (at start-up, then refreshed in the background every hour),
  and the student's past mistakes and recent answers are read at the same time, so a new set
  needs only one small read of the 10 chosen questions. On phones the card also no longer
  waits for the exam list to download when the student has already chosen an exam.

### Changed
- **Today's 10 now uses only clean, core-subject questions.** Each day's set is 2 Polity,
  2 History, 2 Economy, 2 Geography, 1 Science & Technology and 1 Environment question,
  with no aptitude, reasoning, language or old current-affairs questions. Every question must
  have a verified answer, a ready explanation, four filled and different options, no image,
  no review or issue flag, and no "1 and 2 only" style options whose statements are missing
  (checked on production: 19 of 4,779 core questions were caught and are now skipped).
  Revision questions follow the same rules. A set made earlier today with the old rules is
  rebuilt automatically, provided no question in it has been answered yet.
- **The results screen after Today's 10 now names the student's weak subject and offers a
  next step.** The server works out subject accuracy from the student's last 90 days on that
  exam (or from today's set for new students) and how many past-paper questions the exam has
  in the weakest subject. Free students then see what Premium unlocks, the price, and an
  "Unlock all <exam> papers" button that opens the payment screen. Premium students get
  "Practise 20 <subject> questions". The old "Practise 20 more random questions" button is
  gone from this screen, because two different question counts confused students.
- The home card, once Today's 10 is done, offers the same next step: free students
  "Unlock all <exam> papers", premium students "Practise <weak subject>".
- A new student's first-run quick test is now that day's Today's 10, so the first day already
  counts towards the streak and uses the same clean questions.

### Added
- **Daily reminders.** After Today's 10, students on Android and desktop browsers see a
  "Turn on reminders" card. At 7 PM IST every day the backend sends one phone notification
  to each student who turned it on and hasn't finished that day's set ("Keep your N-day
  streak", "Finish today's 10" or "Your Today's 10 is ready"). Expired subscriptions are
  removed automatically. The schedule runs inside the database (pg_cron calling
  `POST /reminders/run` with a random key kept in the database); the notification keys are
  generated by the backend on first use and stored in the database, so no deployment
  setting is needed. New tables: `push_subscriptions`, `reminder_prefs`, `reminder_runs`,
  `app_secrets`, `app_settings` (all locked to the backend). See
  `backend/migrations/20261203_reminders.sql`.
- **Re-engagement email (built, switched off).** Students who signed up but never answered a
  question, or haven't practised for 2+ days, can get a short personal email at most once
  every 4 days, stopping after 3 emails that don't bring them back, with a one-click
  unsubscribe. It stays off until `app_settings.reminders_email_enabled` is set to `true`,
  and each run sends at most `reminders_email_max_per_run` (25).
- The push-only service worker (`public/push-sw.js`) uses the narrow scope `/reminders/`, so
  it never controls or caches app pages; the start-up clean-up of old caching workers skips it.
- PostHog events `reminder_prompt_shown`, `reminder_enable_clicked`, `reminder_enabled`,
  `reminder_permission_denied`, `reminder_prompt_dismissed`.
- PostHog events `daily_upsell_shown`, `daily_upsell_clicked` and
  `weak_subject_practice_started`, and an `is_premium` property on
  `practice_session_completed`, to measure the path from the daily results screen to payment.

## 2026-12-02 — on branch `main`

### Added
- **Today's 10**: every day each student gets 10 questions for their chosen exam, the
  same set on every device until midnight (Indian time). Up to 3 are questions they got
  wrong before and have not yet answered correctly; the rest come from all papers of the
  exam, including premium ones, so free students also get a daily taste of the full bank
  (only the answers to those 10 questions are unlocked, nothing else from those papers).
  It replaces the "practice 20 random questions" card on the laptop home and is the main
  card on the phone home for students who have started. Finishing it shows the results
  screen with the streak from the server, so it is the same on every device.
- A caution next to answers that were not checked against an official key. About 2,000
  Telangana Police (TSLPRB) answers came from an unofficial website, and students had
  reported some of them as wrong. They now carry a note saying the answer is from an
  unofficial source; AI-worked answers keep their own note.
- A new first screen for brand-new students. Instead of three slides of marketing text,
  it asks "Which exam are you preparing for?" (APPSC, TSPSC, Telangana Police, AP Police,
  UPSC or other AP Govt exams, with real question counts), then offers a 10-question quick
  test from that board's real papers. Only students who have not answered any question
  yet see it, and they can skip it. The chosen exam now carries through to the home screen
  on both phone and laptop, which previously defaulted to different exams.
- A results screen at the end of every practice session: score, each subject from weakest
  to strongest, the subject to focus on next, the streak, and buttons to practise 20 more,
  review answers or go home. Before, the last question just greyed out the Next button.
  Finishing the first quick test, or scoring 80% or more, gets a short confetti moment.
- Previous / Next buttons under the question on laptops. Laptop students previously could
  only move on by clicking numbers in the question grid.

### Fixed
- After a refresh, the home card briefly showed the old "Continue practice (20
  questions)" card before switching to Today's 10. Today's set is now remembered on the
  device and shown straight away; on the first load of the day the card says "Getting
  today's questions…" instead, and the old card only appears if Today's 10 fails to load.
  The phone also no longer flashes a default exam (UPSC) before the student's own choice.
- On phones, a student's chosen exam could be silently reset (for example from APPSC to
  UPSC) while the exam list was still loading one board at a time. An explicit choice is
  now never overwritten.
- The end-of-session results screen could close by itself when a late explanation
  arrived for an already answered question.
- The server worked out "today" for streaks in UTC; it now uses Indian time.
- Server-side practice streaks were stuck at 1 (or 0) for every student, because a
  database fix written in August had never been applied, and days were counted in UTC
  instead of Indian time. The fix is now live on staging and production, and existing
  streaks were rebuilt from each student's practice history (one student's real 10-day
  streak had been showing as 1). Database change only; tested first on staging.
- New students no longer get three overlays at once on their first screen. Before, the
  welcome tour, a full-screen "70% off" sales pop-up and an "Install app" banner all
  appeared within 1.5 seconds of the first login. Now the sales pop-up waits until a
  student has answered 20 questions and is on the home screen, the install banner waits
  until 10 answers and never shows on the sign-in or landing pages, neither appears during
  practice or an exam, both show at most once every 3 days, and never on the same day.
- Students are greeted by their Google name ("Hi Ravi") instead of their email handle
  ("Hi ravikumar1047"), which is what about 65% of students were seeing. A name the
  student set on their profile still takes priority. Brand-new students on a laptop are
  welcomed with "Welcome" instead of "Welcome back".
- Error messages no longer show raw codes such as "Failed to load questions (401)". They
  now say what happened in plain words, for example that the sign-in has expired.
- The daily goal and the 7-day activity row counted the day in UTC, so between midnight and
  5:30 AM in India they showed the previous day's numbers. They now use Indian local time.
- The phone home screen showed an outdated "9,400+ questions"; it now shows the live count.
  "1 days" now reads "1 day".

### Changed
- The once-a-day "welcome" confetti on the home screen is now only for students who have
  practised before, so it no longer covers a new student's first screen.
- On phones, the floating "Ask Pariksha AI · PRO" pill, which covered headings and links,
  is now a small round button.

### Removed
- The old three-slide onboarding windows for phone and laptop.
- The greyed-out "Pattern Practice · SOON" item from the laptop menu.

## 2026-12-01 — on branch `main`

### Changed
- Search results for the UPSC, APPSC, TSPSC and Police SI pages now use the words
  students actually type in Google, such as "previous year question papers with
  answers" and "Telangana & AP Police SI". Search Console showed about 120 searches
  over three months for Telangana Police SI papers and mock tests, with almost no clicks.
- The job that pings the backend every 10 minutes, so students rarely wait for it to
  start up, now runs on Cloudflare instead of GitHub. On GitHub it would have used
  more than the free monthly allowance once the repository is made private. The
  backend now runs only on Google Cloud Run, and the Render services are deleted.

### Fixed
- Refreshing the website no longer flashes a plain text version of the page before the
  app appears. Visitors now see the ParikshaGPT loading card for that moment, while
  Google still reads the full page text. If the app fails to load within 8 seconds,
  the text page is shown so the visitor is never stuck.

## 2026-11-30 — on branch `claude/vigilant-goldberg-naiesa` (not deployed yet)

### Added
- Everything needed to move the backend from Render to Google Cloud Run, for both
  production and staging: a one-time Google Cloud setup script, a script that copies
  each Render service's settings into Cloud Run, and an automatic GitHub deploy that
  runs the backend tests, ships the new version and switches back to the previous
  version if the health check fails. At current traffic this should cost close to
  nothing instead of about ₹700 a month. Render stays live until the domain switch
  is checked; the steps are in `deploy/cloudrun/README.md`.

### Changed
- The "wake Render" job that pings the API every 10 minutes is now a general
  "keep backend warm" job, so it keeps working after the move to Cloud Run.

## Unreleased — on branch `main`

### Fixed
- Two endpoints could leak real answers for paywalled premium papers to a free or
  logged-out-of-subscription user. `GET /practice` only restricted premium papers
  when a specific commission was requested — asking for questions without one (or
  for a commission with no free paper configured) skipped the premium check
  entirely, and the endpoint was also including the raw answer field in every
  response instead of stripping it. `POST /reveal-answers` (used after submitting
  an exam) never re-checked whether the requester's subscription still covered a
  question's paper, so a free account holding onto question IDs could pull real
  answers for premium content. Both now apply the same paper-access filter the
  read-only question endpoints already used correctly, and `/practice` strips
  answer fields from its response.
- App-crashing errors (the full-screen "Something went wrong" fallback) were never
  showing up in PostHog. PostHog's automatic error tracking only sees errors that
  reach the browser directly — React's error boundary catches crashes before they
  get that far, so the worst-case failures were invisible in monitoring. The error
  boundary now explicitly reports what it catches.
- Every marketing landing page (`/appsc-pyq`, `/tspsc-pyq`, `/upsc-pyq`, `/pricing`,
  `/exams`, `/police-si-pyq`, `/contact`) was telling Google its canonical URL is the
  homepage, since the `<link rel="canonical">` tag was hardcoded once in `index.html`
  and never updated per route (only the page title and description were). This told
  Google to treat those pages as duplicates of `/` and index the homepage instead —
  matching the "Alternate page with proper canonical tag" pages Search Console was
  flagging as not indexed. Canonical URL and `og:url` now update per route alongside
  the title/description.
- Logged-out visitors on mobile Chrome (not the installed app) were skipping the
  full marketing landing page entirely and landing straight on a bare "Continue
  with Google" screen — the same compact screen the installed PWA/native app
  shows on purpose. The check that picked between them was based on screen width
  alone, which doesn't distinguish "narrow browser tab" from "installed app."
  Now only the actual installed app (Capacitor native, or a PWA running in
  standalone display mode) gets the compact screen; a normal mobile browser tab
  sees the same full landing page a desktop visitor would. Matters most for
  first-time visitors from shared links, who'd otherwise see no context for
  what the app even is before being asked to sign in.
- Match-the-following tables (e.g. "Match List I with List II") could squeeze short
  values like years down to one digit per line on phones, when the paired List I
  text was much longer. The two columns now keep a fixed 62/38 width split instead
  of letting content fight over space, with font size and padding easing down
  slightly on narrow screens. Also removed an Android-only CSS rule that had been
  silently collapsing table columns to zero width in the native app.
- Changing your display name on the Profile page would look saved, then silently
  revert back to your Google account's real name the next time you logged in.
  The save and the on-load read both used Supabase Auth's own `full_name` field,
  which Google re-syncs from your account on every single sign-in — so a custom
  name never actually survived a re-login. Display name now lives in the app's
  own profile table instead: once you set it, nothing but you can change it again,
  and the default before you ever touch it is your email handle, not your Google
  account's real name.

### Changed
- PostHog was recording session replay for 100% of sessions with input masking off —
  costly (replay is billed separately and heavier than regular events) and a privacy
  gap (anything typed into a form was captured unmasked). Now samples ~15% of sessions
  and masks input fields by default.

## 2026-08-05 — merged to `main`, live in production

Everything below (this section plus the two after it) was developed on `staging`
over the past several days and merged to `main` today in one release, including
the full backend restructuring described further down.

### Added
- A "Mark for Review" bookmark button in exam mode, like standard CBT exam apps.
- A loading screen with cycling status text for the ~3 second gap after
  submitting an exam, instead of leaving the screen looking frozen.
- A shared, gradient-ring loading spinner and a chat "typing dots" indicator,
  replacing about 20 separate ad-hoc spinner implementations across the app
  with one consistent, more polished look.
- A pulsing "live" dot on the Active/Set-up status badges (leaderboard exam
  cards, homepage prep-plan card).
- A level badge on the mobile Profile page avatar, and color-coded Level/
  Streak/Accuracy metric cards (amber/orange/blue) instead of uniform teal.

### Fixed
- Production's `index.html` was still being cached for an hour (`max-age=3600`)
  even though this was already fixed on staging days ago — the fix itself had
  just never been merged to `main` until today. Visitors could sit on an old
  version of the site for up to an hour after any deploy. Confirmed fixed live
  right after this merge (`cache-control: no-cache, no-store, must-revalidate`).
- The nightly `user_attempts` cleanup job (keeps only the 30 most recent rows
  per user) had only ever been registered on staging, not production — it was
  assumed to be running on both. Production had quietly built up an 11-user,
  1,939-row backlog with nothing cleaning it up. Registered on production today.
- Practice mode: clicking "Next" while an answer was still being verified
  could make the following question show up as already answered (or stuck
  on "explanation loading"), even though nothing had been selected there
  yet. The verify/loading flags weren't tied to a specific question, so a
  late-arriving response from the question the user had already left could
  land on whatever question was now on screen.
- The Premium page's plan cards (6 Months / 12 Months) had no visible
  border, background, or rounded corners at all — a leftover inline style
  reset was silently cancelling every bit of CSS meant to style them,
  which is why they still looked broken after earlier styling attempts.
  Redesigned the pricing cards and benefits list while fixing this.
- Three mobile exam-mode bugs that looked unfixable because earlier attempts
  edited the wrong stylesheet: the real rules for phone-width exam mode live
  in a separate, more specific stylesheet that overrides everything else.
  The "Mark for Review" button was being force-hidden by a rule that
  accidentally lumped it in with unrelated tag-overflow logic; the question
  navigator's number buttons had no dark-mode styling at all, so they stayed
  stuck on a near-white background with barely-visible numbers; and the
  bottom Previous/Navigator/Next bar was shrunk down (48px icons to 38px,
  tighter spacing) since it was taking up too much space and looked clumsy.
- The leaderboard's "All Time / This Month / This Week" filter dropdown had
  no styling at all on desktop — its CSS was accidentally written inside a
  mobile-only rule, so it rendered as plain unstyled buttons.
- A PWA bug where the app could get stuck showing the desktop website layout
  on a phone instead of the mobile UI. The mobile/desktop decision was made
  once, at the very first instant the app loaded, before the phone's screen
  size and app mode had fully settled — and nothing ever rechecked it. It now
  double-checks shortly after load and reloads once, automatically, if it
  guessed wrong.
- An Android sign-in spinner icon that was visually static (not spinning)
  during login, because it referenced a CSS animation that didn't exist.

### Changed
- The results page no longer loads and paginates the full per-question
  review inline. It's now a separate page, reached via a "View Full
  Question Review" button, so the summary screen doesn't fetch or render
  every question's explanation up front.

## Also part of today's `main` release (developed on `refactor/split-main-py`)

### Fixed
- Payment endpoints (`routers/payments.py`) saved a Supabase-authenticated
  user's subscription under their raw login ID instead of their real account
  ID — same bug as the one found and fixed on the `fix/xp-streak-payment-integrity`
  branch off `main`, reapplied here since this branch already split the
  payment code into its own file.
- The database trigger that updates everyone's stats on each attempt never
  actually recalculated `streak` after someone's very first-ever attempt —
  it was permanently frozen at 1 for every user, and could silently overwrite
  a real streak when stats synced from the server on a new device.
- All day-boundary math (streak, daily activity, leaderboard weekly/monthly
  resets) used UTC instead of India time, which could put a late-night
  practice session on the wrong calendar day for this app's India-based users.
- The Progress page's "readiness" score had no minimum-sample guard on its
  accuracy component, unlike strong/weak subjects which already require
  5+ attempts — a couple of early answers could swing the whole score.

### Added
- A `changelog` skill (this file's own upkeep) — from now on, real code changes get
  logged here automatically instead of only living in git history.
- Automated tests for the backend and frontend — 725 tests total. Before this, the
  only way to know if a change broke something was clicking through the app by hand.
- TypeScript strict mode turned on for the frontend — catches a category of bug
  (using something that might not exist) before it ever reaches a user.

### Changed
- Split the old 9,248-line backend file (`backend/main.py`) into focused files by
  responsibility — logins, payments, admin tools, leaderboard/stats, question-serving
  — so each part can be read, tested, and fixed on its own. The main file is down to
  622 lines and now just wires everything together.
- Renamed and reorganized the database migration files so they're dated consistently
  instead of scattered with inconsistent names.

### Fixed
- User stats/XP could leak between different users sharing a browser session.
- The XP "level up" system had an off-by-one bug — the top tier was unreachable.
- Two search-pattern typos were silently filing content under the wrong topic.
- An admin tool crashed on a fresh server restart due to a missing import path.
- An admin error was being downgraded to a generic failure, hiding the real cause.
- Error messages from the server were sometimes silently discarded instead of shown.
- Clicking "Upgrade to Premium" could pass along the wrong data instead of the plan
  the user actually picked.

## On branch `refactor/professional-org` (merged into `refactor/split-main-py`)

### Fixed
- A live bug: an 880-line block of code was accidentally duplicated inside
  `main.py`, and the broken older copy — not the already-fixed one further down —
  was the one actually running. It could freeze the whole server under load for
  ~9 admin actions. Removed the dead duplicate.
- 3 real, pre-existing type errors, found while wiring up the first automated
  checks on pull requests — including an analytics count that was silently always
  reporting 0 instead of the real number of questions answered.

### Added
- Automatic checks on every pull request: does the frontend type-check, does it
  build, does the backend still start up. Nothing checked this before.
- A full staging environment — its own website address, backend server, and
  database — so new work can be tested safely before it reaches real users.
- Migration files for 6 database tables that existed live in production but had
  no record anywhere in the repo. If the database ever needed rebuilding from
  scratch, those 6 tables would have simply been missing.

### Removed
- Leftover files from two hosting providers (Railway, Vercel) the project
  migrated away from — unused code, config, and one unused dependency.

## Investigated, not yet fixed

- **Premium sign-up bug (2026-08-03)**: after moving to the new login system, a
  customer who pays while logged in through it can have their payment saved under
  the wrong internal ID, making them look unpaid later. Checked all current paying
  customers — no one is affected yet, but the bug is still live in `main` and will
  eventually catch a future payment. Fix is planned, not yet branched.
- **3 unexplained premium accounts**: 3 accounts have full premium access with no
  matching payment and no matching login account in Firebase at all — likely old
  test/beta grants, not real customers. Harmless, but not yet cleaned up.
