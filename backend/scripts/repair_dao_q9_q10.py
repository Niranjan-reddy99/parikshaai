import os
import sys
import json
import re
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
        print(f"Error generating explanation for Q{q['question_number']}: {e}")
        return ""

def repair():
    exam_name = "TSPSC DAO GS"
    exam_year = 2023
    
    # 1. Fetch questions Q9 and Q10
    print("🔍 Fetching Q9 and Q10 questions...")
    res = supabase.table("questions").select("*").eq("exam_name", exam_name).eq("exam_year", exam_year).in_("question_number", [9, 10]).execute()
    questions = res.data or []
    if len(questions) != 2:
        print(f"❌ Expected 2 questions, but found {len(questions)}")
        return
        
    q9 = next(q for q in questions if q["question_number"] == 9)
    q10 = next(q for q in questions if q["question_number"] == 10)
    
    q_ids = [q9["id"], q10["id"]]
    
    # 2. Delete existing mismatched explanations
    print("🧹 Clearing wrong explanations from explanations table...")
    del_res = supabase.table("explanations").delete().in_("question_id", q_ids).execute()
    print(f"✅ Cleared {len(del_res.data or [])} rows.")
    
    # 3. Set status to missing first
    print("⚙️ Resetting explanation_status to 'missing' in questions table...")
    supabase.table("questions").update({"explanation_status": "missing"}).in_("id", q_ids).execute()
    
    # 4. Generate fresh ones
    for q in [q9, q10]:
        print(f"\n🧠 Generating explanation for Q#{q['question_number']}...")
        explanation_text = generate_single_explanation(q)
        
        if not explanation_text:
            print(f"❌ Failed to generate explanation for Q#{q['question_number']}")
            continue
            
        print(f"  Generated Explanation: {explanation_text}")
        
        # Save to explanations table
        payload = {
            "question_id": q["id"],
            "explanation": explanation_text,
            "source": "gemini-2.5-flash-surgical"
        }
        
        supabase.table("explanations").upsert(payload, on_conflict="question_id").execute()
        print(f"  ✅ Upserted explanation row in explanations table.")
        
        # Update explanation_status in questions table
        supabase.table("questions").update({"explanation_status": "generated"}).eq("id", q["id"]).execute()
        print(f"  ✅ Updated explanation_status to 'generated' in questions table.")
        
    print("\n🎉 Repair completed successfully!")

if __name__ == "__main__":
    repair()
