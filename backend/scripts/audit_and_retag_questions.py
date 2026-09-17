#!/usr/bin/env python3
"""
Audit & Retag Questions Script
==============================
Performs professional subject and topic standardization across all questions in Supabase.
Supports:
  --mode=audit   : Comprehensive dry-run audit. Pulls questions, calculates new
                   canonical subjects & topics, outputs full before/after metrics.
  --mode=execute : Executes batched updates to Supabase (updating subject, topic,
                   canonical_subject, canonical_topic_family).
"""

import argparse
import sys
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from config import supabase
from canonical_taxonomy import derive_canonical_taxonomy, apply_canonical_taxonomy

# ─────────────────────────────────────────────────────────────────────────────
# INSTITUTIONAL TOPIC NORMALIZATION MAPS
# ─────────────────────────────────────────────────────────────────────────────

POLITY_TOPIC_CONSOLIDATION = {
    # 1. Constitutional Framework & Preamble
    "constitutional framework": "Constitutional Framework & Preamble",
    "constitutional basics & evolution": "Constitutional Framework & Preamble",
    "preamble": "Constitutional Framework & Preamble",
    "basic structure doctrine": "Constitutional Framework & Preamble",
    "salient features": "Constitutional Framework & Preamble",
    "presidential vs parliamentary system": "Constitutional Framework & Preamble",
    "presidential system": "Constitutional Framework & Preamble",
    "bicameralism": "Constitutional Framework & Preamble",
    "definition of law": "Constitutional Framework & Preamble",

    # 2. Constitutional Development & Acts
    "constitutional development": "Constitutional Development & Acts",
    "government of india act 1935": "Constitutional Development & Acts",
    "reorganisation acts": "Constitutional Development & Acts",
    "important acts": "Constitutional Development & Acts",

    # 3. Fundamental Rights & Duties
    "fundamental rights": "Fundamental Rights & Duties",
    "fundamental duties": "Fundamental Rights & Duties",
    "right to equality": "Fundamental Rights & Duties",
    "minority rights": "Fundamental Rights & Duties",
    "cultural and educational rights": "Fundamental Rights & Duties",
    "reservations": "Fundamental Rights & Duties",
    "writs": "Fundamental Rights & Duties",
    "writ jurisdiction": "Fundamental Rights & Duties",
    "constitutional remedies": "Fundamental Rights & Duties",
    "right to constitutional remedies": "Fundamental Rights & Duties",
    "right to property": "Fundamental Rights & Duties",
    "right to education": "Fundamental Rights & Duties",
    "right to education and exploitation": "Fundamental Rights & Duties",
    "right to freedom": "Fundamental Rights & Duties",
    "right to freedom of religion": "Fundamental Rights & Duties",
    "freedom of religion": "Fundamental Rights & Duties",
    "right to life": "Fundamental Rights & Duties",
    "right to life and personal liberty": "Fundamental Rights & Duties",
    "right to life & personal liberty": "Fundamental Rights & Duties",
    "right against exploitation": "Fundamental Rights & Duties",
    "article 14": "Fundamental Rights & Duties",
    "article 15": "Fundamental Rights & Duties",
    "article 19": "Fundamental Rights & Duties",
    "article 21": "Fundamental Rights & Duties",
    "article 32": "Fundamental Rights & Duties",
    "classification of rights": "Fundamental Rights & Duties",
    "classification of fundamental rights": "Fundamental Rights & Duties",
    "nature of fundamental rights": "Fundamental Rights & Duties",
    "restrictions on fundamental rights": "Fundamental Rights & Duties",
    "fundamental rights for foreigners": "Fundamental Rights & Duties",
    "rights of citizens and aliens": "Fundamental Rights & Duties",
    "articles of fundamental rights & duties": "Fundamental Rights & Duties",
    "equality of opportunity in public employment": "Fundamental Rights & Duties",
    "fundamental rights, dpsp & fundamental duties": "Fundamental Rights & Duties",

    # 4. Directive Principles of State Policy
    "directive principles of state policy": "Directive Principles of State Policy",
    "directive principles": "Directive Principles of State Policy",
    "dpsp": "Directive Principles of State Policy",

    # 5. Union & State Executive
    "president & executive": "Union & State Executive",
    "union executive": "Union & State Executive",
    "executive": "Union & State Executive",
    "executive accountability": "Union & State Executive",
    "president of india": "Union & State Executive",
    "presidential election": "Union & State Executive",
    "presidential appointments": "Union & State Executive",
    "prime minister": "Union & State Executive",
    "council of ministers": "Union & State Executive",
    "vice president": "Union & State Executive",
    "governor's ordinance power": "Union & State Executive",
    "ordinances": "Union & State Executive",
    "attorney general": "Union & State Executive",

    # 6. Parliament & State Legislature
    "parliament": "Parliament & State Legislature",
    "rajya sabha": "Parliament & State Legislature",
    "rajya sabha powers": "Parliament & State Legislature",
    "rajya sabha seats": "Parliament & State Legislature",
    "lok sabha": "Parliament & State Legislature",
    "lok sabha seats": "Parliament & State Legislature",
    "lok sabha composition": "Parliament & State Legislature",
    "lok sabha qualifications": "Parliament & State Legislature",
    "speaker of lok sabha": "Parliament & State Legislature",
    "houses of parliament": "Parliament & State Legislature",
    "structure of parliament": "Parliament & State Legislature",
    "parliamentary structure": "Parliament & State Legislature",
    "composition of parliament": "Parliament & State Legislature",
    "parliamentary procedures": "Parliament & State Legislature",
    "parliamentary proceedings": "Parliament & State Legislature",
    "parliamentary devices": "Parliament & State Legislature",
    "parliamentary sessions": "Parliament & State Legislature",
    "parliamentary functioning": "Parliament & State Legislature",
    "parliamentary privileges": "Parliament & State Legislature",
    "parliamentary control over executive": "Parliament & State Legislature",
    "parliamentary committees": "Parliament & State Legislature",
    "legislative process": "Parliament & State Legislature",
    "legislative procedure": "Parliament & State Legislature",
    "legislative powers": "Parliament & State Legislature",
    "legislative powers of parliament": "Parliament & State Legislature",
    "money bills": "Parliament & State Legislature",
    "joint sitting": "Parliament & State Legislature",
    "bills & procedures": "Parliament & State Legislature",
    "budgetary process": "Parliament & State Legislature",
    "budget": "Parliament & State Legislature",
    "disqualification of members": "Parliament & State Legislature",
    "eligibility for parliament": "Parliament & State Legislature",
    "leader of opposition": "Parliament & State Legislature",
    "state legislature": "Parliament & State Legislature",
    "state legislatures": "Parliament & State Legislature",
    "state legislative assembly": "Parliament & State Legislature",
    "state legislative assemblies": "Parliament & State Legislature",
    "state legislative council": "Parliament & State Legislature",
    "legislative council": "Parliament & State Legislature",
    "legislative councils": "Parliament & State Legislature",
    "speaker of assembly": "Parliament & State Legislature",
    "state legislation & judiciary": "Parliament & State Legislature",
    "women's reservation bill": "Parliament & State Legislature",

    # 7. Judiciary
    "judiciary": "Judiciary",
    "judiciary news": "Judiciary",
    "supreme court": "Judiciary",
    "supreme court jurisdiction": "Judiciary",
    "supreme court powers": "Judiciary",
    "supreme court judgments": "Judiciary",
    "supreme court and high courts": "Judiciary",
    "supreme court judges appointment": "Judiciary",
    "high courts": "Judiciary",
    "district courts": "Judiciary",
    "hierarchy of courts": "Judiciary",
    "appointment of judges": "Judiciary",
    "judicial review": "Judiciary",
    "judicial review & landmark cases": "Judiciary",
    "judicial accountability": "Judiciary",
    "judicial activism": "Judiciary",
    "public interest litigation": "Judiciary",
    "judicial reforms": "Judiciary",
    "judicial doctrines": "Judiciary",
    "landmark judgments": "Judiciary",
    "legal aid & services": "Judiciary",

    # 8. Local Government & Panchayati Raj
    "local government": "Local Government & Panchayati Raj",
    "panchayati raj": "Local Government & Panchayati Raj",
    "local self-government": "Local Government & Panchayati Raj",
    "local self government": "Local Government & Panchayati Raj",
    "urban local bodies": "Local Government & Panchayati Raj",
    "state finance commission": "Local Government & Panchayati Raj",

    # 9. Constitutional, Statutory & Regulatory Bodies
    "constitutional bodies & commissions": "Constitutional & Statutory Bodies",
    "commissions": "Constitutional & Statutory Bodies",
    "committees and commissions": "Constitutional & Statutory Bodies",
    "statutory bodies": "Constitutional & Statutory Bodies",
    "upsc": "Constitutional & Statutory Bodies",
    "election commission of india": "Constitutional & Statutory Bodies",
    "election commission": "Constitutional & Statutory Bodies",
    "finance commission": "Constitutional & Statutory Bodies",
    "niti aayog": "Constitutional & Statutory Bodies",
    "lokpal and lokayuktas act": "Constitutional & Statutory Bodies",
    "anti-corruption bodies": "Constitutional & Statutory Bodies",
    "all india services": "Constitutional & Statutory Bodies",
    "committees on governance": "Constitutional & Statutory Bodies",
    "public administration": "Constitutional & Statutory Bodies",
    "right to information act": "Constitutional & Statutory Bodies",

    # 10. Federal Structure & Centre-State Relations
    "center-state relations": "Federal Structure & Centre-State Relations",
    "centre-state relations": "Federal Structure & Centre-State Relations",
    "federalism": "Federal Structure & Centre-State Relations",
    "union-state relations": "Federal Structure & Centre-State Relations",
    "inter-state council": "Federal Structure & Centre-State Relations",
    "union list": "Federal Structure & Centre-State Relations",

    # 11. Elections & Political Dynamics
    "elections & political parties": "Elections & Political Dynamics",
    "elections": "Elections & Political Dynamics",
    "electoral system": "Elections & Political Dynamics",
    "political parties": "Elections & Political Dynamics",
    "electoral reforms": "Elections & Political Dynamics",
    "election laws": "Elections & Political Dynamics",
    "anti-defection law": "Elections & Political Dynamics",
    "women representation": "Elections & Political Dynamics",
    "reservation of seats": "Elections & Political Dynamics",

    # 12. Criminal Laws & Justice System
    "criminal laws": "Criminal Laws & Justice System",

    # 13. State Reorganisation, UTs & Special Provisions
    "state reorganization": "State Reorganisation & Special Provisions",
    "state reorganisation": "State Reorganisation & Special Provisions",
    "state reorganisation acts": "State Reorganisation & Special Provisions",
    "state reorganisation commissions": "State Reorganisation & Special Provisions",
    "state reorganisation committee": "State Reorganisation & Special Provisions",
    "state reorganization bills": "State Reorganisation & Special Provisions",
    "formation of new states": "State Reorganisation & Special Provisions",
    "states and union territories": "State Reorganisation & Special Provisions",
    "union territories": "State Reorganisation & Special Provisions",
    "special provisions": "State Reorganisation & Special Provisions",
    "special provisions for states": "State Reorganisation & Special Provisions",
    "emergency provisions": "State Reorganisation & Special Provisions",
    "national emergency": "State Reorganisation & Special Provisions",
    "article 356": "State Reorganisation & Special Provisions",
    "sixth schedule": "State Reorganisation & Special Provisions",
    "scheduled and tribal areas": "State Reorganisation & Special Provisions",
    "scheduled castes & scheduled tribes": "State Reorganisation & Special Provisions",
    "rights of sc/st": "State Reorganisation & Special Provisions",
    "provisions for sc/st": "State Reorganisation & Special Provisions",
    "reservations for sc/st": "State Reorganisation & Special Provisions",
    "social justice": "State Reorganisation & Special Provisions",
    "social legislation": "State Reorganisation & Special Provisions",
    "gender equality": "State Reorganisation & Special Provisions",
    "forest rights act": "State Reorganisation & Special Provisions",
    "rights of persons with disabilities": "State Reorganisation & Special Provisions",

    # 14. State Governance
    "telangana polity & governance": "Telangana Polity & Governance",
    "andhra pradesh polity & governance": "Andhra Pradesh Polity & Governance",
    "government schemes & policies": "Government Schemes & Policies",
    "planning & development": "Planning & Development",
}

