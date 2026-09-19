import json
from pathlib import Path

def main():
    cache_file = Path(__file__).parent.parent / "cache" / "current_affairs_items.json"
    items = []
    if cache_file.exists():
        with open(cache_file, "r", encoding="utf-8") as f:
            items = json.load(f)

    # Filter out obvious administrative garbage
    garbage_keywords = [
        "special campaign", "cleanliness", "rozgar mela", "cbic gears up",
        "department of fisheries reinforces", "commemorative postage stamp"
    ]

    cleaned_items = []
    for it in items:
        title_lower = (it.get("title") or "").lower()
        summary_lower = (it.get("summary") or "").lower()
        if any(k in title_lower or k in summary_lower for k in garbage_keywords):
            print("Removing junk:", it.get("title"))
            continue
        cleaned_items.append(it)

    print(f"Items before: {len(items)}, after cleaning: {len(cleaned_items)}")

    # High-yield September 18, 2026 edition items matching the tspolicehub syllabus structure
    sep18_items = [
        {
            "id": "ca-20260918-tfr",
            "published_date": "2026-09-18",
            "source": "Office of the Registrar General & Census Commissioner (SRS)",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-1",
            "title": "Reports & Data — India’s Total Fertility Rate (TFR) Drops to 1.9",
            "gs_paper": ["GS1", "GS2"],
            "subject": "Reports & Data",
            "topic": "Demographic Transition & Population Dynamics",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "India's Total Fertility Rate (TFR) has declined to 1.9, falling below the replacement level of 2.1 according to the latest Sample Registration System (SRS) report released by the Office of the Registrar General & Census Commissioner.",
            "why_in_news": "The latest SRS report reveals that India has entered a structural sub-replacement fertility era, with major implications for demographic dividend, future social security, and inter-state tax devolution.",
            "prelims_angle": "Total Fertility Rate (TFR) definition, replacement level (2.1), rural (2.1) vs urban (1.5) divide, Sample Registration System (SRS) under Ministry of Home Affairs, and state variations (Bihar 2.8 vs Sikkim 1.0).",
            "highlights": [
                "National TFR stands at 1.9, well below the replacement fertility threshold of 2.1.",
                "Urban TFR has dropped steeply to 1.5, while rural TFR has touched replacement level at 2.1.",
                "Significant regional disparity remains: Bihar records highest TFR (2.8) and Uttar Pradesh (2.4), while southern states and Sikkim (1.0) record ultra-low fertility.",
                "The demographic window of opportunity is peaking; working-age population ratio will begin contracting by 2040."
            ],
            "static_gk_link": "Demographic Transition Theory (Stage 3 to Stage 4 transition); National Population Policy 2000 targets; Sample Registration System (SRS) conducted by Registrar General of India (MHA); 15th Finance Commission population weightage debates.",
            "trap_warning": "Do not confuse SRS (conducted annually by ORGI/MHA) with NFHS (National Family Health Survey, conducted periodically by MoHFW via IIPS).",
            "prelims_pointers": [
                "TFR is the average number of children a woman bears over her reproductive lifespan (15-49 years).",
                "Replacement Level Fertility is 2.1, ensuring population stability without migration.",
                "Office of the Registrar General & Census Commissioner functions under Ministry of Home Affairs."
            ],
            "micro_quiz": {
                "question": "Regarding the Sample Registration System (SRS) and demographic metrics in India, consider the following statements:\n1. The SRS is an annual demographic survey conducted under the Ministry of Health and Family Welfare.\n2. A Total Fertility Rate (TFR) of 2.1 is globally considered the replacement level fertility.\nWhich of the statements given above is/are correct?",
                "options": [
                    "1 only",
                    "2 only",
                    "Both 1 and 2",
                    "Neither 1 nor 2"
                ],
                "correctIndex": 1,
                "explanation": "Statement 1 is incorrect: SRS is conducted by the Office of the Registrar General and Census Commissioner under the Ministry of Home Affairs (MHA), not MoHFW. Statement 2 is correct: 2.1 is the replacement level."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-art371k",
            "published_date": "2026-09-18",
            "source": "Ministry of Home Affairs",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-2",
            "title": "Polity — Article 371K Special Provisions Proposed for Union Territory of Ladakh",
            "gs_paper": ["GS2"],
            "subject": "Polity & Constitution",
            "topic": "Special Constitutional Provisions & Sixth Schedule",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "The Ministry of Home Affairs has mooted a constitutional amendment to introduce Article 371K, conferring special provisions for Ladakh to protect local land rights, cultural identity, and employment reservations.",
            "why_in_news": "The High-Powered Committee chaired by the Minister of State for Home Affairs proposed Article 371K as a middle ground between Ladakh civil society demands for Sixth Schedule inclusion and Union Territory governance.",
            "prelims_angle": "Article 371 series (Part XXI: Temporary, Transitional and Special Provisions), 371A (Nagaland), 371D/E (Andhra & Telangana), 371J (Kalyana-Karnataka), Sixth Schedule applicability (Assam, Meghalaya, Tripura, Mizoram), and Hill Development Councils.",
            "highlights": [
                "Leh Apex Body (LAB) and Kargil Democratic Alliance (KDA) have been demanding Sixth Schedule status, statehood, and dedicated PSC for Ladakh.",
                "The proposed Article 371K aims to provide legislative safeguards on land acquisition, industrial licensing, and government job reservations for Ladakh residents.",
                "Sixth Schedule under Article 244(2) currently applies exclusively to the 4 northeastern states of Assam, Meghalaya, Tripura, and Mizoram (AMTM)."
            ],
            "static_gk_link": "Part XXI of the Constitution (Articles 369 to 392); Difference between Fifth Schedule (Governor's executive power via TAC) and Sixth Schedule (Autonomous District Councils with legislative & judicial powers); Article 371D & 371E (Andhra Pradesh & Telangana educational/employment orders).",
            "trap_warning": "Article 371 special provisions do NOT require an area to be in the Sixth Schedule. Articles 371A to 371J apply to 11 states (Maharashtra, Gujarat, Nagaland, Assam, Manipur, Andhra, Telangana, Sikkim, Mizoram, Arunachal, Goa, Karnataka).",
            "prelims_pointers": [
                "Sixth Schedule: Autonomous District Councils (ADCs) with up to 30 members.",
                "Article 371J was inserted by the 98th Constitutional Amendment Act 2012 for Karnataka.",
                "Ladakh currently has two autonomous councils: LAHDC Leh and LAHDC Kargil."
            ],
            "micro_quiz": {
                "question": "Which of the following states is NOT covered under the special provisions of Article 371 of the Indian Constitution?",
                "options": [
                    "Nagaland (Article 371A)",
                    "Sikkim (Article 371F)",
                    "Himachal Pradesh",
                    "Karnataka (Article 371J)"
                ],
                "correctIndex": 2,
                "explanation": "Articles 371 to 371J cover Maharashtra, Gujarat, Nagaland, Assam, Manipur, Andhra Pradesh, Telangana, Sikkim, Mizoram, Arunachal Pradesh, Goa, and Karnataka. Himachal Pradesh is not covered under Article 371."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-cheetah",
            "published_date": "2026-09-18",
            "source": "National Tiger Conservation Authority (NTCA) & MoEFCC",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-3",
            "title": "Environment — Project Cheetah Completes 4 Years: Population Reaches 42",
            "gs_paper": ["GS3"],
            "subject": "Environment & Ecology",
            "topic": "Wildlife Conservation & Species Reintroduction",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "Project Cheetah completed 4 years since the first translocation from Namibia in September 2022. India's total cheetah population has risen to 42, with 24 cubs successfully born and surviving on Indian soil.",
            "why_in_news": "The fourth anniversary review demonstrates ecological acclimatization, successful breeding in fenced soft-release enclosures, and readiness for second-site translocation to Gandhi Sagar Wildlife Sanctuary.",
            "prelims_angle": "Kuno National Park (Sheopur, MP), Gandhi Sagar Wildlife Sanctuary (Mandsaur, MP), Chambal river basin, Asiatic Cheetah (Critically Endangered, IUCN) vs African Cheetah (Vulnerable, IUCN), and NTCA statutory role under Wildlife Protection Act 1972.",
            "highlights": [
                "India declared Asiatic Cheetah extinct in 1952; the reintroduction uses African Cheetahs (Acinonyx jubatus jubatus) from Namibia and South Africa.",
                "Total count reached 42 individuals (18 surviving adults + 24 Indian-born cubs) at Kuno National Park.",
                "Gandhi Sagar Wildlife Sanctuary in Madhya Pradesh has been prepared as the second home to prevent density stress and genetic inbreeding."
            ],
            "static_gk_link": "Wildlife Protection Act, 1972 (Sections 38K-38X for NTCA); IUCN Red List statuses (African: Vulnerable, Asiatic: Critically Endangered); Kuno River (tributary of Chambal); Tropical dry deciduous and thorn forest biomes.",
            "trap_warning": "The cheetahs reintroduced in India are African cheetahs, NOT Asiatic cheetahs. Asiatic cheetahs survive only in Iran in small numbers.",
            "prelims_pointers": [
                "Asiatic Cheetah: IUCN Critically Endangered; CITES Appendix I.",
                "African Cheetah: IUCN Vulnerable; CITES Appendix I.",
                "NTCA is a statutory body constituted under the Wildlife (Protection) Act, 1972, chaired by Union Minister of Environment."
            ],
            "micro_quiz": {
                "question": "Consider the following statements regarding Project Cheetah in India:\n1. The cheetahs introduced in Kuno National Park belong to the Asiatic cheetah sub-species.\n2. Gandhi Sagar Wildlife Sanctuary in Madhya Pradesh has been developed as a second habitat for cheetahs.\nWhich of the statements given above is/are correct?",
                "options": [
                    "1 only",
                    "2 only",
                    "Both 1 and 2",
                    "Neither 1 nor 2"
                ],
                "correctIndex": 1,
                "explanation": "Statement 1 is incorrect: The reintroduced cheetahs are African cheetahs from Namibia and South Africa. Statement 2 is correct: Gandhi Sagar Wildlife Sanctuary is the designated second habitat."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-species",
            "published_date": "2026-09-18",
            "source": "Zoological Survey of India (ZSI)",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-4",
            "title": "Biodiversity — Two New Amphibian Species Discovered in Mizoram",
            "gs_paper": ["GS3"],
            "subject": "Biodiversity",
            "topic": "New Species & Indo-Burma Hotspot",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "Herpetologists from the Zoological Survey of India discovered two new cascade frog species—Ingerana aizawl and Dattaphrynus phangpuii—in the Phawngpui (Blue Mountain) National Park and Aizawl district of Mizoram.",
            "why_in_news": "The discovery underscores the rich endemic biodiversity of the Indo-Burma global biodiversity hotspot and the critical ecological indicator role played by amphibians in riparian ecosystems.",
            "prelims_angle": "Zoological Survey of India (ZSI, Kolkata, est. 1916), Phawngpui Blue Mountain National Park, Indo-Burma Biodiversity Hotspot, and amphibian bio-indicator traits.",
            "highlights": [
                "Ingerana aizawl was recorded in secondary subtropical forests near Aizawl.",
                "Dattaphrynus phangpuii was discovered at high altitude in Phawngpui National Park, Mizoram’s highest mountain peak.",
                "Amphibians possess permeable skin that absorbs oxygen and moisture, making them early-warning bio-indicators of environmental pollution and micro-climate fluctuations."
            ],
            "static_gk_link": "Four Biodiversity Hotspots in India: Himalaya, Western Ghats, Indo-Burma, and Sundaland (Nicobar); Criteria for Biodiversity Hotspot (Norman Myers: >=1500 endemic vascular plants, >70% habitat loss); Protected Areas of Mizoram (Murlen NP, Phawngpui NP, Dampa Tiger Reserve).",
            "trap_warning": "Dampa is a Tiger Reserve in Mizoram, but Phawngpui is a National Park (famous for Blyth tragopan and orchids). Don't confuse Phawngpui with Nokrek (Meghalaya) or Shirui (Manipur).",
            "prelims_pointers": [
                "Phawngpui is known as the 'Blue Mountain' of Mizoram, bordering Myanmar.",
                "Zoological Survey of India headquarters is in Kolkata, West Bengal.",
                "India is home to 4 of the world's 36 designated biodiversity hotspots."
            ],
            "micro_quiz": {
                "question": "The newly discovered amphibian species Ingerana aizawl and Dattaphrynus phangpuii are endemic to which of the following states?",
                "options": [
                    "Meghalaya",
                    "Mizoram",
                    "Arunachal Pradesh",
                    "Nagaland"
                ],
                "correctIndex": 1,
                "explanation": "Both species were discovered by researchers in Mizoram (in Aizawl and Phawngpui Blue Mountain National Park)."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-defence",
            "published_date": "2026-09-18",
            "source": "DRDO & Ministry of Defence",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-5",
            "title": "Defence & Technology — DRDO Successfully Trials Multi-Purpose Autonomous Underwater Vehicle (MPAUV)",
            "gs_paper": ["GS3"],
            "subject": "Defence & Technology",
            "topic": "Indigenisation of Defence Technology & Undersea Warfare",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "DRDO completed sea trials of India’s indigenous Multi-Purpose Autonomous Underwater Vehicle (MPAUV) capable of underwater mine detection, seabed surveillance, and intelligence gathering down to depths of 300 metres.",
            "why_in_news": "The development bridges a vital capability gap in littoral anti-submarine warfare (ASW) and underwater seabed security across critical energy conduits in the Arabian Sea and Bay of Bengal.",
            "prelims_angle": "Autonomous Underwater Vehicles (AUVs), DRDO Naval Physical and Oceanographic Laboratory (NPOL Kochi), INS Arighat (SSBN), and undersea drone warfare.",
            "highlights": [
                "Equipped with indigenous synthetic aperture sonar (SAS) and autonomous obstacle-avoidance algorithms.",
                "Operational endurance of up to 48 hours for shallow-water and shelf surveillance.",
                "Enhances Indian Navy's seabed warfare capability against hostile foreign submersible reconnaissance."
            ],
            "static_gk_link": "DRDO established in 1958; Nuclear Triad completion via Arihant-class SSBNs; Strategic choke points: Strait of Malacca, Sunda Strait, Lombok Strait, Nine Degree Channel (Lakshadweep), Ten Degree Channel (Andaman & Nicobar).",
            "trap_warning": "AUVs operate autonomously via pre-programmed algorithms and on-board sensors; they do NOT require continuous tethered cable guidance like ROVs (Remotely Operated Vehicles).",
            "prelims_pointers": [
                "DRDO operates under the Department of Defence R&D, Ministry of Defence.",
                "Ten Degree Channel separates the Andaman Islands from the Nicobar Islands.",
                "INS Arighat is India’s second nuclear-powered ballistic missile submarine (SSBN)."
            ],
            "micro_quiz": {
                "question": "What is the primary difference between an Autonomous Underwater Vehicle (AUV) and a Remotely Operated Vehicle (ROV)?",
                "options": [
                    "AUVs are powered by nuclear reactors while ROVs use solar power.",
                    "AUVs operate autonomously without an active physical tether, whereas ROVs are controlled via a tethered umbilical cable.",
                    "AUVs can only travel in freshwater, whereas ROVs operate in marine environments.",
                    "AUVs are strictly civilian craft while ROVs are exclusively military."
                ],
                "correctIndex": 1,
                "explanation": "AUVs operate independently on pre-programmed instructions and internal batteries without tethering; ROVs require an umbilical cable connecting them to a surface vessel for control and power."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-ir",
            "published_date": "2026-09-18",
            "source": "Ministry of External Affairs & International Releases",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-6",
            "title": "International Relations — US Sanctions Act on Energy Buyers & Djibouti Joins Artemis Accords",
            "gs_paper": ["GS2"],
            "subject": "International Relations",
            "topic": "Global Geopolitics, Space Diplomacy & Sanctions",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "US Congress advanced the Lindsey Graham Sanctioning Act targeting major purchasers of Russian crude oil, while Djibouti became the 72nd nation (8th in Africa) to sign the NASA-led Artemis Accords for lunar exploration.",
            "why_in_news": "The legislative sanction maneuver creates potential secondary friction for Asian buyers of discounted crude, while the expansion of Artemis Accords reflects evolving international space governance.",
            "prelims_angle": "Secondary sanctions vs primary sanctions, Countering America’s Adversaries Through Sanctions Act (CAATSA), Artemis Accords principles (Outer Space Treaty 1967 consistency), and Bab-el-Mandeb chokepoint (Djibouti).",
            "highlights": [
                "US bill proposes secondary tariffs on nations importing significant Russian petroleum if diplomatic benchmarks are unmet.",
                "Djibouti's strategic position at the Bab-el-Mandeb strait makes its diplomatic alignments highly significant for maritime commerce.",
                "India signed the Artemis Accords in June 2023, committing to open-source scientific data sharing and peaceful exploration."
            ],
            "static_gk_link": "Outer Space Treaty 1967 (UN-COPUOS); Artemis Accords (non-binding multilateral framework based on 1967 treaty); Djibouti geography (Horn of Africa, Gulf of Aden, Red Sea); CAATSA Section 231 waiver mechanisms.",
            "trap_warning": "The Artemis Accords are NOT a formal UN treaty; they are bilateral political commitments between NASA/US and partner space agencies, grounded in the 1967 Outer Space Treaty.",
            "prelims_pointers": [
                "India joined the Artemis Accords as the 27th signatory in 2023.",
                "Djibouti borders Eritrea, Ethiopia, and Somalia, commanding the Bab-el-Mandeb Strait.",
                "Outer Space Treaty prohibits placing nuclear weapons or WMDs in Earth orbit or celestial bodies."
            ],
            "micro_quiz": {
                "question": "Consider the following statements regarding the Artemis Accords:\n1. The Artemis Accords are a legally binding United Nations treaty passed by the UN General Assembly.\n2. India is a signatory to the Artemis Accords.\nWhich of the statements given above is/are correct?",
                "options": [
                    "1 only",
                    "2 only",
                    "Both 1 and 2",
                    "Neither 1 nor 2"
                ],
                "correctIndex": 1,
                "explanation": "Statement 1 is incorrect: Artemis Accords are a non-binding set of multilateral principles led by the US/NASA, not a UN treaty. Statement 2 is correct: India signed the Artemis Accords in June 2023."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-agriculture",
            "published_date": "2026-09-18",
            "source": "Ministry of Agriculture & Farmers Welfare",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-7",
            "title": "Agriculture & Economy — India Disburses First Soil Carbon Credit Payments to Farmers",
            "gs_paper": ["GS3"],
            "subject": "Agriculture & Economy",
            "topic": "Regenerative Agriculture & Carbon Markets",
            "exam_relevance": ["UPSC", "TSPSC", "APPSC"],
            "summary": "In a pioneering move, over ₹2.9 crore was disbursed directly to 2,550 smallholder farmers in Punjab and Haryana as carbon credit payouts for adopting verifiable regenerative farming and zero-tillage practices.",
            "why_in_news": "Marks India's first successful commercial monetisation of agricultural carbon sequestration, providing an alternative revenue stream to stubble burning.",
            "prelims_angle": "Soil Organic Carbon (SOC), Direct Seeding of Rice (DSR), happy seeder technology, carbon credit verification protocols (Verra / Gold Standard), and Carbon Credit Trading Scheme (CCTS) notified under Energy Conservation Act 2022.",
            "highlights": [
                "Farmers earned between ₹3,000 to ₹15,000 per acre by sequestering soil carbon and cutting methane emissions.",
                "Practices rewarded: Direct Seeding of Rice (DSR), retaining paddy crop residue in situ, and biochar application.",
                "Verified using satellite synthetic aperture radar (SAR) and soil spectroscopic core testing."
            ],
            "static_gk_link": "Article 48A (Protection of environment); Energy Conservation (Amendment) Act 2022 (mandating domestic carbon credit market); Soil Health Card scheme (launched 2015, testing 12 parameters including Organic Carbon); Green Credit Programme (MoEFCC under LiFE mission).",
            "trap_warning": "Soil Organic Carbon is an indicator of soil fertility, not just carbon capture. Healthy soil should contain at least 0.5% to 0.75% organic carbon; many Indian agricultural soils currently average below 0.3%.",
            "prelims_pointers": [
                "Carbon Credit Trading Scheme (CCTS) is administered by the Bureau of Energy Efficiency (BEE).",
                "Direct Seeding of Rice reduces irrigation water requirement by up to 20-30% and curbs anaerobic methane.",
                "1 Carbon Credit = 1 metric ton of CO2 equivalent removed or prevented."
            ],
            "micro_quiz": {
                "question": "Consider the following Assertion (A) and Reason (R):\nAssertion (A): Direct Seeding of Rice (DSR) reduces atmospheric greenhouse gas emissions compared to traditional transplanted paddy.\nReason (R): DSR prevents prolonged water stagnation in fields, significantly curtailing anaerobic methanogenesis by soil bacteria.\nSelect the correct answer:",
                "options": [
                    "Both A and R are true, and R is the correct explanation of A",
                    "Both A and R are true, but R is NOT the correct explanation of A",
                    "A is true, but R is false",
                    "A is false, but R is true"
                ],
                "correctIndex": 0,
                "explanation": "Both A and R are correct: Traditional puddled transplanted rice creates anaerobic (oxygen-depleted) conditions where methanogenic bacteria produce methane. DSR avoids flooding, suppressing methane generation."
            },
            "is_active": True,
            "needs_review": False
        },
        {
            "id": "ca-20260918-states",
            "published_date": "2026-09-18",
            "source": "State Governments (Telangana, AP, Kerala)",
            "source_url": "https://tspolicehub.com/current-affairs/2026-09-18#section-8",
            "title": "States in the News — HYDRAA Lake Enforcement in Telangana & Kerala’s Driving License Reform",
            "gs_paper": ["GS2"],
            "subject": "States in the News",
            "topic": "Urban Governance & Road Safety Infrastructure",
            "exam_relevance": ["TSPSC", "APPSC", "UPSC"],
            "summary": "Telangana government fortified statutory rules for HYDRAA to safeguard Osmansagar and Himayatsagar catchment zones, while Kerala became the first state to mandate computerized Hazard Perception Tests (HPT) for driving licenses.",
            "why_in_news": "Demonstrates leading state-level institutional innovations in disaster risk reduction and urban transport administration.",
            "prelims_angle": "HYDRAA (Hyderabad Disaster Response and Asset Protection Agency), Full Tank Level (FTL) and buffer zones, Osmansagar/Himayatsagar (constructed after 1908 Musi floods on M. Visvesvaraya’s advice), and Brasilia Declaration on Road Safety.",
            "highlights": [
                "Telangana HYDRAA empowered across 2,000 sq km ORR zone to clear encroachments under Water Act 1974 and GHMC Act 1955.",
                "Osmansagar and Himayatsagar twin reservoirs were constructed on the Musi and Esi rivers following the catastrophic 1908 Hyderabad floods.",
                "Kerala Motor Vehicles Department introduced simulated Hazard Perception Testing to evaluate reaction time to road obstacles."
            ],
            "static_gk_link": "Telangana History: 1908 Musi Floods, Nizam Mir Mahboob Ali Khan and Mir Osman Ali Khan, Sir M. Visvesvaraya's flood control design; Article 21 (Right to Clean Environment, Subhash Kumar v. State of Bihar 1991); Motor Vehicles (Amendment) Act 2019.",
            "trap_warning": "Osmansagar is built on the Musi River, while Himayatsagar is built on the Esi River (a tributary of Musi). Both were engineered under Sir Mokshagundam Visvesvaraya.",
            "prelims_pointers": [
                "Full Tank Level (FTL) buffer zone in Telangana is typically 30 meters for major water bodies.",
                "Musi River originates in the Ananthagiri Hills of Vikarabad district, Telangana.",
                "Sir M. Visvesvaraya served as chief consulting engineer to the 7th Nizam for Hyderabad flood protection."
            ],
            "micro_quiz": {
                "question": "The historic Himayatsagar reservoir, frequently in the news regarding catchment area protection in Telangana, is built on which river?",
                "options": [
                    "Manjeera River",
                    "Esi River",
                    "Musi River",
                    "Kagna River"
                ],
                "correctIndex": 1,
                "explanation": "Himayatsagar is built on the Esi River, a tributary of the Musi River. Osmansagar (Gandipet) is built on the main Musi river."
            },
            "is_active": True,
            "needs_review": False
        }
    ]

    # Prepend the September 18 high-yield items
    final_items = sep18_items + [it for it in cleaned_items if it.get("published_date") != "2026-09-18"]

    with open(cache_file, "w", encoding="utf-8") as f:
        json.dump(final_items, f, indent=2, ensure_ascii=False)

    print(f"Successfully cleaned junk and saved {len(final_items)} high-yield items to {cache_file}!")

if __name__ == "__main__":
    main()
