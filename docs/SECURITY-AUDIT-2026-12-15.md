# Security audit — 15 Dec 2026

A focused audit of `main` at commit `7833f40`, done by reading the code. It follows the
method of Cloudflare's security-audit skill (guidance mode): a finding needs a named
attacker, an input they control, and a missing or wrong control on its path, with the file
and line. Nothing was run against the live site, and nothing in this report has been
fixed yet.

The 14 Dec audit run on the owner's laptop never wrote its report, so this one replaces it.
It also re-checks the unpushed security commit of 7 Oct (`ece06be`, kept on the branch
`backup/security-audit`).

## Summary

| # | Severity | Problem | Who can do it |
|---|---|---|---|
| 1 | **High** | One Razorpay payment can be replayed to renew Premium forever | Anyone who paid once |
| 2 | **High** | Free accounts can learn every Premium answer through `/attempt` | Any signed-in student |
| 3 | **High** | Leaderboard points can be made up without limit | Any signed-in student |
| 4 | **High** | Any 3 flags hide a question from everyone; one account can do it alone | Any signed-in student |
| 5 | Medium | Ask AI is meant to return only question-bank questions, but the server still has two Gemini paths a script can reach | Any Premium student |
| 6 | Medium | Anyone, without signing in, can hide any current affairs card | Anyone |
| 7 | Medium | The per-IP request limit trusts a header anyone can fake | Anyone |
| 8 | Medium | Admin access trusts the email in a sign-in token without checking it was verified | Depends on sign-in settings (check) |
| 9 | Medium | Out-of-date backend libraries with known security bugs | — |
| 10 | Low | `FORCE_PREMIUM` and a "from this server" shortcut skip the Premium check for AI | Only if misconfigured |
| 11 | Low | Logged-in question lists are marked `Cache-Control: public` | Only behind a shared cache |
| 12 | Low | No Content-Security-Policy or Permissions-Policy header | — |
| 13 | Low | The staging website can be indexed by Google | — |
| 14 | Low | Telegram rate-limit exemption is granted to any request that sends the header | Anyone |

No secrets were found in the code. `firebase-applet-config.json` holds a Firebase web key,
which is public by design, and the keys in CI files are fake test values.

---

## High

### 1. One payment can be replayed to renew Premium forever

`backend/routers/payments.py:296-324` (`POST /payment/verify`)

`verify_payment` checks the Razorpay signature, that the order belongs to the caller, and
the amount. It never checks whether that order was already used. `_activate_premium_subscription`
(`backend/subscriptions.py:223`) then sets the expiry to **now + 182 or 365 days**.

**How:** a student pays ₹299 once and keeps the `order_id`, `payment_id` and `signature`
from the browser. Five months later they send the same body to `/payment/verify` again.
The signature is still valid, so Premium runs for another 182 days from that day. This
repeats forever.

**Fix:** only activate when the `payments` row moves from `created` to `paid` in the same
update (`update ... where razorpay_order_id = ? and status <> 'paid'`, and activate only if
a row changed). Do the same in the webhook, so a Razorpay retry can't extend Premium either.
For a real renewal, extend from the later of now and the current expiry.

### 2. Free accounts can learn every Premium answer through `/attempt`

`backend/routers/engagement.py:592-680` (`POST /attempt`), also `/attempts/bulk` (`:689`)

`/attempt` takes any `question_id`, looks up its correct answer, and returns `isCorrect`.
It never checks whether the student may see that question. A free student can send A, B, C
and D for any Premium question, and one of the four replies says `isCorrect: true`.

**How:** question IDs come from the public pages and from `/questions`. With the
1,200-requests-per-10-minutes limit, one account learns about 300 answers in 10 minutes;
a few free accounts copy all 11,875 in a few hours. This undoes the 6 Dec lock-down
(`20261206_lock_questions_explanations.sql`), which exists to stop exactly this copy.
Every probe also inserts a wrong attempt into the student's stats.

**Fix:** in both routes, apply the same check as `GET /questions/{id}`
(`_require_exam_access_or_daily`, or the free-paper list) before reading the answer, and
reject or skip questions the student may not open. In bulk, check each question.

### 3. Leaderboard points can be made up without limit

`backend/routers/engagement.py:716-725` (`POST /attempts/bulk`) and
`backend/migrations/20260706_user_stats_trigger.sql:55`

The database trigger adds 10 points for every correct attempt row. Two holes:

- In `/attempts/bulk`, when a `question_id` is not in the database, the code falls back to
  the client's own `is_correct` (`else: is_correct = a.is_correct`). A request with made-up
  IDs and `is_correct: true` gets 10 points each.
