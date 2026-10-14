# Exam-focused national current affairs curation

## Reference review

The supplied SuperKalam Daily News PDF contains summaries, GS tags, key highlights, detailed insights and key concepts. Its topic mix spans digital payments, AI governance, PFAS pollution, air pollution, public health, legal aid, preventive detention, inflation, foreign relations and security. This demonstrates a broad editorial selection strategy, not evidence of the competitor's scraping implementation. The PDF's factual claims were not independently verified or used as production news records.

## Implemented flow

The admin national-news control now calls POST /admin/current-affairs/scrape-edition and defaults to public feeds from The Hindu, Indian Express and PIB, with individual source choices. The existing PIB-only and regional endpoints remain compatible.

The Hindu feeds cover national affairs, business, science/technology and editorials. Indian Express feeds cover Explained, India, business and editorials. Sections are interleaved and URL-deduplicated. A bounded pool of approximately three times the requested edition size is considered across publishers. The edition considers today and yesterday by India calendar dates and preserves actual publication dates. PIB releases without RSS dates use article-page dates. Future, older and undated articles are not relabelled as today's news.

An explicit structured AI assessment scores exam value before summaries are generated. It prioritizes legal/constitutional developments, concrete policies, authoritative reports/indices, economy, environment, science, security, foreign relations and substantial syllabus explainers. Routine publicity, ceremonial speeches, promotional success stories and peripheral news are filtered out. Candidates scoring below 60 are excluded; eligible stories are ranked before insertion. This remains model-assisted selection, requiring admin review, not a guarantee of factual accuracy or comprehensive coverage.

Existing embedding deduplication can avoid repeated coverage of the same event. New stories are database-confirmed UUID drafts and remain unpublished until review. Briefing prompts require source-grounded facts, editorial opinion/fact separation, key syllabus definitions and a prelims/mains connection within the existing static_gk_link field. A defensible source-based micro-quiz is optional, never fabricated as a generic fallback. No new database columns or migration are introduced by this change.

The source body extractor uses public article bodies and rejects explicit paywalls or restricted JSON-LD metadata. It does not bypass publisher controls. Feed/article errors are reported individually and cannot be mistaken for successful coverage. Authorized uploaded source documents remain an alternative when access is restricted. Selection priority and rationale are returned in the scrape response, not persisted as new columns. No daily scheduler has been installed; collection is triggered from the admin portal.

## Verification

576 backend tests passed with inert credentials; typechecking and the admin build passed. New tests cover date windows, source URL checks, section interleaving, restricted article rejection, body/date extraction, exam ranking, source failure isolation and invalid API source options.

Live read-only checks: representative RSS feeds for all three publishers returned HTTP 200. The Hindu national feed contained 60 items with latest pubDate on October 14; Indian Express Explained contained 200 with latest pubDate on October 14. PIB contained 20 and its first item had no RSS pubDate. One Hindu article's body and original October 13 publication date were extracted successfully. The first tested Indian Express article was explicitly subscriber-restricted and was skipped. The first PIB detail request was blocked by the cloud egress proxy (403); its RSS request succeeded. These observations do not guarantee access to all sections/articles or access from the user's Mac.

Live Vertex selection/generation, staging writes, approval and hosted publication were not executed from this workspace. The local admin backend must remain running on port 8000. The previous 20261014_current_affairs_briefing_fields.sql migration is still required, as previously applied by the user. Production and remote staging have not been deployed by this change.

## Local adoption

Fetch staging-redesign and cherry-pick this commit into the user's local staging checkout, preserving their uncommitted work. Restart the backend with the existing staging dotenv command, refresh the admin UI (restart its dev server if needed), choose a small edition size and inspect each proposed source/date/exam connection. Confirm one approval appears on hosted staging before scaling up. Stop on Git conflicts; do not reset files. No further SQL is required for this commit.
