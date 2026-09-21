import os
import sys
import re
import json
import uuid
import hashlib
import fitz
from supabase import create_client

def extract_and_ingest():
    pdf_path = "/Users/niranjan/Downloads/UPSC-EPFO-APFC-2023-PYQ-Book.pdf"
    if not os.path.exists(pdf_path):
        print(f"Error: PDF not found at {pdf_path}")
        return

    doc = fitz.open(pdf_path)

    # 1. Official Answer Key from Page 19 (0-indexed 18)
    page19_text = doc[18].get_text()
    tokens = page19_text.split()
    answers = {}
    for i in range(len(tokens) - 1):
        t = tokens[i]
        nxt = tokens[i+1]
        if t.isdigit() and 1 <= int(t) <= 120 and nxt in ["A", "B", "C", "D"]:
            answers[int(t)] = nxt

    print(f"Loaded {len(answers)} answers from official answer key.")
    if len(answers) != 120:
        print("Warning: Missing some answers!")

    # 2. Extract pages 4 to 18 (0-indexed 3 to 17)
    raw_pages = []
    for p in range(3, 18):
        p_text = doc[p].get_text()
        p_text = re.sub(r"hello@edutap\.co\.in", "", p_text)
        p_text = re.sub(r"\+91\s*8146207241", "", p_text)
        p_text = re.sub(r"UPSC EPFO\s*2023\s*\|\s*APFC\s*Questions", "", p_text)
        raw_pages.append(p_text)

    full_text = "\n".join(raw_pages)

    # 3. Locate all Q1. to Q120.
    q_matches = list(re.finditer(r"\nQ(\d+)\.\s*", "\n" + full_text))
    print(f"Found {len(q_matches)} question headers.")

    prepared_questions = []

    # Reading comprehension passage for Q16-Q20
    millet_passage = (
        "The millet project of the MS Swaminathan Research Foundation had three objectives-to "
        "preserve crop diversity in local millet varieties, to increase production and the consumption "
        "of millets, and to enhance farm incomes. The Kolli Hills block of Namakkal district, the project "
        "area, is a distinct geographic and agroecological region of the Eastern Ghats, populated by "
        "income-poor Scheduled Tribe households.\n\n"
        "There had been a rapid decline in minor millet cultivation, and a shift in land use towards "
        "more profitable crops such as cassava (tapioca), pineapple, coffee, and pepper. As the Indian "
        "Council of Agricultural Research (ICAR) has pointed out, the area under nutri-cereals has "
        "declined steeply in India since the mid-1980s-from 41 million hectares in the 1980s to 24 "
        "million hectares in 2017-18.\n\n"
        "The reasons for a shift in land use include low yields. Further, processing of millets is a time-"
        "consuming and laborious task, undertaken by women. Additionally, very little was marketed "
        "and a tiny share of grain was processed into value-added products.\n\n"
        "The project intervened in three areas. First, yield enhancement was attempted, using a "
        "combination of participatory varietal trials for improved seeds, new agronomic practices, and "
        "new technology Community seed banks were designed and constructed to conserve, restore, "
        "revive, strengthen and improve local seed systems.\n\n"
        "Second, customized post-harvest machinery (pulverizers and dehullers) were introduced. "
        "The introduction of small-scale localized mechanical milling, operated by self-help "
        "groups, was a game-changer.\n\n"
        "The third major initiative was training. The Kolli Hills Agrobiodiversity Conservers’ Federation "
        "(KHABCOFED) was formed to oversee all activities relating to training and value-addition. "
        "Ready-to-cook products were branded under the Kolli Hills Natural Foods label and market "
        "links established. Net returns from value-added products were five to ten times higher than "
        "those from grains.\n\n"
        "Yields have risen as a result of improved seeds, agronomic practices and intercropping. "
        "There have been significant improvements in incomes from millet farming. The shift from "
        "hand-pounding to milling has reduced the drudgery for women and encouraged millet "
        "consumption. The number of private mills with customized dehullers and pulverizers has risen "
        "(and the technology has been marketed to Krishi Vigyan Kendras across Tamil Nadu)."
    )

    for i, m in enumerate(q_matches):
        q_num = int(m.group(1))
        start_pos = m.end() - 1
        end_pos = q_matches[i+1].start() - 1 if i + 1 < len(q_matches) else len(full_text)
        block = full_text[start_pos:end_pos].strip()

        # Clean trailing directions / parts
        block = re.sub(r"\nDirections\s*\(Q\d+[-–]Q\d+\):[\s\S]*$", "", block)
        block = re.sub(r"\nPart [AB][\s\S]*$", "", block)

        # Parse options
        opt_matches = list(re.finditer(r"\n([A-D])\.\s+", "\n" + block))
        last_4 = opt_matches[-4:]
        stem = ("\n" + block)[:last_4[0].start()].strip()
        opt_a = ("\n" + block)[last_4[0].end():last_4[1].start()].strip()
        opt_b = ("\n" + block)[last_4[1].end():last_4[2].start()].strip()
        opt_c = ("\n" + block)[last_4[2].end():last_4[3].start()].strip()
        opt_d = ("\n" + block)[last_4[3].end():].strip()

        # Clean whitespace
        opt_a = " ".join(opt_a.split())
        opt_b = " ".join(opt_b.split())
        opt_c = " ".join(opt_c.split())
        opt_d = " ".join(opt_d.split())

        # Normalize clean stem paragraphs
        stem_clean = "\n".join(" ".join(line.split()) for line in stem.splitlines() if line.strip())

        # Special question formatting
        q_type = "MCQ"

        # Q1-Q5: Underlined meaning directions
        if 1 <= q_num <= 5:
            prefix = "Choose the response which is closest to the meaning of the underlined/target word:\n\n"
            if not stem_clean.startswith("Choose"):
                stem_clean = prefix + stem_clean
            subject = "General English"
            topic = "Vocabulary"

        # Q6-Q10: Phrase meaning
        elif 6 <= q_num <= 10:
            prefix = "Choose the option that best describes the phrase/meaning:\n\n"
            if not stem_clean.startswith("Choose"):
                stem_clean = prefix + stem_clean
            subject = "General English"
            topic = "Idioms & Phrases"

        # Q11-Q15: Sentence jumble (P, Q, R, S)
        elif 11 <= q_num <= 15:
            subject = "General English"
            topic = "Sentence Rearrangement"

        # Q16-Q20: Reading Comprehension
        elif 16 <= q_num <= 20:
            stem_clean = f"**Passage:**\n{millet_passage}\n\n**Question:**\n{stem_clean}"
            subject = "General English"
            topic = "Reading Comprehension"

        # Q27: Match List-1 with List-II
        elif q_num == 27:
            q_type = "Match"
            stem_clean = (
                "Match List-1 with List-II and select the correct answer using the code given below the Lists:\n"
                "__MATCH__:" + json.dumps({
                    "col1": [
                        "A. Centre of Indian Trade Unions",
                        "B. Indian National Trade Union Congress",
                        "C. Bharatiya Mazdoor Sangh",
                        "D. All India Trade Union Congress"
                    ],
                    "col2": [
                        "1. Indian National Congress",
                        "2. Bharatiya Janata Party",
                        "3. Communist Party of India",
                        "4. Communist Party of India (Marxist)"
                    ]
                })
            )
            opt_a = "A-4, B-1, C-2, D-3"
            opt_b = "A-4, B-2, C-1, D-3"
            opt_c = "A-3, B-2, C-1, D-4"
            opt_d = "A-3, B-1, C-2, D-4"
            subject = "Labour Laws & Industrial Relations"
            topic = "Trade Unions"

        # Q38: Trial Balance table
        elif q_num == 38:
            stem_clean = (
                "Following is the trial balance of a firm as on 31-12-2022:\n\n"
                "| Particulars | Amount (Rs.) |\n"
                "| :--- | :--- |\n"
                "| Trade Receivables | 25,00,000 |\n"
                "| Provision for doubtful debts | 1,40,000 |\n"
                "| Bad debts | 40,000 |\n\n"
                "The additional bad debts during the year are 2,00,000. The firm has a policy of maintaining a "
                "provision for doubtful debts equal to 10% of the trade receivables' balances. The total amount to be charged "
                "to Profit and Loss A/c (for the year ending 31-12-2022) for bad debts written off and provision created will be:"
            )
            subject = "Accountancy & Auditing"
            topic = "Financial Accounting"

        # Q40: Inventory table
        elif q_num == 40:
            stem_clean = (
                "Consider the following inventory information:\n\n"
                "| Date | Particulars | Units | Rate per unit (in Rs.) |\n"
                "| :--- | :--- | :--- | :--- |\n"
                "| Jan 1 | Inventory in hand | 200 | 7 |\n"
                "| Jan 8 | Purchases | 1100 | 8 |\n"
                "| Jan 25 | Purchases | 300 | 9 |\n"
                "| Jan 6 | Issued for sale | 100 | - |\n"
                "| Jan 9 | Issued for sale | 200 | - |\n\n"
                "Which one of the following is the value of inventory on January 31st under the perpetual inventory system "
                "using Last-In-First-Out (LIFO) method?"
            )
            subject = "Accountancy & Auditing"
            topic = "Inventory Valuation"

        # Q44-Q46: Company profit table
        elif 44 <= q_num <= 46:
            company_table = (
                "The following table shows the earnings and profits (in rupees thousand crore) of four companies during 2016–2020:\n\n"
                "| Year | Type | Company X | Company Y | Company Z | Company W |\n"
                "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n"
                "| 2016 | Earning | 100 | 95 | 74 | 50 |\n"
                "| 2016 | Profit | 20.5 | 8.5 | 7.5 | 4 |\n"
                "| 2017 | Earning | 120 | 94 | 77 | 58 |\n"
                "| 2017 | Profit | 22.4 | 9.5 | 8.8 | 5.5 |\n"
                "| 2018 | Earning | 115 | 92 | 82 | 75 |\n"
                "| 2018 | Profit | 23.1 | 7.5 | 10.5 | 10.1 |\n"
                "| 2019 | Earning | 125 | 90 | 85 | 80 |\n"
                "| 2019 | Profit | 20.7 | 5.5 | 12 | 12.5 |\n"
                "| 2020 | Earning | 130 | 96 | 89 | 95 |\n"
                "| 2020 | Profit | 25.8 | 9.5 | 14 | 20.5 |\n\n"
            )
            stem_clean = company_table + stem_clean
            subject = "Quantitative Aptitude"
            topic = "Data Interpretation"

        # Q105: Ancient texts match pairs
        elif q_num == 105:
            q_type = "Match"
            subject = "Indian History"
            topic = "Ancient Architecture"

        else:
            # Subject determination
            if 32 <= q_num <= 36 or q_num == 42 or q_num == 43 or q_num == 63 or q_num == 64 or q_num == 90 or q_num == 93 or 116 <= q_num <= 120:
                subject = "Quantitative Aptitude"
                topic = "Arithmetic & Mathematics"
            elif 37 <= q_num <= 40 or 47 <= q_num <= 51 or 81 <= q_num <= 85:
                subject = "Accountancy & Auditing"
                topic = "General Accounting Principles"
            elif 28 <= q_num <= 31 or 77 <= q_num <= 79 or 106 <= q_num <= 115:
                subject = "Labour Laws & Industrial Relations"
                topic = "Social Security & Labour Legislations"
            elif 62 <= q_num <= 66 or 86 <= q_num <= 90:
                subject = "Computer Applications"
                topic = "Information Technology"
            elif 21 <= q_num <= 26 or 52 <= q_num <= 61 or 72 <= q_num <= 76 or 96 <= q_num <= 104:
                subject = "General Studies"
                topic = "Indian Polity, Economy & History"
            else:
                subject = "General Studies"
                topic = "General Knowledge"

        record = {
            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"upsc-epfo-apfc-2023-q{q_num}")),
            "paper_id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "upsc-epfo-apfc-2023")),
            "question_hash": hashlib.sha256(f"upsc_epfo_apfc_2023_{q_num}_{stem_clean[:100]}".encode()).hexdigest(),
            "exam_name": "UPSC EPFO APFC",
            "exam_year": 2023,
            "question_number": q_num,
            "question_text": stem_clean,
            "option_a": opt_a,
            "option_b": opt_b,
            "option_c": opt_c,
            "option_d": opt_d,
            "correct_answer": answers.get(q_num),
            "subject": subject,
            "canonical_subject": subject,
            "topic": topic,
            "question_type": q_type,
            "difficulty": "Medium",
            "practice_ready": True,
            "is_active": True,
            "public_visibility": True
        }
        prepared_questions.append(record)

    print(f"Prepared {len(prepared_questions)} complete questions for ingestion.")

    # 4. Ingest into Main and Staging databases
    sys.path.insert(0, "backend")
    from ai_engine.question_retriever import DatabaseQuestionRetriever

    sb_main = DatabaseQuestionRetriever.get_supabase_client()

    with open("backend/.env.staging") as f:
        env = dict(line.strip().split("=", 1) for line in f if "=" in line and not line.startswith("#"))
    sb_staging = create_client(env["SUPABASE_URL"], env["SUPABASE_SERVICE_KEY"])

    paper_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, "upsc-epfo-apfc-2023"))
    paper_record = {
        "id": paper_id,
        "exam_name": "UPSC EPFO APFC",
        "exam_year": 2023,
        "display_name": "UPSC EPFO APFC 2023",
        "paper_key": "upsc epfo apfc::2023",
        "question_count": 120,
        "visible_question_count": 120,
        "publish_status": "published",
        "lifecycle_status": "active"
    }

    for name, sb in [("Main DB", sb_main), ("Staging DB", sb_staging)]:
        # Upsert paper
        sb.table("papers").upsert(paper_record).execute()
        print(f"Upserted paper record to {name}.")

        # Upsert in batches of 30
        for b_idx in range(0, len(prepared_questions), 30):
            batch = prepared_questions[b_idx:b_idx+30]
            res = sb.table("questions").upsert(batch).execute()
        print(f"Successfully upserted 120 questions to {name}!")

        # Verify count
        cnt = sb.table("questions").select("id", count="exact").eq("exam_name", "UPSC EPFO APFC").eq("exam_year", 2023).execute()
        print(f"Verification: {name} now has {cnt.count} UPSC EPFO APFC 2023 questions.")

if __name__ == "__main__":
    extract_and_ingest()
