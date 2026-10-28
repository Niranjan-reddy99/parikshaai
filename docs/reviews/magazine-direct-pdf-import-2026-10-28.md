# Direct local PDF import — 28 October 2026

The original ZIP-only admin picker disabled PDFs in macOS, which made the
magazine workflow difficult to use. The local admin now accepts a PDF directly,
asks for its title/month/sample count, prepares pages on the operator's machine
and uploads a private draft. ZIP import is retained for prepared packages.

## Boundaries

- Direct conversion requires the private `admin` role, a loopback connection and
  a loopback request host. Hosted/public backends reject it.
- Only WebP images and accessible text enter hosted storage. Temporary PDF/ZIP
  files are private and cleaned up after success/failure. The student's original
  PDF download protection and server-side watermarks are unchanged.
- PDF preparation is bounded to 25 MB, 200 pages and one operation at a time.
- `scripts/run_magazine_admin.py` starts both local servers with the existing
  Python environment, checks the intended staging project and occupied ports,
  and stops only its own processes. It does not change local files or install
  dependencies. The loopback admin origins are explicitly permitted locally.
- A restrictive Storage policy is supplied separately so old broad read policies
  cannot grant raw clean-page access. It affects the magazine bucket only.
- Payments, memberships, learner layout and production remain unchanged. No new
  dependency was introduced.

## Evidence

- TypeScript check passed; 485 frontend tests passed.
- Full backend run passed 668 tests before the additional Storage-guard tests;
  the follow-up 16-test PDF/launcher/Storage suite passed after adding them.
- Learner and admin builds passed with the magazine flag enabled.
- Two browser cases at 360/1440 px selected the actual uploaded PDF and sent its
  bytes to a loopback test receiver, with no page errors or horizontal overflow.
  This used a mocked admin token/storage response, not live account credentials.
- An offline API import of the actual booklet produced 44 WebP page uploads
  against mocked storage and a confirmed unpublished draft response. No actual
  Supabase assets or publication were created in these tests.
- Real PostgreSQL tests prove that anon/authenticated roles cannot read magazine
  objects alongside a pre-existing broad read policy, while other buckets and
  server reads retain access.

Before importing a real issue, apply
`backend/migrations/20261028_magazine_storage_guard.sql` in staging. Local Mac
startup, actual credentials/storage policies and real referral OAuth still need
the operator's staging session; automated tests do not prove those integrations.
