# Scripts and tools

Last checked: **14 Dec 2026**.

Scripts are run by hand on the owner's laptop (with `backend/.env` filled in). The live server
does not run them, with one exception noted below. Most write to the **production database**, so
read a script before running it and use its dry-run option when it has one.

```bash
cd backend && source venv/bin/activate
python scripts/<name>.py --help
```

## Website build scripts (`scripts/`)

Run automatically by `npm run build`. See [frontend.md](frontend.md#static-pages-written-at-build-time).

| File | Job |
|---|---|
| `generate-seo-pages.ts` | static landing pages and `sitemap.xml` |
| `generate-paper-pages.ts` | `/papers`, one page per paper, and one hub per exam (`paper-families.ts`) |
| `generate-topic-pages.ts` | `/questions`, one page per subject and per syllabus topic, with solved previous-year questions |
| `generate-ca-pages.ts` | current-affairs story pages, month archives, `ca-latest.json` |
| `static-page.ts` | shared page frame for the paper and current-affairs pages |
| `generate-og-image.py` | draws the 1200×630 social-share image (run by hand; not part of the build) |

## Backend scripts (`backend/scripts/`, 88 files)

Most were written while cleaning up particular papers and have not changed since 12 Aug 2026.
The groups below are judged from each file's name and opening comment.

### Used by the live code — keep

| File | Why |
|---|---|
| `auto_tag_patterns.py` | loaded by the admin pattern tools (`routers/admin.py`, `pattern_tagger.py`) |

### Reusable tools — keep

| File | Job |
|---|---|
| `delete_pdf_questions.py` | delete every question that came from one source PDF |
| `generate_all_explanations.py` | write explanations for questions that have none |
| `generate_pattern_explanations.py` | explanations for SSC pattern questions |
| `repair_explanations.py` | rewrite weak explanations for statement-type questions (`--dry-run`) |
| `repair_match_questions.py` | repair match-the-following questions in all papers |
| `repair_missing.py`, `recover_missing_questions.py` | re-extract questions missing from a paper |
| `fix_duplicate_options.py` | remove options that were copied into the question text |
| `fix_ti_ligature.py` | fix the OCR "ti" letter drop in question text |
| `parse_and_ingest.py` | load questions from a clean text file |
| `backfill_leaderboard.py`, `backfill_public_catalog_materialized.py`, `backfill_practice_ready.py`, `backfill_canonical_taxonomy.py`, `rebuild_paper_metadata.py`, `reconstruct_user_stats.py` | rebuild prepared summary data |
| `freeze_public_catalog.py`, `restore_catalog_snapshot.py` | save and restore the public catalog |
| `audit_quality.py`, `audit_public_catalog.py`, `audit_missing_public_rows.py`, `baseline_question_audit.py`, `compare_question_baseline.py` | read-only quality checks |
| `retag_state_taxonomy.py`, `retag_subject_mismatch_audit.py`, `retag_low_quality_taxonomy.py` | check or redo subject/topic tags |
| `sync_explanations_to_staging.py` | copy explanations from production to staging |

### One-time fixes — finished, proposed for `backend/archive/`

Each was written for one paper or one past problem.

- **Single papers:** `apply_key.py`, `audit_cdpo.py`, `fast_patch_cdpo.py`, `fix_cdpo_answers.py`,
  `repair_cdpo_quality.py`, `delete_eo.py`, `fix_dao_match_tables.py`, `repair_dao_q9_q10.py`,
  `fix_tspsc_match_questions.py`, `inject_answers.py` (one TSPSC key), `patch_group1_prelims_answers.py`,
  `regenerate_group1_prelims_explanations.py`, `repair_tspsc_group1_2024.py`,
  `repair_tspsc_explanations.py`, `repair_12_broken.py`, `repair_librarian_options.py`,
  `repair_capf_4_questions.py`, `repair_aee_civil_explanations.py`, `repair_split_aee_questions.py`,
  `reprocess_aee_cbt.py`, `fix_final.py`, `fix_history.py`, `fix_tiger.py`,
  `repair_indus_valley_bucket.py`, `reupload_named_papers.py`
- **Past clean-ups:** `global_db_fix.py`, `repair_accuracy.py`, `repair_all_mismatches.py`,
  `repair_failures.py`, `batch_repair_answer_only.py`, `recover_truncated_questions.py`,
  `regenerate_verified_explanations.py`, `retag_format_residue.py`, `fix_ssc_patterns.py`,
  `retag_ssc_patterns.py`, `backfill_user_profiles.py`
- **The move from Firebase:** `export_firestore_exam_sessions.py`,
  `migrate_exam_sessions_to_supabase.py`, `keep_latest_exam_sessions.py`
- **Old importers:** `examrobot_scraper.py`, `telegram_scraper.py`

**Not moved yet.** Moving them needs the owner's yes. Before moving, check that no live file
imports the script (`grep -rn "<name>" backend --include=*.py`); some names match functions
inside `pipeline.py` or `routers/admin.py`, which are not the same thing.

### Old test files

`backend/scripts/test_*.py` (19 files) are early checks. `pytest` does **not** run them: the real
tests are in `backend/tests/` (`pytest.ini` → `testpaths = tests`). They can move to the archive or
into `backend/tests/` if still useful.

## Backend files not loaded by the server

These sit in `backend/` but nothing imports them: `models.py`, `export_firebase_users.py`,
`scratch.py`, `pattern_classifier.py`, `ai_engine/claim_verifier.py`,
`extractor/extract_pdf_solutions.py`, `extractor/extract_ssc_pattern.py`,
`extractor/fix_ssc_data.py`, `extractor/ocr_pdf_solutions.py`. Details in [backend.md](backend.md).

## `backend/archive/`

Already-retired scripts (14 files). Nothing imports them; do not import from here.
