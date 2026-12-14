# Product Marketing Context

**Document version:** v3
**Last updated:** 2026-12-07

Shared context for the marketing skills in `.claude/skills/`. Drafted from the site's own copy
(`index.html`, `src/lib/pricing.ts`, `src/views/landing/`, `src/views/premium/`). Lines marked
**[to confirm]** are guesses the owner should check.

## 1. Product overview
- **One line:** Practise real previous-year questions (PYQs) for UPSC, APPSC, TGPSC/TSPSC and AP/TS Police exams, with AI explanations, timed mocks and daily current affairs — in English and Telugu.
- **What it does:** Official past papers turned into practice tests (Practice Mode and timed Exam Mode), every question explained by AI, attempt history and weak-area tracking, a daily current affairs briefing with a quiz, plus game-like practice (Battle, Sprint, Study Hall, Daily 10 streak).
- **Category (how people search):** "APPSC Group 2 previous year papers", "TGPSC Group 1 PYQ", "UPSC prelims PYQ with explanation", "AP police constable previous papers", "current affairs in Telugu".
- **Type:** Consumer web app (PWA at parikshagpt.in) plus Android app; freemium subscription.
- **Pricing:** Free plan = one full paper per commission (Practice + Exam mode). Premium: **₹299 for 6 months** or **₹599 for 12 months**, paid once via Razorpay (no auto-renewal). One free Premium day (24 h, once per account and per mobile number, checked by SMS code) after the first 10 answers. No struck-through "original" prices or "first 100" claims (removed 2026-12-14 as untrue).

## 2. Target audience
- **Who:** Government-job aspirants in Andhra Pradesh and Telangana, mostly 20–30, preparing for APPSC Group 1/2/3, TGPSC Group 1/2/3/4, AP/TS Police (SI, constable) and UPSC prelims. Many study in Telugu medium; many cannot afford big coaching fees. **[to confirm: age, share of Telugu-medium users]**
- **Main job:** "Show me what the exam really asks, and test me on it, so I stop wasting time on the wrong topics."
- **Other jobs:** Revise daily current affairs fast; know weak subjects; practise under exam timing.
- **Use moments:** Daily practice on a phone, evening current affairs, weekend full mocks, the last 2–3 months before an exam notification or prelims.

## 3. Personas
Consumer product, single user = buyer. Sometimes a parent pays. **[to confirm]**

## 4. Problems & pain points
- PYQs are scattered across PDFs, Telegram groups and coaching books; many have wrong or missing answer keys.
- Coaching (offline or big apps) is expensive; free YouTube/Telegram content is unstructured and unverified.
- Little good material in Telugu.
- No feedback: aspirants don't know which subjects or topics they are weak in.
- Emotional: fear of failing again after years of preparation, pressure from family, anxiety before notifications.

## 5. Competitive landscape
- **Students name no specific competitor** (owner, Dec 2026). The real alternative is free Telegram channels, YouTube and PDFs. Market players exist (Testbook, Adda247, SuperKalam, Unacademy, Sakshi Education, Eenadu Pratibha) but do not compare against them by name in copy.
- **Secondary:** Coaching institutes' printed PYQ books and test series.
- **Indirect:** Free Telegram channels and YouTube PYQ discussions.
- **Where they fall short:** Generic all-India focus, weak AP/TS state coverage, little Telugu, expensive bundles, ads and upsell noise; Telegram PDFs have no explanations or tracking.

## 6. Differentiation
- Only official past papers, organised by commission, exam and year; answers verified (doubtful answers are not shown to students).
- AI explanation for every question.
- Built for AP/TS exams first, with Telugu support.
- Very low price (₹299–₹599) versus coaching.
- Daily current affairs picked for APPSC/TGPSC/UPSC with an "Explained" section and quiz, linked to the syllabus and past questions.
- Game-like habit loop: Daily 10 streak, Battle, Sprint, Pariksha Score, leaderboard.

## 7. Objections & anti-personas
- "Is the content accurate?" → official papers, verified answer keys, report-an-error on every question.
- "Why pay when Telegram is free?" → explanations, tracking, mocks and no hunting for PDFs; less than the cost of one coaching book.
- "Will my exam be covered?" → list of live commissions and papers; new papers added as released.
- **Anti-personas:** people wanting video lectures or full courses; aspirants for exams outside the covered commissions (banking, SSC, railways). **[to confirm]**

## 8. Switching dynamics
- **Push:** Messy PDFs, no explanations, expensive coaching.
- **Pull:** Real papers in one place, AI explanations, Telugu, cheap.
- **Habit:** Telegram groups, printed books, friends' notes.
- **Anxiety:** Paying online to a new brand; whether papers are complete; whether the app will last.

## 9. Customer language
- Words aspirants use: "PYQs", "previous papers", "Group 2", "Group 1 mains", "notification", "prelims", "key", "cut-off", "mock test", "current affairs", "revision", "weightage".
- Use: "real exam questions", "practise", "explanations", "in Telugu", "free paper".
- Avoid: corporate jargon, "leverage", "AI-powered" as the main promise (lead with real papers and results), anything that sounds like a guarantee of selection.
- Glossary: PYQ = previous year question; Exam Mode = timed mock; Pattern Intelligence = topic weightage across years; Pariksha Score = readiness score.

## 10. Brand voice
- **Encouraging, not hype** — a senior who cleared the exam, not a salesman. Never promise selection.
- **Clear and short** — simple English, natural Telugu (not word-for-word translation).
- **Honest** — real labels, no fake numbers or fake urgency.
- Tone shifts: playful in games and streaks; calm and precise in explanations; respectful in errors and support.

## 11. Proof points
- About 11,900 questions from about 80 official papers live (confirmed by owner, Dec 2026).
- Commissions: UPSC, APPSC, TGPSC/TSPSC, APSLPRB, TSLPRB.
- Testimonials, user counts, success stories: none yet. **Never invent reviews or numbers** — collect real ones (in-app feedback prompt after a streak or a good score, shown only with the student's permission).

## 12. Goals
- **Primary goal:** Turn free aspirants into Premium buyers.
- **Key conversion:** Sign up → try the free paper → buy Premium (6 or 12 months).
- **Growth goals:** Organic search traffic to paper pages and daily current affairs; daily habit (Daily 10 streak, reminders).
- **Current metrics (PostHog + payments, 30 days to 2026-12-07):** about 151 visitors → 38 signed in (25%) → 12 started practice. The Premium page was opened 3 times; the plan popup was under-counted until paywall_viewed was added (Dec 2026). Payments ever: 4 paid, 12 checkouts opened but not paid (7 students), 2 failed. Biggest leaks: visit → sign-in and sign-in → first practice.

## 13. Paid ads
Not running paid ads (owner, Dec 2026).

## 14. Learnings
- Emails were landing in spam (Dec 2026) — fix domain authentication before email campaigns.
- Students care about how the site looks and feels on phones; design must be engaging and easy to navigate.

## Changelog
- v1 (2026-12-07): First draft from the codebase.
- v2 (2026-12-07): Owner answers: no named competitors, counts confirmed, no paid ads, no testimonials yet (do not invent).
- v3 (2026-12-07): Funnel and payment numbers added; real-review collector built (reviews show only with consent + admin approval).
