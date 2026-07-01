"""Audit or retag AP/Telangana exam papers with the current state taxonomy.

Audit only (default):
    python scripts/retag_state_taxonomy.py

Apply AI retagging to every discovered AP/Telangana paper:
    python scripts/retag_state_taxonomy.py --apply
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import supabase
from pipeline import retag_exam


STATE_EXAM_PATTERN = re.compile(
    r"\b(APPSC|TSPSC|APSLPRB|TSLPRB|ANDHRA PRADESH|TELANGANA)\b",
    re.IGNORECASE,
)
STATE_TOPIC_PATTERN = re.compile(r"^(Andhra Pradesh|Telangana) ", re.IGNORECASE)
EXPLICIT_STATE_PATTERN = re.compile(r"\b(Andhra Pradesh|Telangana)\b", re.IGNORECASE)


def audit_state_papers(*, show_misses: int = 0) -> dict[tuple[str, int], dict[str, int]]:
    rows: list[dict] = []
    offset = 0
    while True:
        result = (
            supabase.table("questions")
            .select("exam_name, exam_year, subject, topic, question_text")
            .eq("is_active", True)
            .range(offset, offset + 999)
            .execute()
        )
        batch = result.data or []
        rows.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000
    coverage: dict[tuple[str, int], dict[str, int]] = {}
    shown_misses = 0
    for row in rows:
        if not row.get("exam_name") or not row.get("exam_year"):
            continue
        exam_name = str(row["exam_name"])
        if not STATE_EXAM_PATTERN.search(exam_name):
            continue
        key = (exam_name, int(row["exam_year"]))
        bucket = coverage.setdefault(key, {
            "questions": 0,
            "state_tagged": 0,
            "unclassified": 0,
            "explicit_state_mentions": 0,
            "explicit_state_misses": 0,
        })
        bucket["questions"] += 1
        state_tagged = bool(STATE_TOPIC_PATTERN.search(str(row.get("topic") or "")))
        if state_tagged:
            bucket["state_tagged"] += 1
        if str(row.get("subject") or "").strip().lower() == "unclassified":
            bucket["unclassified"] += 1
        if EXPLICIT_STATE_PATTERN.search(str(row.get("question_text") or "")):
            bucket["explicit_state_mentions"] += 1
            if not state_tagged:
                bucket["explicit_state_misses"] += 1
                if shown_misses < show_misses:
                    print({
                        "miss_exam": exam_name,
                        "subject": row.get("subject"),
                        "topic": row.get("topic"),
                        "question": str(row.get("question_text") or "")[:240],
                    })
                    shown_misses += 1
    return dict(sorted(coverage.items()))


def paper_coverage(exam_name: str, exam_year: int) -> dict[str, int]:
    result = (
        supabase.table("questions")
        .select("topic")
        .eq("exam_name", exam_name)
        .eq("exam_year", exam_year)
        .eq("is_active", True)
        .execute()
    )
    rows = result.data or []
    state_tagged = sum(
        1 for row in rows if STATE_TOPIC_PATTERN.search(str(row.get("topic") or ""))
    )
    return {"questions": len(rows), "state_tagged": state_tagged}


def run(
    *,
    apply: bool = False,
    resume_from: str | None = None,
    only_exam: str | None = None,
    show_misses: int = 0,
) -> dict:
    coverage = audit_state_papers(show_misses=show_misses)
    details = []
    started = resume_from is None
    for (exam_name, exam_year), before in coverage.items():
        if only_exam and exam_name != only_exam:
            continue
        if not started:
            started = exam_name == resume_from
            if not started:
                continue
        item = {"exam_name": exam_name, "exam_year": exam_year, "before": before}
        if apply:
            item["retag"] = retag_exam(exam_name, exam_year)
            item["after"] = paper_coverage(exam_name, exam_year)
        details.append(item)
        print(item)
    if resume_from and not started:
        raise ValueError(f"Resume paper not found: {resume_from}")
    totals = {
        key: sum(item["before"][key] for item in details)
        for key in (
            "questions", "state_tagged", "unclassified",
            "explicit_state_mentions", "explicit_state_misses",
        )
    }
    return {"apply": apply, "papers": len(coverage), "totals": totals, "details": details}


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Audit or retag AP/Telangana papers using state-specific topics."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Call Gemini and update question tags. Without this flag the command is read-only.",
    )
    parser.add_argument(
        "--resume-from",
        help="Start at this exact exam name, including that paper (for a resumed migration).",
    )
    parser.add_argument(
        "--only-exam",
        help="Process only this exact exam name.",
    )
    parser.add_argument("--show-misses", type=int, default=0)
    args = parser.parse_args()
    summary = run(
        apply=args.apply,
        resume_from=args.resume_from,
        only_exam=args.only_exam,
        show_misses=args.show_misses,
    )
    print({
        "apply": summary["apply"],
        "papers": summary["papers"],
        "totals": summary["totals"],
    })


if __name__ == "__main__":
    main()