HISTORY_TOPIC_CONSOLIDATION = {
    "ancient history": "Ancient History",
    "ancient indian history": "Ancient History",
    "ancient india": "Ancient History",
    "indus valley civilization": "Ancient History",
    "vedic period": "Ancient History",
    "mauryan empire": "Ancient History",
    "gupta empire": "Ancient History",
    "buddhism": "Ancient History",
    "jainism": "Ancient History",
    "rivers": "Ancient History",  # Question was on ancient Rigvedic rivers

    "medieval history": "Medieval History",
    "medieval indian history": "Medieval History",
    "medieval india": "Medieval History",
    "mughal empire": "Medieval History",
    "south indian dynasties": "Medieval History",

    "modern history": "Modern History",
    "modern indian history": "Modern History",
    "british india": "Modern History",
    "british india acts": "Modern History",
    "colonial administration": "Modern History",
    "colonial period": "Modern History",

    "indian national movement": "Indian National Movement",
    "national movement": "Indian National Movement",
    "gandhian thought & movements": "Indian National Movement",
    "social reform movements": "Indian National Movement",

    "art & culture": "Art, Culture & Heritage",
    "indian heritage": "Art, Culture & Heritage",
    "heritage & misc culture": "Art, Culture & Heritage",
    "culture, literature, religion & philosophy": "Art, Culture & Heritage",
    "architecture": "Art, Culture & Heritage",
    "telugu literature": "Art, Culture & Heritage",

    "post-independence india": "Post-Independence India",
    "world history": "World History",

    "telangana history": "Telangana History",
    "telangana movement": "Telangana Movement",
    "telangana culture": "Telangana Culture",

    "andhra pradesh history": "Andhra Pradesh History",
    "ancient history of andhra": "Andhra Pradesh History",
    "medieval history of andhra": "Andhra Pradesh History",
    "medieval andhra history": "Andhra Pradesh History",
    "modern andhra history": "Andhra Pradesh History",
    "modern history of andhra": "Andhra Pradesh History",
    "post-independence andhra": "Andhra Pradesh History",
    "andhra pradesh culture": "Andhra Pradesh Culture",

    "constitutional development": "Constitutional Development & Acts",
    "government schemes & policies": "Government Schemes & Policies",
    "commission": "Modern History",
    "general": "Art, Culture & Heritage",
}