- The `attempts` list has no size limit, and `/attempt` accepts the same question again and
  again with a new `client_attempt_id`. Each repeat is more points.

**How:** one request with 10,000 made-up attempts puts any account at the top of the
leaderboard.

**Fix:** never trust `is_correct` from the client; count a missing question as not correct.
Cap `attempts` (for example 300, a full mock). Give points only for the first correct
attempt per student per question per day, for example with a unique index the trigger
respects.

### 4. Any 3 flags hide a question from everyone

`backend/routers/public.py:807-845` (`POST /questions/{id}/flag`)

The duplicate check uses `body.user_id`, a value the client sends, not the signed-in user.
When `user_id` is left out there is no duplicate check at all. At 3 flags the question is
set `is_active = false`. The `note` field has no length limit, and each flag emails the
owner.

**How:** one free account sends 3 flags per question ID for every question in a paper.
The paper disappears for all students until the owner restores it by hand. Done in a loop,
it empties the question bank and floods the owner's inbox.

**Fix:** take the user from the token (`_current_user["uid"]`), ignore `body.user_id`, add
a unique index on `(question_id, user_id)`, count distinct users, and cap `note` at about
500 characters. Hiding should need flags from several accounts that have used the app for a
while, or should only mark the question for review.

---

## Medium

### 5. Ask AI should only return question-bank questions, but the server can still call Gemini

`backend/routers/ai_layer.py:851-860` (mode handling), `:968-1000` (made-up questions),
`:1015` onwards (explainer mode)

The app only ever sends `mode: "questions"` (`src/views/AICopilotView.tsx:136`,
`src/components/AITutorChatDrawer.tsx:206`), and in that mode the answer comes from the
question bank, not from AI. The server still has two paths that do call paid AI:

- **Made-up questions:** in questions mode, when the question bank has nothing for a
  topic, the server asks Gemini to write 3 new MCQs and shows them to the student as if
  they were exam questions. This also breaks the promise that Ask AI only shows real
  previous-year questions.
- **Explainer mode:** the server still accepts `mode: "explainer"` (and `notes`, `summary`,
  `context`, `explain`), which runs a Discovery Engine search and a Gemini answer. The app
  never sends it, but anyone with a Premium token can.

Neither path has an AI-specific limit, and `prompt`, `query` and `conversation_history`
have no maximum length.

**How:** a single ₹299 account, scripted, sends thousands of long requests a day in
explainer mode, or asks for topics the bank doesn't have, and each one is a paid AI call.

**Fix:** remove the made-up-questions fallback and say "no questions found" instead
(as the 7 Oct commit did); refuse every mode except questions mode for students (keep
explainer for admins only, or delete it); add `max_length` to the text fields. With both
AI paths closed, no per-student AI limit is needed.

### 6. Anyone can hide any current affairs card without signing in

`backend/routers/current_affairs.py:609-640`

For a visitor who is not signed in, the "reporter" is a hash of the connection address and
the `User-Agent` header. Changing the `User-Agent` makes a new reporter. Three reports hide
the card.

**How:** three requests with three different `User-Agent` values hide a story; a loop hides
the whole day's edition.

**Fix:** require sign-in to report, or let reports from people who aren't signed in count
only towards an alert to the owner, never towards hiding the card.

### 7. The per-IP request limit trusts a header anyone can fake

`backend/main.py:452-453`

The limiter uses the first address in `X-Forwarded-For`. The client writes that part of the
header; Cloud Run adds the real address at the end.

**How:** a scraper sends a random `X-Forwarded-For` value with each request and is never
limited.

