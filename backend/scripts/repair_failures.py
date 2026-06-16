import os
import sys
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

FAILED_QIDS = [
    "2d71c8bc-0e05-4729-9031-4674acf3b703",
    "32403d04-bf63-4745-8fd4-be23e46010cc",
    "376a1f58-710c-4870-8715-9bc24a576bd1",
    "7184780e-7698-4d5e-bd5c-2b06e62ad43d",
    "72cf449c-7620-41d9-9a6a-134d3f97202e",
    "c3b6a5c6-1cb9-4215-b4e8-5cb69958e192",
    "f32e140d-6499-4f8e-b60e-c25efbb9e92c"
]

def generate_single_explanation_plain(q: dict) -> str:
    prompt = f"""You are an expert tutor for Indian government exams.
For the question below, write a clear, 2-3 sentence explanation of why the correct answer is right.
Do NOT independently change the correct answer. The explanation must support that correct option.
Do NOT use JSON, markdown fences, or any formatting. Return ONLY the plain text of the explanation itself.

CRITICAL RULES:
- Start with: "The correct answer is [Correct Answer letter]: [option text]."
- Example: "The correct answer is A: It is a bacterium. This is because..."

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
        return (resp.text or "").strip()
    except Exception as e:
        print(f"Error generating explanation for QID {q['id']}: {e}")
        return ""

def main():
    print(f"🔄 Fetching details for the {len(FAILED_QIDS)} failed questions...")
    res = supabase.table("questions").select("*").in_("id", FAILED_QIDS).execute()
    questions = res.data or []
    
    print(f"Loaded {len(questions)} questions from DB.")
    
    success_count = 0
    for q in questions:
        print(f"\n🧠 Generating explanation for QID {q['id']} ({q['exam_name']} Q#{q['question_number']})...")
        explanation_text = generate_single_explanation_plain(q)
        if not explanation_text:
            print(f"❌ Generation failed.")
            continue
            
        # Clean up any potential markdown fences returning from model
        if explanation_text.startswith("```"):
            explanation_text = re.sub(r"```(?:json)?", "", explanation_text).strip().rstrip("`").strip()
            
        print(f"  Generated: {explanation_text}")
        
        # Save to database
        payload = {
            "question_id": q["id"],
            "explanation": explanation_text,
            "source": "gemini-2.5-flash-surgical"
        }
        supabase.table("explanations").upsert(payload, on_conflict="question_id").execute()
        
        # Update explanation_status to generated in questions table
        supabase.table("questions").update({"explanation_status": "generated"}).eq("id", q["id"]).execute()
        print(f"  ✅ Repaired successfully.")
        success_count += 1
        
    print(f"\n🎉 Done! Successfully repaired {success_count}/{len(questions)} failures.")

if __name__ == "__main__":
    import re
    main()
