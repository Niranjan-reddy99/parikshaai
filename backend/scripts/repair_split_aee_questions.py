import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Add backend to path
backend_dir = Path(__file__).parent.parent
sys.path.append(str(backend_dir))

from config import supabase
from pipeline import generate_explanations_bulk

def repair_split_questions():
    exam_name = "TSPSC AEE CIVIL GS 2"
    
    print(f"🔧 Starting repair of split questions for {exam_name}...")
    
    # Define the correct data for the 5 split questions
    repairs = {
        58: {
            "question_text": "Which of the following kingdoms is/are correctly paired with the years in which they were annexed by the British?\nI. Satara: 1848\nII. Sambalpur: 1852\nIII. Udaipur: 1850",
            "option_a": "Only I",
            "option_b": "Only II",
            "option_c": "Only I and II",
            "option_d": "Only II and III",
            "correct_answer": "A",
            "needs_review": False
        },
        60: {
            "question_text": "Identify the option that arranges the following main centres of the Revolt of 1857 from north to south.\nI. Kanpur\nII. Bareilly\nIII. Meerut",
            "option_a": "I, II, III",
            "option_b": "II, I, III",
            "option_c": "II, III, I",
            "option_d": "III, II, I",
            "correct_answer": "D",
            "needs_review": False
        },
        89: {
            "question_text": "Arrange the following major irrigation projects in Telangana in descending order of their project cost:\nA. Singareni based power project\nB. Implementation of Mahatma Gandhi (Kalwakurthy) Lift Irrigation scheme in Mahaboob Nagar district\nC. Implementation of J Chokka Rao Lift Irrigation Scheme at Bommakur in Warangal district\nD. Implementation of Damerkunta lift irrigation scheme at Kataram in Karimnagar",
            "option_a": "A-B-C-D",
            "option_b": "B-C-A-D",
            "option_c": "D-C-A-B",
            "option_d": "C-A-D-B",
            "correct_answer": "A",
            "needs_review": False
        },
        96: {
            "question_text": "Which one of the following statement/statements is/are CORRECT about Telangana state formation?\nA. Telangana was formed out of Karnataka State reorganization Act.\nB. Major cities of the State include Hyderabad, Warangal, Nizamabad, Nalgonda, Khammam and Karimnagar.",
            "option_a": "Only A is correct",
            "option_b": "Only B is correct",
            "option_c": "Both A and B are correct",
            "option_d": "Neither A nor B are correct",
            "correct_answer": "B",
            "needs_review": False
        },
        130: {
            "question_text": "The bar chart given below shows the wheat production (in tonnes) in 5 states of the country. The second bar chart given below shows the land (in hectares) on which wheat is produced in these 5 states. Yield = (Wheat production / Area under wheat cultivation) Based on the yields of the states, which of the following is the correct order?",
            "option_a": "S5 > S2 > S4 > S3 > S1",
            "option_b": "S5 > S4 > S2 > S1 > S3",
            "option_c": "S5 > S4 > S2 > S3 > S1",
            "option_d": "S5 > S2 > S4 > S1 > S3",
            "correct_answer": "B",
            "needs_review": False
        }
    }
    
    for qn, fields in repairs.items():
        print(f"🔄 Updating Q{qn}...")
        # Get question ID
        res = supabase.table("questions").select("id").eq("exam_name", exam_name).eq("question_number", qn).execute()
        if not res.data:
            print(f"❌ Q{qn} not found in database!")
            continue
            
        q_id = res.data[0]["id"]
        
        # Update question details and reset explanation_status to missing
        up_res = supabase.table("questions").update({
            **fields,
            "explanation_status": "missing"
        }).eq("id", q_id).execute()
        
        if up_res.data:
            print(f"✅ Q{qn} updated successfully in questions table.")
            # Clear existing explanation if any
            del_res = supabase.table("explanations").delete().eq("question_id", q_id).execute()
            print(f"🧹 Cleared old explanation for Q{qn}.")
        else:
            print(f"❌ Failed to update Q{qn}!")
            
    # Regenerate explanations
    print("\n🚀 Running bulk explanation generation for the exam to fill missing explanations...")
    gen_res = generate_explanations_bulk(exam_name, 2023)
    print(f"🎉 Explanation generation completed! Details: {gen_res}")

if __name__ == "__main__":
    load_dotenv()
    repair_split_questions()