**Fix:** use the last address in `X-Forwarded-For` (the one Google's load balancer adds),
or the connection address.

### 8. Admin access trusts the email in a token without checking it was verified

`backend/auth.py:313-320` (`verify_admin`), also `_is_admin` in `current_affairs.py` and
`reviews.py`

Production runs `APP_ROLE=both`, so every `/admin/*` route is live, and admin access
depends only on the `email` in a Supabase or Firebase token. Neither path checks
`email_verified`. `_backfill_uid_mapping` (`auth.py:160`) also links accounts by email.

**How:** if email-and-password sign-up is ever turned on in Supabase or Firebase without
email confirmation, someone could create an account with the owner's email and get a token
with that email. That would give full admin access, and through the email link, another
student's history and Premium.

**Check now:** in Supabase, Authentication → Providers, email sign-up is off, or "Confirm
email" is on. In Firebase, Authentication → Sign-in method, Email/Password is off.
**Fix in code:** require `email_verified` to be true (Firebase), and for Supabase require
the Google provider (`app_metadata.provider == "google"`) or a confirmed email, before
trusting `email` for admin checks or account linking.

### 9. Out-of-date backend libraries

`backend/requirements.txt`, checked with `pip-audit` on 15 Dec:

| Library | Version | Known issues | Where it matters |
|---|---|---|---|
| starlette | 0.52.1 | 10 | The web framework: every request |
| python-multipart | 0.0.22 | 10 | Form and file parsing: every upload |
| pillow | 11.0.0 | 71 | Images in PDF extraction (admin only), fixed in 13.0.0 |
| python-dotenv, setuptools | — | 5 | Build and start-up only |

The website (`npm audit`, production packages) has 14 issues, 4 high, all in Firebase
server libraries (`@grpc/grpc-js` and others) that don't run in students' browsers.

**Fix:** update starlette (through fastapi) and python-multipart first, then pillow; run the
backend tests.

---

## Low

### 10. Two shortcuts skip the Premium check for AI

`backend/routers/ai_layer.py:806-811`. `FORCE_PREMIUM=true` gives everyone free AI, and a
request whose connection address is `127.0.0.1` with no sign-in skips the check. Neither is
reachable on Cloud Run today, but one wrong setting opens both. Fix: as in the 7 Oct
commit, allow `FORCE_PREMIUM` only when `APP_ENV` is development, and delete the localhost
shortcut.

### 11. Logged-in question lists are marked cacheable by shared caches

`backend/routers/public.py:338`. `GET /questions` needs sign-in and depends on the
student's plan, but sets `Cache-Control: public, max-age=300`. `public` lets a shared cache
keep a response to a signed-in request. No shared cache sits in front of the API today; if
one is added, free students could get Premium pages. Fix: `private, max-age=300`.

### 12. No Content-Security-Policy or Permissions-Policy

`firebase.json`. Also raised in the 8 Dec audit. Fix: add a CSP in report-only mode first,
listing Supabase, PostHog, Google, Razorpay and the API; and
`Permissions-Policy: camera=(), microphone=(), geolocation=()`.

### 13. The staging website can be indexed

`firebase.json` (staging target). Add `X-Robots-Tag: noindex, nofollow` to the staging
headers, as the 7 Oct commit did.

### 14. Telegram rate-limit exemption

`backend/main.py:444`. Any request to `/telegram/webhook` that sends the secret header,
with any value, skips the rate limiter. The route itself rejects a wrong secret, so the
cost is small. Fix: compare the secret before skipping.

---

## Checked and fine

- **Sign-in tokens:** Supabase tokens are checked against the project's public keys,
  expiry is enforced, and a token without a user id is refused. Firebase tokens are checked
  with Google's keys.
- **Admin key:** `X-Admin-Key` only works from the server itself; `/admin/invalidate-cache`
  needs the real key and only clears caches.
- **Payments:** order amounts are set by the server; Razorpay signatures are compared in
  constant time; an order can't be used by another account (except for replay, #1).
- **Answers and explanations:** `GET /questions` strips answers; `/reveal-answers`,
  `/explanation/{id}` and `/explanations/batch` check Premium per question (the gap is only
  `/attempt`, #2).
- **Exam sessions:** a session is returned only to its owner.
- **Cron routes** (`/reminders/run`, `/ca/run`, `/ca/publish`, `/telegram/run`) need the
  secret cron key or the owner.
- **Telegram webhook:** checked with a secret made from the bot token.
- **Push subscriptions:** only addresses of real push services are accepted, so the server
  can't be made to call other addresses.
- **Email unsubscribe:** a random per-person token, and unsubscribing needs a button press,
  not just opening the link.
- **Website:** the only raw HTML is KaTeX output with its safe defaults.
- **Secrets:** none in the code or the git history files checked.

## Not checked here

- The live Supabase settings: whether `20261207_security_hardening.sql` (the leaderboard
  write hole) was run on production, the sign-up settings in #8, `pg_net` schema, and
  leaked-password protection.
- The admin app in `frontend/`, which only runs on the owner's laptop.
- The PDF extraction pipeline, which only the owner can reach.

## Suggested order

1. #1 payment replay and #2 answer leak: the two that cost money. #5 is a quick fix (close the two AI paths).
2. #3 leaderboard and #4 flags.
3. #8: check the sign-up settings today (5 minutes in the dashboards).
4. #5, #6, #7, #9.
5. The Low items.