GEOGRAPHY_TOPIC_CONSOLIDATION = {
    "physical geography": "Physical Geography (General & World)",
    "world geography": "Physical Geography (General & World)",
    "earth's structure": "Physical Geography (General & World)",

    "indian geography": "Physical Geography of India",
    "indian physical geography": "Physical Geography of India",
    "physical geography of andhra": "Physical Geography of India",
    "physical geography of andhra pradesh": "Physical Geography of India",

    "rivers": "Drainage System & Water Bodies",
    "rivers & water bodies": "Drainage System & Water Bodies",
    "water resources": "Drainage System & Water Bodies",

    "monsoon & rainfall": "Climate, Monsoon & Rainfall",
    "climate change": "Climate, Monsoon & Rainfall",

    "natural resources": "Natural Resources, Soils & Minerals",
    "soils": "Natural Resources, Soils & Minerals",
    "agriculture & soils": "Natural Resources, Soils & Minerals",

    "population & urbanization": "Population, Urbanization & Demography",
    "demographics of telangana": "Population, Urbanization & Demography",
    "ratio and proportion": "Population, Urbanization & Demography",  # Sex ratio questions
    "percentages": "Population, Urbanization & Demography",
    "scheduled castes & scheduled tribes": "Population, Urbanization & Demography",

    "telangana geography": "Telangana Geography",
    "andhra pradesh geography": "Andhra Pradesh Geography",

    "indian economic geography": "Economic & Human Geography",
    "agriculture & food economy": "Economic & Human Geography",
    "mapping": "Economic & Human Geography",
    "general": "Physical Geography of India",
    "biodiversity & conservation": "Physical Geography of India",
    "pollution": "Economic & Human Geography",
    "awards & honours": "Economic & Human Geography",
    "international environmental conventions": "Climate, Monsoon & Rainfall",
}

