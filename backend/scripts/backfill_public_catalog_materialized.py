from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from config import supabase
from papers import latest_live_exam_keys, latest_live_paper_ids
from public_metadata_helpers import build_catalog_from_meta, build_feed_from_meta
from public_metadata_helpers import public_row_identity
from public_metadata_queries import collect_public_question_meta_rows


COMMISSION_LABELS: dict[str, str] = {
    "UPSC": "Civil Services",
    "APPSC": "Andhra Pradesh",
    "TSPSC": "Telangana",
    "TSLPRB": "TS Police",
    "APSLPRB": "AP Police",
    "APHC": "AP High Court",
    "TSHC": "TS High Court",
    "SSC": "Staff Selection",
    "IBPS": "Banking",
    "RRB": "Railways",
    "AP": "AP Govt",
    "TS": "TS Govt",
}

COMMISSION_LOGOS: dict[str, str] = {
    "UPSC": "/logos/upsc.png",
    "APPSC": "/logos/appsc.png",
    "TSPSC": "/logos/tspsc.jpg",
    "TSLPRB": "/logos/tslprb.png",
    "APSLPRB": "/logos/apslprb.png",
}

COMMISSION_ORDER = [
    "UPSC",
    "APPSC",
    "TSPSC",
    "TSLPRB",
    "APSLPRB",
    "APHC",
    "TSHC",
    "SSC",
    "IBPS",
    "RRB",
    "AP",
    "TS",
]


def _public_include_all_questions() -> bool:
    raw = os.getenv("PUBLIC_INCLUDE_ALL_QUESTIONS", "0").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def _question_supported_columns() -> set[str]:
    fallback = {
        "id",
        "question_text",
        "subject",
        "topic",
        "subtopic",
        "difficulty",
        "canonical_subject",
        "canonical_topic_family",
        "canonical_subtopic_family",
        "exam_name",
        "exam_year",
        "paper_id",
        "question_hash",
        "question_number",
        "is_active",
        "shift_label",
        "updated_at",
        "created_at",
        "public_visibility",
        "practice_ready",
    }
    try:
        data = supabase.table("questions").select("*").limit(1).execute().data or []
        return set(data[0].keys()) if data else fallback
    except Exception:
        return fallback


def _question_select_clause(base_cols: list[str], supported_cols: set[str]) -> str:
    cols = [col for col in base_cols if col in supported_cols or col == "id"]
    for optional in ("canonical_subject", "canonical_topic_family", "canonical_subtopic_family"):
        if optional in supported_cols and optional not in cols:
            cols.append(optional)
    return ", ".join(cols)


def _practice_ready_mode(supported_cols: set[str]) -> bool:
    if _public_include_all_questions() or "practice_ready" not in supported_cols:
        return False
    raw = os.getenv("PUBLIC_USE_PRACTICE_READY", "auto").strip().lower()
    if raw in {"0", "false", "no", "off"}:
        return False
    try:
        res = (
            supabase.table("questions")
            .select("id")
            .eq("practice_ready", True)
            .limit(1)
            .execute()
        )
        has_practice_ready = bool(res.data)
    except Exception:
        has_practice_ready = False
    if raw in {"1", "true", "yes", "on"}:
        return has_practice_ready
    return has_practice_ready


def _apply_public_question_filter(query, supported_cols: set[str]):
    if _public_include_all_questions():
        if "is_active" in supported_cols:
            return query.eq("is_active", True)
        return query
    if _practice_ready_mode(supported_cols):
        return query.eq("practice_ready", True)
    if "is_active" in supported_cols:
        query = query.eq("is_active", True)
    return query


def _row_matches_selected_papers(row: dict, selected_paper_ids: set[str] | None) -> bool:
    if selected_paper_ids is None:
        return True
    paper_id = row.get("paper_id")
    if not paper_id:
        return True
    return str(paper_id) in selected_paper_ids


