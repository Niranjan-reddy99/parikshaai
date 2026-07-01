from __future__ import annotations

import glob
import json
import re
from collections import defaultdict
from pathlib import Path

from ai_models import get_genai_client
from extractor.universal_extractor import _propagate_di_images, _upload_page_images
from pipeline import CostTracker, get_supabase, store_questions, tag_questions


EXAM_NAME = "TSPSC GROUP 1 PRELIMS"
EXAM_YEAR = 2024
PAPER_ID = "6bc3bc2e-6018-48b8-8dd3-ffba45e3d238"
JOB_ID = "37779611-f1d7-437c-98d2-429832d162a4"
PDF_PATH = Path("uploads/pdfs/2f2f36d098717e72a5d9a7fb57e42c169c49ca1cd1a4ba315925161d37386f65_1782719451020.pdf")
CACHE_GLOB = "cache/univ_v43_2f2f36d098717e72_p*.json"
EXPECTED_NUMBERS = set(range(1, 151))


def _quality(candidate: tuple[int, dict]) -> tuple[int, int, int]:
    page_idx, question = candidate
    option_count = sum(
        bool((question.get(key) or "").strip())
        for key in ("option_a", "option_b", "option_c", "option_d")
    )
    return option_count, len((question.get("question_text") or "").strip()), -page_idx


def _english_cache_questions() -> dict[int, dict]:
    candidates: dict[int, list[tuple[int, dict]]] = defaultdict(list)
    for filename in sorted(glob.glob(CACHE_GLOB)):
        match = re.search(r"_p(\d+)\.json$", filename)
        if not match:
            continue
        page_idx = int(match.group(1))
        # This TSPSC PDF alternates regional-language and English pages.
        # Page index 0 is the cover; English pages are the even indexes from 2.
        if page_idx < 2 or page_idx % 2:
            continue
        payload = json.loads(Path(filename).read_text(encoding="utf-8"))
        for raw in payload if isinstance(payload, list) else []:
            if not isinstance(raw, dict):
                continue
            number = raw.get("question_number")
            if not isinstance(number, int) or number not in EXPECTED_NUMBERS:
                continue
            question = dict(raw)
            question["_page_idx"] = page_idx
            candidates[number].append((page_idx, question))

    selected = {
        number: max(options, key=_quality)[1]
        for number, options in candidates.items()
    }
    missing_from_cache = sorted(EXPECTED_NUMBERS - set(selected))
    if missing_from_cache:
        raise RuntimeError(f"English extraction cache is incomplete: {missing_from_cache}")
    return selected


def main() -> None:
    client = get_genai_client()
    api_client = client._api_client
    if not api_client.vertexai or api_client.api_key:
        raise RuntimeError("Refusing repair: effective AI client is not Vertex-only")
    print(
        "AI route:",
        {
            "vertexai": api_client.vertexai,
            "project": api_client.project,
            "location": api_client.location,
            "api_key_in_effect": bool(api_client.api_key),
            "endpoint": api_client._http_options.base_url,
        },
    )

    sb = get_supabase()
    stored = (
        sb.table("questions")
        .select("question_number")
        .eq("paper_id", PAPER_ID)
        .execute()
        .data
        or []
    )
    present = {
        int(row["question_number"])
        for row in stored
        if isinstance(row.get("question_number"), int)
    }
    missing = sorted(EXPECTED_NUMBERS - present)
    print(f"Stored before repair: {len(present)}; missing: {missing}")
    if not missing:
        print("Nothing to repair.")
        return

    cached = _english_cache_questions()
    questions = [cached[number] for number in missing]
    malformed = [
        question["question_number"]
        for question in questions
        if len((question.get("question_text") or "").strip()) < 15
        or sum(
            bool((question.get(key) or "").strip())
            for key in ("option_a", "option_b", "option_c", "option_d")
        ) < 4
    ]
    if malformed:
        raise RuntimeError(f"Refusing to store malformed cached questions: {malformed}")

    visual_count = sum(bool(question.get("has_image")) for question in questions)
    if visual_count:
        questions = _upload_page_images(
            questions,
            str(PDF_PATH),
            EXAM_NAME,
            EXAM_YEAR,
            sb,
        )
        questions = _propagate_di_images(questions)

    tracker = CostTracker()
    tagged = tag_questions(questions, EXAM_NAME, JOB_ID, tracker)
    result = store_questions(
        tagged,
        str(PDF_PATH),
        EXAM_NAME,
        EXAM_YEAR,
        job_id=JOB_ID,
        force_replace=True,
    )
    tracker.print_summary()
    print("Store result:", result)

    final_rows = (
        sb.table("questions")
        .select("question_number, is_active")
        .eq("paper_id", PAPER_ID)
        .execute()
        .data
        or []
    )
    final_numbers = {
        int(row["question_number"])
        for row in final_rows
        if isinstance(row.get("question_number"), int)
    }
    final_missing = sorted(EXPECTED_NUMBERS - final_numbers)
    inactive = sorted(
        int(row["question_number"])
        for row in final_rows
        if isinstance(row.get("question_number"), int) and not row.get("is_active")
    )
    print(
        "Final audit:",
        {
            "rows": len(final_rows),
            "numbered": len(final_numbers),
            "missing": final_missing,
            "inactive": inactive,
        },
    )
    if final_missing:
        raise RuntimeError(f"Repair remained incomplete: {final_missing}")


if __name__ == "__main__":
    main()
