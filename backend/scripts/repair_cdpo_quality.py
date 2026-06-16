import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Add backend directory to sys.path
backend_dir = Path("/Users/niranjan/Downloads/upsc-ai-strategy-engine/backend")
sys.path.append(str(backend_dir))

load_dotenv(dotenv_path=backend_dir / ".env")

from config import supabase
from row_quality import derive_quality_fields, infer_issue_codes
from papers import refresh_paper_publish_state
from pipeline import _question_supported_columns, _quality_update_payload

def repair_cdpo_quality():
    print("🚀 STARTING TSPSC CDPO QUALITY REPAIR...")
    
    # 1. Fetch all CDPO questions
    res = supabase.table("questions").select("*").ilike("exam_name", "%CDPO%").execute()
    questions = res.data or []
    print(f"📋 Found {len(questions)} questions in database.")
    
    supported_cols = _question_supported_columns(supabase)
    
    updated_count = 0
    for i, q in enumerate(questions):
        # Determine explanation presence and contradiction
        explanation_present = q.get("explanation_status") == "generated" or bool(q.get("explanation"))
        explanation_contradiction = q.get("explanation_status") == "contradiction"
        
        # Derive current quality fields
        merged = derive_quality_fields(
            q,
            explanation_present=explanation_present,
            explanation_contradiction=explanation_contradiction
        )
        
        # Build update payload
        payload = _quality_update_payload(q, merged, supported_cols)
        
        # We want to update all quality keys that are present in payload
        quality_keys = {
            "structural_status", "answer_status", "explanation_status",
            "tagging_status", "review_required", "confidence_score",
            "public_visibility", "primary_issue_code", "issue_codes"
        }
        update_fields = {k: payload[k] for k in quality_keys if k in payload}
        
        # Check if DB values differ
        needs_update = False
        for k, v in update_fields.items():
            db_val = q.get(k)
            # handle list comparison
            if isinstance(v, list) and isinstance(db_val, list):
                if sorted(v) != sorted(db_val):
                    needs_update = True
                    break
            elif db_val != v:
                needs_update = True
                break
                
        if needs_update:
            print(f"  [{i+1}/{len(questions)}] Updating Q{q.get('question_number')} (ID: {q['id'][:8]}):")
            for k, v in update_fields.items():
                if q.get(k) != v:
                    print(f"    {k}: {q.get(k)} -> {v}")
            supabase.table("questions").update(update_fields).eq("id", q["id"]).execute()
            updated_count += 1
            
    print(f"\n✅ Updated quality fields for {updated_count} questions.")
    
    # 2. Refresh publish state for CDPO papers
    print("🔄 Refreshing paper publish states...")
    paper_res = supabase.table("papers").select("id").ilike("exam_name", "%CDPO%").execute()
    for paper in (paper_res.data or []):
        pid = paper["id"]
        refresh_paper_publish_state(pid, sb=supabase)
        print(f"  Refreshed paper {pid}")
        
    print("\n🏁 REPAIR COMPLETED SUCCESSFULLY")

if __name__ == "__main__":
    repair_cdpo_quality()