def _collect_rows() -> list[dict]:
    supported_cols = _question_supported_columns()
    practice_mode = _practice_ready_mode(supported_cols)
    publishable_ids = None
    publishable_exam_keys = None
    if not (_public_include_all_questions() or practice_mode):
        publishable_ids = latest_live_paper_ids(sb=supabase)
        publishable_exam_keys = latest_live_exam_keys(sb=supabase)

    select_clause = _question_select_clause([
        "id",
        "exam_name",
        "exam_year",
        "subject",
        "topic",
        "subtopic",
        "difficulty",
        "paper_id",
        "shift_label",
        "question_number",
        "question_hash",
        "is_active",
        "practice_ready",
        "public_visibility",
        "created_at",
        "updated_at",
    ], supported_cols)

    return collect_public_question_meta_rows(
        supabase=supabase,
        supported_cols=supported_cols,
        select_clause=select_clause,
        publishable_ids=publishable_ids,
        publishable_exam_keys=publishable_exam_keys,
        apply_public_question_filter=_apply_public_question_filter,
        row_matches_selected_papers=_row_matches_selected_papers,
        public_row_identity=public_row_identity,
    )


def _build_payloads(rows: list[dict]) -> tuple[list[dict], list[dict], dict[str, Any]]:
    catalog = build_catalog_from_meta(rows)
    feed = build_feed_from_meta(rows)
    commission_map = catalog.get("commission_map") or {}
    now_iso = datetime.now(timezone.utc).isoformat()

    summary_payloads: list[dict] = []
    detail_payloads: list[dict] = []
    for commission, exams in commission_map.items():
        commission_upper = str(commission or "").strip().upper()
        if not commission_upper:
            continue

        years: set[int] = set()
        questions = 0
        for info in exams.values():
            questions += int(info.get("count") or 0)
            for year in info.get("years") or []:
                try:
                    year_num = int(year)
                except (TypeError, ValueError):
                    continue
                if year_num > 0:
                    years.add(year_num)

        sort_order = (
            COMMISSION_ORDER.index(commission_upper)
            if commission_upper in COMMISSION_ORDER
            else len(COMMISSION_ORDER)
        )
        base = {
            "commission": commission_upper,
            "full_name": COMMISSION_LABELS.get(commission_upper, commission_upper),
            "questions": questions,
            "years": len(years),
            "papers": len(exams),
            "logo": COMMISSION_LOGOS.get(commission_upper),
            "sort_order": sort_order,
            "updated_at": now_iso,
        }
        summary_payloads.append(base)
        detail_payloads.append({**base, "exam_map": exams})

    summary_payloads.sort(key=lambda item: (int(item["sort_order"]), item["commission"]))
    detail_payloads.sort(key=lambda item: (int(item["sort_order"]), item["commission"]))
    return summary_payloads, detail_payloads, feed


def backfill(*, dry_run: bool = False) -> dict[str, Any]:
    started = time.perf_counter()
    rows = _collect_rows()
    summary_payloads, detail_payloads, feed = _build_payloads(rows)

    if not dry_run:
        if summary_payloads:
            supabase.table("catalog_summary").upsert(summary_payloads).execute()
            supabase.table("catalog_commission_details").upsert(detail_payloads).execute()
        supabase.table("feed_summary").upsert({
            "id": "public",
            "total_questions": int(feed.get("total_questions") or len(rows)),
            "payload": feed,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).execute()

    return {
        "dry_run": dry_run,
        "question_meta_rows": len(rows),
        "catalog_summary_rows": len(summary_payloads),
        "catalog_commission_detail_rows": len(detail_payloads),
        "feed_subjects": len(feed.get("subjects") or []),
        "feed_exams": len(feed.get("exams") or []),
        "commissions": [item["commission"] for item in summary_payloads],
        "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Populate materialized public catalog/feed tables from existing questions."
    )
    parser.add_argument("--dry-run", action="store_true", help="Build payloads without writing to Supabase.")
    args = parser.parse_args()
    print(json.dumps(backfill(dry_run=args.dry_run), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
