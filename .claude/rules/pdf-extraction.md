---
paths:
  - "backend/pipeline.py"
  - "backend/extractor/**"
  - "backend/scripts/repair_*.py"
  - "backend/cache/**"
---

# PDF Extraction Pipeline — rules

Moved here from `CLAUDE.md` on 19 Dec 2026, unchanged, so they load only for extraction work.

## Zero-Error Standard

This is the most critical component. Human intervention = failure. Every paper must extract 100% automatically.

### Pipeline Stages

```
PDF Upload
  → Stage 1: Pre-processing  (deskew, denoise, contrast boost)
  → Stage 2: OCR             (Tesseract + PyMuPDF hybrid)
  → Stage 3: Layout Analysis (detect columns, tables, match-the-following)
  → Stage 4: Question Parser (regex + structural heuristics)
  → Stage 5: AI Tagging      (subject / topic / difficulty — cheap model)
  → Stage 6: Validation      (completeness checks before DB insert)
  → Stage 7: Repair Pass     (auto-fix any question that failed validation)
  → Stage 8: DB Insert       (idempotent via question_hash)
```

### Question Detection Rules

- Questions start with: `1.`, `1)`, `Q1`, `Q.1`, `(1)` — handle ALL variants
- Multi-line questions must be joined (a question doesn't end until the next number or option starts)
- Options: `(A)`, `A.`, `A)`, `(a)`, `a.`, `a)` — handle ALL variants
- Always 4 options (A–D) unless explicitly 5 (A–E) — if less than 4 found, flag for repair

### Special Question Types

**Match-the-following** — store as structured JSON:
```json
{
  "type": "match",
  "column1": ["1. Item A", "2. Item B", "3. Item C"],
  "column2": ["a. Desc X", "b. Desc Y", "c. Desc Z"],
  "options": ["A-1, B-2, C-3", "A-2, B-3, C-1"]
}
```

**Assertion-Reason:** `{"type": "assertion_reason", "assertion": "...", "reason": "...", "options": [...]}`

**Statement-based:** Numbered statements stored as list, then options referring to them.

**Image questions:** Tag `has_image: true`, store cropped image in Supabase Storage. Never discard.

### Validation Checklist (run before every DB insert)

```python
def validate_question(q):
    assert q.get("text") and len(q["text"]) > 10,       "Empty question text"
    assert len(q.get("options", [])) >= 4,               "Less than 4 options"
    assert all(opt.strip() for opt in q["options"]),     "Empty option detected"
    assert q.get("subject"),                              "Missing subject tag"
    assert q.get("topic"),                                "Missing topic tag"
    if q.get("type") == "match":
        assert "column1" in q and "column2" in q,        "Match columns missing"
```

### Auto-Repair Logic

If validation fails, do NOT skip. Instead:
1. Re-run OCR on just that page at 600 DPI (up from 300)
2. Re-run AI extraction on the raw text of just that question
3. If still failing: insert with `needs_review: true` — never silently discard

### Error Recovery Matrix

| Error | Auto-fix |
|---|---|
| OCR garbled text | Re-run at 600 DPI, use `--psm 6` mode |
| Less than 4 options | Re-extract that question block only |
| Match columns misaligned | Use AI to re-parse with explicit instruction |
| Question text too short | Merge with next line |
| Duplicate question | Skip silently (question_hash dedup handles it) |
| AI tagging timeout | Retry 3x with exponential backoff, then tag as "Unclassified" |
| DB insert failure | Queue in jobs table, retry async |

## Cheap tagging prompt

Prompt template for cheap model tagging:
```
Tag each question. Return ONLY JSON array. No explanation.
Schema: [{"id": 1, "subject": "...", "topic": "...", "difficulty": "easy|medium|hard"}]
Questions:
1. [question text]
2. [question text]
```

## Python standards for the pipeline

```python
# Always use type hints
async def extract_questions(pdf_path: str, exam_name: str, year: int) -> list[Question]:

# Always use Pydantic for validation
class Question(BaseModel):
    text: str
    options: list[str] = Field(min_items=4, max_items=5)
    subject: str
    topic: str
    difficulty: Literal["easy", "medium", "hard"]
    type: Literal["mcq", "match", "assertion_reason", "statement"] = "mcq"
    has_image: bool = False
    needs_review: bool = False

# Always handle DB operations with error recovery
async def safe_insert(question: Question) -> bool:
    try:
        await supabase.table("questions").upsert(
            question.dict(), on_conflict="question_hash"
        ).execute()
        return True
    except Exception as e:
        logger.error(f"Insert failed: {e} | question_hash: {question.question_hash}")
        return False
```

## Error Handling Philosophy

No human intervention. Ever. Every error must be handled in code.

```python
# WRONG
if extraction_failed:
    raise Exception("Extraction failed, please retry")

# RIGHT
if extraction_failed:
    result = retry_with_higher_dpi(page)
    if not result:
        result = ai_fallback_extraction(page)
    if not result:
        insert_with_flag(question, needs_review=True)
        log_for_admin_review(question)
```

## Before finishing extraction work

- [ ] All question types handled: MCQ, Match, Assertion-Reason, Statement-based
- [ ] Auto-repair added for extraction failures
- [ ] Solution works without human intervention after upload
