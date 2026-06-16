import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Add backend to path
backend_dir = Path(__file__).parent.parent
sys.path.append(str(backend_dir))

from config import supabase
from pipeline import generate_explanations_bulk

def repair_aee_civil_explanations():
    exam_name = "TSPSC AEE CIVIL GS 2"
    exam_year = 2023
    
    print(f"🔍 Searching for questions belonging to {exam_name} ({exam_year})...")
    res = supabase.table("questions").select("id").eq("exam_name", exam_name).eq("exam_year", exam_year).execute()
    q_ids = [q["id"] for q in (res.data or [])]
    
    if not q_ids:
        print("❌ No questions found. Check the exam name.")
        return
    
    print(f"🧹 Clearing {len(q_ids)} existing wrong/mismatched explanations from explanations table...")
    
    # Delete from explanations in batches of 100 to avoid Supabase limits
    batch_size = 100
    deleted_count = 0
    for i in range(0, len(q_ids), batch_size):
        batch = q_ids[i:i+batch_size]
        del_res = supabase.table("explanations").delete().in_("question_id", batch).execute()
        deleted_count += len(del_res.data or [])

    print(f"✅ Success! {deleted_count} explanations cleared from explanations table.")
    
    print(f"⚙️ Updating explanation_status to 'missing' in questions table...")
    updated_count = 0
    for i in range(0, len(q_ids), batch_size):
        batch = q_ids[i:i+batch_size]
        up_res = supabase.table("questions").update({"explanation_status": "missing"}).in_("id", batch).execute()
        updated_count += len(up_res.data or [])
        
    print(f"✅ Success! {updated_count} questions updated in questions table.")

    print(f"🚀 Triggering fresh, correct bulk explanation generation...")
    res = generate_explanations_bulk(exam_name, exam_year)
    print(f"🎉 Explanation generation completed! Details: {res}")

if __name__ == "__main__":
    load_dotenv()
    repair_aee_civil_explanations()
