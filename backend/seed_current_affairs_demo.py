"""
One-off demo seed: runs a handful of real, factually-grounded current-affairs items
through the actual ingest pipeline (tagging, summary, embedding, PYQ linking) and
inserts them, to prove the feature end-to-end before building the real RSS ingestion.

Usage (against staging — SUPABASE_URL/SUPABASE_SERVICE_KEY must point at staging,
see backend/.env.staging):
    cd backend && source venv/bin/activate
    python seed_current_affairs_demo.py
"""
from config import supabase
from current_affairs_pipeline import ingest_item

# Real, stable, syllabus-relevant topics — deliberately chosen to be things aspirants
# actually study, not fabricated breaking-news specifics. Written in original wording,
# not copied from any source.
DEMO_ITEMS = [
    dict(
        source="PIB",
        source_url="https://pib.gov.in",
        published_date="2026-08-01",
        title="National Green Hydrogen Mission continues rollout of production-linked incentives",
        raw_text=(
            "The National Green Hydrogen Mission, aimed at making India a global hub for "
            "production, usage, and export of green hydrogen, continues to expand its "
            "production-linked incentive scheme for electrolyser manufacturing and green "
            "hydrogen production. The mission targets significant green hydrogen production "
            "capacity by 2030, reducing fossil fuel imports and cutting carbon emissions in "
            "hard-to-abate sectors like steel, fertilisers, and heavy transport."
        ),
    ),
    dict(
        source="ASI / Archaeology News",
        source_url="https://asi.nic.in",
        published_date="2026-07-28",
        title="Ongoing excavations at Rakhigarhi continue to reshape understanding of Harappan urban life",
        raw_text=(
            "Rakhigarhi, in Haryana, is among the largest known Indus Valley Civilization "
            "sites, larger in extent than Mohenjo-daro and Harappa. Continuing excavations "
            "have uncovered evidence of planned drainage systems, craft specialization "
            "including bead-making and pottery, and burial practices that inform ongoing "
            "debate about the civilization's social structure and its links to later "
            "population groups in the subcontinent."
        ),
    ),
    dict(
        source="PRS Legislative Research",
        source_url="https://prsindia.org",
        published_date="2026-07-30",
        title="Women's Reservation Act implementation timeline tied to delimitation and census",
        raw_text=(
            "The Nari Shakti Vandan Adhiniyam (Women's Reservation Act), which reserves "
            "one-third of seats for women in the Lok Sabha and state legislative assemblies, "
            "is to come into effect after the delimitation exercise following the next "
            "census. The Act also reserves one-third of seats within the quota already "
            "reserved for Scheduled Castes and Scheduled Tribes. Implementation timing "
            "remains linked to the completion of delimitation."
        ),
    ),
    dict(
        source="RBI",
        source_url="https://rbi.org.in",
        published_date="2026-08-02",
        title="RBI's Monetary Policy Committee reviews repo rate as part of scheduled bi-monthly cycle",
        raw_text=(
            "The Reserve Bank of India's Monetary Policy Committee (MPC), a six-member body "
            "chaired by the RBI Governor, meets on a scheduled bi-monthly basis to review "
            "the repo rate and other policy tools, with a primary mandate of maintaining "
            "consumer price inflation within the target band set by the government, "
            "currently framed around a 4% target with a tolerance band."
        ),
    ),
    dict(
        source="MoEFCC",
        source_url="https://moef.gov.in",
        published_date="2026-07-25",
        title="Great Nicobar infrastructure project continues to face environmental and tribal-rights scrutiny",
        raw_text=(
            "The Great Nicobar Island development project, which includes a proposed "
            "international container transshipment terminal, greenfield airport, and "
            "township, continues to draw scrutiny over its impact on the island's tropical "
            "rainforest ecology, nesting sites of the Leatherback and Olive Ridley turtles, "
            "and the rights and habitat of the Shompen, a Particularly Vulnerable Tribal "
            "Group inhabiting the island's interior."
        ),
    ),
    dict(
        source="ISRO",
        source_url="https://isro.gov.in",
        published_date="2026-08-03",
        title="Gaganyaan uncrewed test flights continue ahead of India's first crewed spaceflight",
        raw_text=(
            "ISRO's Gaganyaan programme, intended to demonstrate India's human spaceflight "
            "capability with a crewed mission to low Earth orbit, continues a series of "
            "uncrewed test flights validating the crew escape system, orbital module, and "
            "life-support systems before a crewed mission is cleared to fly."
        ),
    ),
]


def main() -> None:
    for item in DEMO_ITEMS:
        print(f"ingesting: {item['title'][:70]}...")
        row = ingest_item(supabase, **item)
        if row.get("skipped_duplicate_of"):
            print(f"  -> skipped, near-duplicate of \"{row['duplicate_title'][:40]}\"")
        elif row.get("needs_review"):
            print(f"  -> needs_review (tagging didn't resolve confidently)")
        else:
            linked = len(row.get("linked_question_ids") or [])
            print(f"  -> tagged {row['subject']} / {row['topic']} | {linked} linked PYQ(s)")


if __name__ == "__main__":
    main()
