# Branch Stability and Product Execution Plan

**Owner:** Product and engineering

**Scope:** `main` and `staging` only. No full-branch merge from staging to
production is permitted.

## Product decision

ParikshaGPT is a **State PSC PYQ Intelligence** product. Its core learner loop
is:

```text
Verified PYQ → attempt → answer/trap review → weak-area signal
→ focused revision → next verified PYQ set
```

Chat, Current Affairs, dashboards, PWA, notifications, and premium access are
supporting systems. They must make the PYQ loop more reliable and useful; they
are not independent reasons to add complexity.

## Evidence baseline — 2026-10-08

| Surface | Verification | Result |
|---|---|---|
| `main` learner frontend | `npm test -- --run` | 300 passed |
| `main` learner frontend | `npm run lint` | passed |
| `main` backend | `pytest -q` | 440 passed |
| `staging` learner frontend | `npm test -- --run` | 299 passed |
| `staging` learner frontend | `npm run lint` | passed |
| `staging` backend | `pytest -q` | 509 passed |
| `staging` learner/admin builds | production builds | passed |

These are code-level checks, not proof that a deployed environment has the
right secrets, migrations, data, push credentials, or real-device behaviour.

The branches have intentionally diverged:

- `main` has 71 commits not in `staging`, including production SEO and study
  material work.
- `staging` has 142 commits not in `main`, including AI, Current Affairs, PWA,
  notifications, migrations, and experimental UI work.
- The diff spans 159 files, so merging `staging` wholesale would be unsafe.

## Branch operating model

| Branch | Role | Allowed work |
|---|---|---|
| `main` | Production release line | Narrow, independently tested release packets only |
| `staging` | Integration and product validation | New work, repairs, device testing, migrations, and feature evaluation |

Every change in staging must be committed in a small, purpose-specific packet.
Only packets that meet the relevant release gate may be selectively moved to
`main`. Production SEO and study materials stay main-specific unless staging
needs them for a particular validation.

## Feature register categories

The existing feature inventory will be classified into these states before
changing behaviour:

| State | Meaning |
|---|---|
| Production stable | Code and production smoke test are complete |
| Staging ready | Automated checks and real staging tests are complete; release candidate |
| Needs repair | A known correctness, UX, security, or data defect exists |
| Needs validation | Code exists but device/data/environment behaviour is unproven |
| Deferred | Does not currently improve PYQ learning outcomes |

Priorities are assigned as follows:

- **P0:** answer correctness, question access, authentication, payment,
  security, data loss, production stability.
- **P1:** PYQ practice, results/review, mistake analysis, dashboard, mobile
  usability, performance.
- **P2:** Chat, Current Affairs, notifications, messaging.
- **P3:** cosmetic animation, secondary discovery, and non-essential polish.

## Immediate release gates

### P0 — both branches

1. Verify auth persistence, logout, account switch, and premium access in a
   real browser and installed PWA.
2. Verify a free user cannot access premium questions or reveal premium answer
   data through direct API calls.
3. Verify the production and staging database schemas are known, migrations
   are applied in order, and no staging migration is applied to production by
   accident.
4. Verify API environment values, admin identity restrictions, rate limits,
   error logging, backups, and uptime checks.
5. Define a deployment smoke-test checklist for landing, login, practice,
   mock, results, payment, and admin publishing.

### P1 — PYQ experience

1. Audit a representative sample from UPSC, APPSC, TSPSC, TSLPRB, and APSLPRB
   for source paper, year, options, answer key, topic, and explanation quality.
2. Standardise question provenance in learner UI: commission, exam, year,
   paper, subject/topic, and answer-status handling.
3. Ensure every attempt ends with a concrete next action: review mistakes,
   retry weak topic, or start a targeted verified set.
4. Simplify the dashboard around preparation signals: accuracy, consistency,
   weak areas, recent mistakes, and the next recommended action.
5. Remove unsupported claims and decorative UI that does not help a learner
   choose the next action.

### P2 — staging-only feature validation

#### Question Mode / Chat

Question Mode is database-first: the browser requests the backend, and the
backend returns verified question-bank matches. It must not present generated
questions as PYQs. Validate:

- commission/topic matching, including Telangana and Andhra terminology;
- pagination with no repeats;
- no paid model call for verified-question retrieval;
- safe empty-result response;
- explanation/trap answers clearly separated from verified question data;
- premium, rate-limit, and error behaviour.

#### Current Affairs

Current Affairs is release-ready only when every visible item has:

- source, publication date, and freshness status;
- commission/subject/syllabus relevance;
- concise exam implication and revision takeaway;
- an editorial/admin approval state;
- related PYQs only where the relationship is real;
- no duplicates, stale items, or ceremonial/irrelevant updates.

#### PWA, notifications, and messaging

- PWA install, update, offline fallback, and login persistence must be tested
  on Android and iOS where supported.
- Notification permission must be requested only after a clear user action.
- Test delivery while the app is open, backgrounded, and closed.
- Messaging remains disabled from production release planning until its actual
  user-facing purpose, permissions, moderation, and delivery path are verified.

## Delivery order

```text
1. P0 branch/environment audit
2. PYQ correctness and practice/review flow
3. PWA/auth/mobile production hardening
4. Dashboard and daily-plan simplification
5. Database-first Question Mode validation
6. Current Affairs editorial and data-quality validation
7. Notifications/messaging
8. Optional visual polish
```

## Release packet rule

Each packet moved from staging to main must include:

1. a focused commit set;
2. automated test, type-check, and build evidence;
3. any migration/environment requirements;
4. a documented manual smoke test;
5. rollback instructions.

This process prevents a professional-looking screen from hiding a broken answer
key, leaked premium content, failed login, or unreliable data pipeline.