ECONOMY_TOPIC_CONSOLIDATION = {
    "planning & development": "Planning & Economic Development",
    "national income": "National Income & Growth",
    "growth, development, poverty & employment": "National Income & Growth",
    "banking & finance": "Money, Banking & Financial System",
    "monetary policy": "Money, Banking & Financial System",
    "budget & fiscal policy": "Budget & Fiscal Policy",
    "inflation": "Inflation & Price Indices",
    "industries & industrial policy": "Industries & Industrial Policy",
    "corporate governance": "Industries & Industrial Policy",
    "agriculture & food economy": "Agriculture & Rural Economy",
    "agriculture & rural economy": "Agriculture & Rural Economy",
    "natural resources": "Agriculture & Rural Economy",
    "poverty & unemployment": "Poverty, Unemployment & Human Development",
    "population & urbanization": "Poverty, Unemployment & Human Development",
    "labour & employment": "Poverty, Unemployment & Human Development",
    "schemes, inclusion & social sector": "Poverty, Unemployment & Human Development",
    "government schemes & policies": "Government Schemes & Policies",
    "trade & commerce": "External Sector & International Trade",
    "international economics": "External Sector & International Trade",
    "telangana economy": "Telangana Economy",
    "andhra pradesh economy": "Andhra Pradesh Economy",
    "british economic policies": "Planning & Economic Development",
    "modern indian history": "Planning & Economic Development",
    "ancient and medieval indian history": "Planning & Economic Development",
    "ratio and proportion": "Money, Banking & Financial System",
}

