"""
Evaluation Runner for ParikshaGPT AI Copilot
Measures:
1. Retrieval Success / Relevance
2. Contextual Follow-up Resolution
3. Question Mode DB-First Guarantee (0 Gemini calls)
4. Hallucination / Fact Match Rate
5. No Visible Citations Violation Rate
6. Latency & Gemini Call Count
"""
import os
import sys
import time
import json
import re
from pathlib import Path
from unittest.mock import patch

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from fastapi.testclient import TestClient
import main
from routers import ai_layer

DATASET_PATH = Path(__file__).parent / "evaluation_dataset.json"


def run_evaluation_suite(label="BASELINE"):
    with open(DATASET_PATH, "r") as f:
        test_cases = json.load(f)

    client = TestClient(main.app)
    results = []

    print(f"\n{'='*70}")
    print(f"RUNNING PARIKSHAGPT AI EVALUATION: [{label}] ({len(test_cases)} cases)")
    print(f"{'='*70}")

    total_gemini_calls = 0
    question_mode_gemini_calls = 0
    citation_leaks_count = 0
    context_success_count = 0
    context_total_count = 0
    db_retrieval_success_count = 0
    db_total_count = 0
    latencies = []

    original_generate = ai_layer._generate_content_safe

    for i, tc in enumerate(test_cases, 1):
        case_id = tc["id"]
        category = tc["category"]
        prompt = tc["prompt"]
        history = tc.get("history", [])
        mode = tc.get("mode", "explainer")
        expected_facts = tc.get("expected_facts", [])
        requires_db = tc.get("requires_db_questions", False)

        gemini_calls_for_case = 0

        def tracked_generate(*args, **kwargs):
            nonlocal gemini_calls_for_case, total_gemini_calls
            gemini_calls_for_case += 1
            total_gemini_calls += 1
            return original_generate(*args, **kwargs)

        t0 = time.time()
        with patch.object(ai_layer, "_generate_content_safe", side_effect=tracked_generate):
            response = client.post(
                "/ai/ask",
                json={
                    "query": prompt,
                    "prompt": prompt,
                    "mode": mode,
                    "conversation_history": history,
                },
            )
        elapsed = time.time() - t0
        latencies.append(elapsed)

        status_code = response.status_code
        resp_data = response.json() if status_code == 200 else {}
        resp_text = resp_data.get("response", "")

        # 1. Check citation leaks (must NOT contain [1], [2], gs://, or .pdf)
        has_citation_leak = bool(
            re.search(r'\[\s*\d+\s*\]', resp_text) or
            re.search(r'gs://', resp_text, re.IGNORECASE) or
            re.search(r'\b[\w\-.]+\.pdf\b', resp_text, re.IGNORECASE) or
            re.search(r'\bpage\s+\d+\b', resp_text, re.IGNORECASE)
        )
        if has_citation_leak:
            citation_leaks_count += 1

        # 2. Check Question Mode DB-first behavior
        if requires_db:
            db_total_count += 1
            has_db_questions = "Official Exam Questions" in resp_text or "Exam Question" in resp_text or "Question" in resp_text
            if has_db_questions and gemini_calls_for_case == 0:
                db_retrieval_success_count += 1
            if gemini_calls_for_case > 0:
                question_mode_gemini_calls += gemini_calls_for_case

        # 3. Check Context Resolution for follow-ups
        if category in ["followup", "ambiguous_reference"]:
            context_total_count += 1
            # Check if expected topic/facts are mentioned
            matched_facts = [fact for fact in expected_facts if fact.lower() in resp_text.lower()]
            context_ok = len(matched_facts) >= 1
            if context_ok:
                context_success_count += 1

        # 4. Check facts matched
        matched_facts = [fact for fact in expected_facts if fact.lower() in resp_text.lower()]
        fact_ratio = len(matched_facts) / max(len(expected_facts), 1)

        print(f"[{i:02d}/{len(test_cases)}] {case_id} ({category}): {elapsed:.2f}s | Gemini calls: {gemini_calls_for_case} | Facts: {len(matched_facts)}/{len(expected_facts)}")

        results.append({
            "id": case_id,
            "category": category,
            "prompt": prompt,
            "elapsed": round(elapsed, 3),
            "gemini_calls": gemini_calls_for_case,
            "matched_facts": matched_facts,
            "fact_ratio": round(fact_ratio, 2),
            "citation_leak": has_citation_leak,
            "response_snippet": resp_text[:180].replace("\n", " "),
        })

    avg_latency = sum(latencies) / max(len(latencies), 1)
    summary = {
        "label": label,
        "total_cases": len(test_cases),
        "avg_latency_s": round(avg_latency, 3),
        "total_gemini_calls": total_gemini_calls,
        "question_mode_gemini_calls": question_mode_gemini_calls,
        "question_mode_db_success": f"{db_retrieval_success_count}/{db_total_count}",
        "context_resolution_success": f"{context_success_count}/{context_total_count}",
        "citation_leaks_count": citation_leaks_count,
    }

    print(f"\n{'='*70}")
    print(f"EVALUATION SUMMARY [{label}]")
    print(f"{'='*70}")
    for k, v in summary.items():
        print(f"  {k:<32}: {v}")
    print(f"{'='*70}\n")

    output_path = Path(__file__).parent / f"results_{label.lower()}.json"
    with open(output_path, "w") as f:
        json.dump({"summary": summary, "results": results}, f, indent=2)
    print(f"Results saved to: {output_path}")

    return summary, results


if __name__ == "__main__":
    label = sys.argv[1] if len(sys.argv) > 1 else "BASELINE"
    run_evaluation_suite(label)
