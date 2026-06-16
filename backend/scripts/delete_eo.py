import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Add backend directory to sys.path
backend_dir = Path("/Users/niranjan/Downloads/upsc-ai-strategy-engine/backend")
sys.path.append(str(backend_dir))

load_dotenv(dotenv_path=backend_dir / ".env")

from config import supabase
from main import _invalidate_meta_cache

def delete_tspsc_eo():
    print("🚀 Deleting TSPSC EO GS from database...")
    
    # 1. Find the paper IDs for TSPSC EO GS or TSPSC — EO GS
    exam_names = ["TSPSC EO GS", "TSPSC — EO GS", "TSPSC - EO GS"]
    paper_ids = []
    
    for name in exam_names:
        res = supabase.table("papers").select("id, exam_name, exam_year").eq("exam_name", name).execute()
        for p in (res.data or []):
            paper_ids.append(p["id"])
            print(f"Found Paper: {p['exam_name']} ({p['exam_year']}) with ID: {p['id']}")
            
    # Also search by ilike to be absolutely sure
    res_ilike = supabase.table("papers").select("id, exam_name, exam_year").ilike("exam_name", "%TSPSC%EO%").execute()
    for p in (res_ilike.data or []):
        if p["id"] not in paper_ids:
            paper_ids.append(p["id"])
            print(f"Found Paper (via search): {p['exam_name']} ({p['exam_year']}) with ID: {p['id']}")
            
    if not paper_ids:
        print("❌ No TSPSC EO papers found in 'papers' table.")
    else:
        # Delete questions first (foreign key constraints or references)
        print(f"Deleting questions associated with paper IDs: {paper_ids}")
        q_res = supabase.table("questions").delete().in_("paper_id", paper_ids).execute()
        print(f"Deleted {len(q_res.data or [])} questions by paper_id.")
        
        # Delete questions by exam_name just in case they don't have paper_id
        for name in exam_names:
            q_res_name = supabase.table("questions").delete().eq("exam_name", name).execute()
            print(f"Deleted {len(q_res_name.data or [])} questions by name '{name}'.")
            
        # Delete from papers table
        p_res = supabase.table("papers").delete().in_("id", paper_ids).execute()
        print(f"Deleted {len(p_res.data or [])} paper records.")
        
    # Invalidate public metadata caches
    print("Invalidating metadata cache...")
    _invalidate_meta_cache()
    print("✨ Finished TSPSC EO GS deletion!")

if __name__ == "__main__":
    delete_tspsc_eo()