SCIENCE_TOPIC_CONSOLIDATION = {
    "physics": "Physics",
    "mechanics": "Physics",
    "optics": "Physics",
    "chemistry": "Chemistry",
    "series": "Chemistry",  # Reactivity series of metals
    "biology": "Biology & Life Sciences",
    "medical science": "Biology & Life Sciences",
    "space technology": "Space Technology",
    "space & defence technology": "Space Technology",
    "defence technology": "Defence & Nuclear Technology",
    "nuclear technology": "Defence & Nuclear Technology",
    "information technology": "Information & Communication Technology",
    "internet & networking": "Information & Communication Technology",
    "computer fundamentals": "Computer Fundamentals",
    "operating systems": "Computer Fundamentals",
    "programming basics": "Computer Fundamentals",
    "programming languages": "Computer Fundamentals",
    "database management": "Computer Fundamentals",
    "ms office": "Computer Fundamentals",
    "biotechnology": "Biotechnology & Emerging Tech",
    "inventions & discoveries": "Inventions & Scientific Discoveries",
    "basic science (physics, chemistry, biology)": "General Scientific Principles",
    "science & technology": "General Scientific Principles",
    "general": "General Scientific Principles",
    "government schemes & policies": "Information & Communication Technology",
    "parliament": "Physics",  # Re-routed at subject level
    "judiciary": "Physics",   # Re-routed at subject level
    "directive principles of state policy": "Physics",  # Re-routed at subject level
}

ENVIRONMENT_TOPIC_CONSOLIDATION = {
    "biodiversity & conservation": "Biodiversity & Protected Areas",
    "biodiversity & protected areas": "Biodiversity & Protected Areas",
    "conservation & sustainable development": "Ecology & Sustainable Development",
    "sustainable development": "Ecology & Sustainable Development",
    "ecology": "Ecology & Sustainable Development",
    "natural resources": "Ecology & Sustainable Development",
    "physical environment": "Ecology & Sustainable Development",
    "environmental concepts": "Ecology & Sustainable Development",
    "pollution": "Environmental Pollution & Degradation",
    "climate change": "Climate Change & Global Warming",
    "environmental laws & policies": "Environmental Laws, Treaties & Institutions",
    "environment laws, policies & institutions": "Environmental Laws, Treaties & Institutions",
    "international environmental conventions": "Environmental Laws, Treaties & Institutions",
    "government schemes & policies": "Environmental Laws, Treaties & Institutions",
    "awards & honours": "Biodiversity & Protected Areas",
}

GENERAL_AWARENESS_TOPIC_CONSOLIDATION = {
    "indian heritage": "Indian Heritage & Culture",
    "famous personalities": "Famous Personalities",
    "personalities": "Famous Personalities",
    "awards & honours": "Awards & Honours",
    "awards and honors": "Awards & Honours",
    "sports, games & awards": "Sports & Games",
    "books and authors": "Books & Authors",
    "literature": "Books & Authors",
    "important days, places & events": "Important Days & Events",
    "general knowledge": "General Knowledge & Static GK",
    "general": "General Knowledge & Static GK",
    "unknown": "General Knowledge & Static GK",
    "exam instructions": "Exam Instructions",  # Administrative row to isolate
}


