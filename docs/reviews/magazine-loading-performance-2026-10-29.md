# Magazine image loading

Live probes found the catalogue around 0.45 seconds, with image samples taking
about 3–4 seconds. One initial image request returned a transient 503; subsequent
requests succeeded. The hosted frontend still reported the older c99a1a2 release,
so the previously prepared auth-wait repair was not yet live. No Render/GitHub
deployment status or logs were available through this session.

Changes:

- Public sample routes accept `thumbnail=true`; library/shelf covers request a
  480px watermarked image. Full reader pages keep their original resolution.
- A bounded process-local cache reuses source bytes for up to two minutes:
  at most 12 entries and 4 MB combined. It is used inside the existing bounded
  render slot, so adding the cache does not create another unbounded worker
  queue. The shared cache helper still uses JSON sizing by default; the magazine
  byte cache explicitly uses byte length.
- Publication, sample bounds, entitlement and private-bucket checks remain
  fresh. Personalised image responses are not cached. Invalid source downloads
  clear the cache so a transient bad response cannot poison subsequent retries.
  Existing no-store response headers remain in place.

Verification:

- On the actual supplied cover, local output fell from 259,984 bytes at
  1400px to 54,224 bytes at 480px, approximately 79% smaller. Local image rendering
  measured 273ms versus 90ms in that run. These are local measurements, not a
  claim of deployed end-to-end latency.
- Full backend run: 654 passed and 25 skipped (database-dependent checks without
  a test PostgreSQL DSN). After adding the invalid-download retry regression,
  the final related test run passed 47 tests. No live credentials were used.
- Tests verify one Storage download for thumbnail then full-size reads, full
  reader resolution, different watermarks for different readers, fresh unlock/
  publication/private-bucket checks even with a warm cache, thumbnail sample
  bounds, cache expiry/byte limits, and invalid-download recovery.
- 13 related frontend tests, type check and magazine-enabled website build pass.

The source changes require both staging backend and frontend deployment. No SQL,
re-upload, payment change or production rollout is included. Cold source loads
still depend on Storage/API availability; these checks do not establish a
capacity target or eliminate hosting startup delays.
