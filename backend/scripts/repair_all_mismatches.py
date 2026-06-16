import os
import sys
import json
import re
import concurrent.futures
import time
from pathlib import Path
from dotenv import load_dotenv

backend_dir = Path(__file__).parent.parent
sys.path.append(str(backend_dir))

from config import supabase
from google import genai
from google.genai import types

load_dotenv()

_CLIENT = genai.Client(
    vertexai=True,
    project=os.getenv("GOOGLE_CLOUD_PROJECT"),
    location=os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1"),
)
MODEL = "publishers/google/models/gemini-2.5-flash"

def db_retry(func, *args, retries=3, delay=2, **kwargs):
    for attempt in range(retries):
        try:
            return func(*args, **kwargs)
        except Exception as e:
            if attempt == retries - 1:
                raise e
            print(f"⚠️ Database operation failed (attempt {attempt+1}/{retries}): {e}. Retrying in {delay}s...")
            time.sleep(delay)

def generate_single_explanation(q: dict) -> str:
    prompt = f"""You are an expert tutor for Indian government exams.
For the question below, write a clear, 2-3 sentence explanation of why the correct answer is right.
Do NOT independently change the correct answer. The explanation must support that correct option.

Format strictly as a JSON object:
{{
  "explanation": "The correct answer is [letter]: [text]. This is because..."
}}

Question:
{q['question_text']}
A) {q['option_a']}
B) {q['option_b']}
C) {q['option_c']}
D) {q['option_d']}
Correct Answer: {q['correct_answer']}
"""
    for attempt in range(3):
        try:
            resp = _CLIENT.models.generate_content(
                model=MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    max_output_tokens=1000,
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                )
            )
            raw = (resp.text or "").strip()
            if raw.startswith("```"):
                raw = re.sub(r"```(?:json)?", "", raw).strip().rstrip("`").strip()
            data = json.loads(raw)
            return data.get("explanation", "").strip()
        except Exception as e:
            if "429" in str(e) or "quota" in str(e).lower():
                wait_time = (attempt + 1) * 5
                print(f"⏳ Rate limited on Gemini for QID {q['id']}, waiting {wait_time}s...")
                time.sleep(wait_time)
            else:
                print(f"⚠️ Error generating explanation for QID {q['id']}: {e}")
                break
    return ""

def process_repair(qid):
    try:
        # Fetch full question details with retry
        q_res = db_retry(lambda: supabase.table("questions").select("*").eq("id", qid).execute())
        q_data = q_res.data
        if not q_data:
            print(f"❌ Question not found: {qid}")
            return False
            
        q = q_data[0]
        
        # Generate fresh explanation
        explanation_text = generate_single_explanation(q)
        if not explanation_text:
            print(f"❌ Generation failed for QID {qid}")
            return False
            
        # Save to explanations table with retry
        payload = {
            "question_id": q["id"],
            "explanation": explanation_text,
            "source": "gemini-2.5-flash-surgical"
        }
        db_retry(lambda: supabase.table("explanations").upsert(payload, on_conflict="question_id").execute())
        
        # Update explanation_status with retry
        db_retry(lambda: supabase.table("questions").update({"explanation_status": "generated"}).eq("id", q["id"]).execute())
        
        print(f"✅ Repaired QID {qid} ({q['exam_name']} Q#{q['question_number']})")
        return True
    except Exception as e:
        print(f"❌ Failed to repair QID {qid}: {e}")
        return False

def main():
    mismatches_path = Path("/Users/niranjan/.gemini/antigravity-ide/brain/b788ac7a-37a2-432e-b5ad-f7f11ae59c47/scratch/actual_mismatches.json")
    with open(mismatches_path) as f:
        mismatches = json.load(f)
        
    qids = [m["id"] for m in mismatches]
    print(f"Found {len(qids)} mismatches to repair.")
    
    # 1. Delete all old wrong explanations
    print("🗑️ Deleting old wrong explanations from database...")
    for i in range(0, len(qids), 100):
        chunk = qids[i:i+100]
        db_retry(lambda: supabase.table("explanations").delete().in_("question_id", chunk).execute())
        
    print("⚙️ Resetting explanation_status to 'missing'...")
    for i in range(0, len(qids), 100):
        chunk = qids[i:i+100]
        db_retry(lambda: supabase.table("questions").update({"explanation_status": "missing"}).in_("id", chunk).execute())
        
    print("\n🚀 Repairing explanations concurrently (3 workers)...")
    success_count = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
        futures = {executor.submit(process_repair, qid): qid for qid in qids}
        for fut in concurrent.futures.as_completed(futures):
            res = fut.result()
            if res:
                success_count += 1
                
    print(f"\n🎉 Done! Successfully repaired {success_count}/{len(qids)} questions.")

if __name__ == "__main__":
    main()