def normalize_question_taxonomy(row: dict) -> dict:
    """
    Standardizes subject and topic for a given question row.
    Returns {
        'canonical_subject': ...,
        'canonical_topic_family': ...,
        'subject': ...,
        'topic': ...
    }
    """
    raw_subj = row.get("canonical_subject") or row.get("subject") or "General Awareness"
    raw_top = row.get("canonical_topic_family") or row.get("topic") or "General"
    subtopic = row.get("subtopic") or ""
    q_text = row.get("question_text") or ""
    combined = f"{raw_subj} {raw_top} {subtopic} {q_text[:150]}".lower()

    target_subj = raw_subj
    target_topic = raw_top

    # 1. Subject-level rescue & overrides
    # Reactivity series / chemistry misclassifications
    if "reactive metal" in combined or "reactivity series" in combined or "tin and not with zinc" in combined:
        target_subj = "Science & Technology"
        target_topic = "Chemistry"
    # Census / sex ratio misclassifications
    elif "sex ratio" in combined or "lowest sex ratio" in combined or "population sex ratio" in combined:
        target_subj = "Geography"
        target_topic = "Population, Urbanization & Demography"
    # Misclassified Polity questions under Science & Technology or History
    elif raw_subj == "Science & Technology" and raw_top in {"Parliament", "Judiciary", "Directive Principles of State Policy"}:
        target_subj = "Polity"
        target_topic = raw_top
    elif raw_subj == "History" and raw_top == "Rivers" and "ancient" not in combined and "rigved" not in combined:
        target_subj = "Geography"
        target_topic = "Drainage System & Water Bodies"
    # General Awareness resolution
    elif raw_subj == "General Awareness":
        if "inscription" in combined or "satavahana" in combined or "kakatiya" in combined:
            target_subj = "History"
            target_topic = "Telangana History"
        elif "drdo" in combined or "isro" in combined or "satellite" in combined or "missile" in combined:
            target_subj = "Science & Technology"
            target_topic = "Defence & Nuclear Technology"
        elif "solar park" in combined or "renewable energy" in combined:
            target_subj = "Environment"
            target_topic = "Climate Change & Global Warming"
        elif "seventh-largest country" in combined or "physiography" in combined:
            target_subj = "Geography"
            target_topic = "Physical Geography of India"
        elif "state bird, animal and flower" in combined or "state symbols of telangana" in combined:
            target_subj = "History"
            target_topic = "Telangana Culture"
        elif "ammonium hydroxide" in combined or "chemical formula" in combined:
            target_subj = "Science & Technology"
            target_topic = "Chemistry"

    # 2. Topic Consolidation by Subject
    top_key = target_topic.strip().lower()

    if target_subj == "Polity":
        target_topic = POLITY_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "History":
        target_topic = HISTORY_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "Geography":
        target_topic = GEOGRAPHY_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "Economy":
        target_topic = ECONOMY_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "Science & Technology":
        target_topic = SCIENCE_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "Environment":
        target_topic = ENVIRONMENT_TOPIC_CONSOLIDATION.get(top_key, target_topic)
    elif target_subj == "General Awareness":
        target_topic = GENERAL_AWARENESS_TOPIC_CONSOLIDATION.get(top_key, target_topic)

    return {
        "subject": target_subj,
        "canonical_subject": target_subj,
        "topic": target_topic,
        "canonical_topic_family": target_topic,
    }


