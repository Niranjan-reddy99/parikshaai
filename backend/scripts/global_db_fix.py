from __future__ import annotations

import os
import sys
import json
from collections import defaultdict

# Add backend to path
sys.path.insert(0, ".")

from config import supabase
from row_quality import merge_quality_fields
from papers import refresh_paper_publish_state, build_paper_key
from pipeline import _question_supported_columns, _quality_update_payload

def main() -> int:
    print("--- STARTING GLOBAL DB FIX AND SYNC ---")

    # Step 1: Query all questions and count per paper_id to see which paper IDs actually contain questions
    print("Fetching question counts per paper...")
    offset = 0
    paper_counts = defaultdict(int)
    while True:
        res = (
            supabase.table("questions")
            .select("paper_id")
            .range(offset, offset + 999)
            .execute()
        )
        batch = res.data or []
        for q in batch:
            pid = q.get("paper_id")
            if pid:
                paper_counts[pid] += 1
        if len(batch) < 1000:
            break
        offset += 1000
    print(f"Loaded questions for {len(paper_counts)} papers.")

    # Step 2: Fetch all papers
    print("Fetching all papers...")
    offset = 0
    papers = []
    while True:
        res = (
            supabase.table("papers")
            .select("id, exam_name, exam_year, upload_version, lifecycle_status, publish_status")
            .range(offset, offset + 999)
            .execute()
        )
        batch = res.data or []
        papers.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000
    print(f"Loaded {len(papers)} papers total.")

    # Group papers by paper_key
    grouped_papers = defaultdict(list)
    for p in papers:
        pkey = build_paper_key(p["exam_name"], p["exam_year"])
        grouped_papers[pkey].append(p)

    # Step 3: Clean up stuck/duplicate versions per paper_key
    stuck_cleaned = 0
    active_paper_ids = set()
    for pkey, p_list in grouped_papers.items():
        # Sort by version descending
        p_list.sort(key=lambda x: int(x.get("upload_version") or 1), reverse=True)
        
        # Primary version selection:
        # Find the highest upload_version that actually contains questions.
        # If none contain questions, pick the highest upload_version overall.
        primary_paper = None
        for p in p_list:
            if paper_counts[p["id"]] > 0:
                primary_paper = p
                break
        if not primary_paper:
            primary_paper = p_list[0]
            
        print(f"Exam '{pkey}': Primary Version is {primary_paper['upload_version']} (ID: {primary_paper['id']}, Questions in DB: {paper_counts[primary_paper['id']]})")
        active_paper_ids.add(primary_paper["id"])

        # Mark all other versions as 'replaced' if they are not already 'replaced' or 'archived'
        for p in p_list:
            if p["id"] == primary_paper["id"]:
                # If the primary paper has lifecycle_status 'processing' but has questions, make it 'ingested'
                if p["lifecycle_status"] == "processing" and paper_counts[p["id"]] > 0:
                    print(f"  -> Upgrading primary paper {p['id']} status to 'ingested'")
                    supabase.table("papers").update({"lifecycle_status": "ingested"}).eq("id", p["id"]).execute()
                continue
            
            if p["lifecycle_status"] not in {"replaced", "archived"}:
                print(f"  -> Marking duplicate/stuck version {p['upload_version']} (ID: {p['id']}) as 'replaced'")
                supabase.table("papers").update({
                    "lifecycle_status": "replaced",
                    "replacement_paper_id": primary_paper["id"]
                }).eq("id", p["id"]).execute()
                stuck_cleaned += 1

    print(f"Cleaned up {stuck_cleaned} stuck or duplicate paper versions.")

    # Step 4: Fetch and re-evaluate all questions for active papers
    supported_cols = _question_supported_columns(supabase)
    print("Re-evaluating questions for active papers...")
    
    questions_updated = 0
    questions_checked = 0
    
    # We will fetch questions in batches
    offset = 0
    while True:
        res = (
            supabase.table("questions")
            .select("*")
            .in_("paper_id", list(active_paper_ids))
            .range(offset, offset + 499)
            .execute()
        )
        batch = res.data or []
        if not batch:
            break
        
        for q in batch:
            questions_checked += 1
            # Derive current quality fields using the new regex patterns
            merged = merge_quality_fields(
                q,
                updates={},
                explanation_present=q.get("explanation_status") == "generated",
                explanation_contradiction=q.get("explanation_status") == "contradiction"
            )
            
            # Check if any quality fields have changed
            changed = False
            for k in ["structural_status", "public_visibility", "primary_issue_code", "issue_codes", "answer_status"]:
                if q.get(k) != merged.get(k):
                    changed = True
                    break
            
            if changed:
                payload = _quality_update_payload(q, merged, supported_cols)
                # Only keep fields that we actually want to update to minimize payload size
                update_fields = {k: payload[k] for k in ["structural_status", "public_visibility", "primary_issue_code", "issue_codes", "answer_status"] if k in payload}
                
                print(f"  Updating Q{q.get('question_number')} (ID: {q['id']}):")
                print(f"    Visibility: {q.get('public_visibility')} -> {merged.get('public_visibility')}")
                print(f"    Structural Status: {q.get('structural_status')} -> {merged.get('structural_status')}")
                print(f"    Issue Codes: {q.get('issue_codes')} -> {merged.get('issue_codes')}")
                
                supabase.table("questions").update(update_fields).eq("id", q["id"]).execute()
                questions_updated += 1
                
        if len(batch) < 500:
            break
        offset += 500

    print(f"Checked {questions_checked} questions. Updated {questions_updated} questions with corrected quality fields.")

    # Step 5: Refresh publish state for ALL papers
    print("Re-syncing papers and publish statuses...")
    for p in papers:
        refresh_paper_publish_state(p["id"], sb=supabase)

    print("--- GLOBAL DB FIX AND SYNC COMPLETED SUCCESSFULLY ---")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