def run_audit():
    print("==================================================")
    print("PARIKSHAGPT QUESTION BANK TAXONOMY AUDIT (DRY RUN)")
    print("==================================================")

    PAGE_SIZE = 1000
    offset = 0
    all_questions = []

    print("Fetching questions from Supabase...")
    while True:
        res = supabase.table("questions").select(
            "id,question_text,subject,topic,subtopic,canonical_subject,canonical_topic_family"
        ).range(offset, offset + PAGE_SIZE - 1).execute()
        data = res.data
        if not data:
            break
        all_questions.extend(data)
        offset += PAGE_SIZE
        print(f"  Fetched {len(all_questions)} questions so far...")
        if len(data) < PAGE_SIZE:
            break

    total = len(all_questions)
    print(f"\nTotal questions loaded: {total}")

    # Metrics collections
    raw_subjects = Counter()
    new_subjects = Counter()
    raw_topics = Counter()
    new_topics = Counter()
    raw_sub_top = defaultdict(Counter)
    new_sub_top = defaultdict(Counter)

    changed_count = 0
    sample_changes = []

    for q in all_questions:
        orig_s = q.get("canonical_subject") or q.get("subject") or "General Awareness"
        orig_t = q.get("canonical_topic_family") or q.get("topic") or "General"

        norm = normalize_question_taxonomy(q)
        final_s = norm["canonical_subject"]
        final_t = norm["canonical_topic_family"]

        raw_subjects[orig_s] += 1
        new_subjects[final_s] += 1
        raw_topics[orig_t] += 1
        new_topics[final_t] += 1
        raw_sub_top[orig_s][orig_t] += 1
        new_sub_top[final_s][final_t] += 1

        if orig_s != final_s or orig_t != final_t:
            changed_count += 1
            if len(sample_changes) < 15:
                sample_changes.append({
                    "id": q["id"],
                    "from": f"{orig_s} -> {orig_t}",
                    "to": f"{final_s} -> {final_t}",
                    "text": q.get("question_text", "")[:80]
                })

    print("\n" + "=" * 50)
    print(f"AUDIT SUMMARY:")
    print(f"Total Questions Evaluated: {total}")
    print(f"Questions Retagged / Consolidated: {changed_count} ({changed_count/total*100:.1f}%)")
    print(f"Distinct Topics Before: {len(raw_topics)}")
    print(f"Distinct Topics After : {len(new_topics)} (Reduction: {len(raw_topics) - len(new_topics)} redundant topics eliminated)")
    print("=" * 50)

    print("\nTOPIC COUNTS PER SUBJECT (BEFORE vs AFTER):")
    for s in sorted(new_sub_top.keys(), key=lambda k: -sum(new_sub_top[k].values())):
        before_cnt = len(raw_sub_top[s])
        after_cnt = len(new_sub_top[s])
        q_cnt = sum(new_sub_top[s].values())
        print(f"  {s:30}: {before_cnt:3} topics -> {after_cnt:3} topics ({q_cnt} questions)")

    print("\nSAMPLE TRANSFORMATIONS:")
    for c in sample_changes:
        print(f"  [{c['from']}]  -->  [{c['to']}]")
        print(f"    Snippet: \"{c['text']}...\"\n")

    return all_questions


def run_execute():
    print("==================================================")
    print("PARIKSHAGPT QUESTION BANK RETAGGING (MIGRATION)")
    print("==================================================")

    PAGE_SIZE = 500
    offset = 0
    total_updated = 0
    import time
    from concurrent.futures import ThreadPoolExecutor

    def update_single_question(q):
        orig_s = q.get("canonical_subject") or q.get("subject") or ""
        orig_t = q.get("canonical_topic_family") or q.get("topic") or ""

        norm = normalize_question_taxonomy(q)
        final_s = norm["canonical_subject"]
        final_t = norm["canonical_topic_family"]

        # Only update if changed or if subject/topic legacy columns disagree
        if (
            orig_s != final_s
            or orig_t != final_t
            or q.get("subject") != final_s
            or q.get("topic") != final_t
        ):
            for attempt in range(4):
                try:
                    supabase.table("questions").update({
                        "subject": final_s,
                        "canonical_subject": final_s,
                        "topic": final_t,
                        "canonical_topic_family": final_t
                    }).eq("id", q["id"]).execute()
                    return 1
                except Exception as e:
                    if attempt < 3:
                        time.sleep(0.5 * (attempt + 1))
                    else:
                        print(f"Warning: Failed to update question {q['id']}: {e}")
                        return 0
        return 0

    print("Fetching and executing batched updates...")
    while True:
        res = supabase.table("questions").select(
            "id,question_text,subject,topic,subtopic,canonical_subject,canonical_topic_family"
        ).range(offset, offset + PAGE_SIZE - 1).execute()
        batch = res.data
        if not batch:
            break

        with ThreadPoolExecutor(max_workers=5) as executor:
            results = list(executor.map(update_single_question, batch))
            total_updated += sum(results)

        offset += PAGE_SIZE
        print(f"  Processed {offset} questions (Total updated: {total_updated})...")
        if len(batch) < PAGE_SIZE:
            break

    print(f"\nMigration complete! Total questions updated in Supabase: {total_updated}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Audit and retag question bank taxonomy.")
    parser.add_argument("--mode", choices=["audit", "execute"], default="audit", help="Mode: audit (dry run) or execute (live DB update)")
    args = parser.parse_args()

    if args.mode == "audit":
        run_audit()
    elif args.mode == "execute":
        run_execute()
