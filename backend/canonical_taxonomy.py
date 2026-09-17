from __future__ import annotations

import re
from typing import Any


_GENERIC_LABELS = {"", "general", "unclassified", "miscellaneous", "basics", "mixed"}

# Topic names that unambiguously belong to a specific subject regardless of what subject the AI assigned.
# These override the raw subject field when a clear mismatch is detected.
_ALWAYS_LOGICAL_REASONING = frozenset({
    "seating arrangement", "blood relations", "puzzles & ranking", "series",
    "direction sense", "analogies", "coding-decoding", "statement & conclusion",
    "venn diagrams", "syllogisms", "syllogism", "synergisms", "input-output",
})
_ALWAYS_QUANTITATIVE = frozenset({
    "ratio and proportion", "data interpretation", "number system", "algebra & equations",
    "averages & mixtures", "percentages", "geometry & mensuration",
    "time, speed and distance", "statistics & probability", "profit and loss",
    "interest", "arithmetic", "time and work",
})
_ALWAYS_ENGLISH = frozenset({
    "para jumbles", "grammar & usage", "fill in the blanks", "vocabulary",
    "reading comprehension", "idioms & phrases", "one-word substitution",
    "sentence correction",
})
_ALWAYS_HISTORY = frozenset({
    "ancient history", "medieval history", "modern history", "indian national movement",
    "indus valley civilization", "mughal empire", "mauryan empire", "gupta empire",
    "vedic period", "buddhism", "jainism", "world history", "post-independence india",
    "social reform movements", "gandhian thought & movements",
})
_ALWAYS_SCIENCE = frozenset({
    "biology", "chemistry", "physics", "biotechnology", "space technology",
    "computer fundamentals", "information technology", "defence technology",
    "medical science", "inventions & discoveries", "nuclear technology",
    "programming basics", "operating systems",
    # "mechanics" and "optics" excluded — ambiguous in QA/aptitude context
})
_ALWAYS_POLITY = frozenset({
    "constitutional development", "fundamental rights", "parliament", "judiciary",
    "preamble", "elections & political parties", "local government", "president & executive",
    "emergency provisions", "criminal laws", "evidence act", "legal terminology",
    "legal definitions", "legal reforms", "electoral offences",
})
# These topics are always Current Affairs regardless of which subject the AI assigned
_ALWAYS_CURRENT_AFFAIRS = frozenset({
    "domestic affairs", "summits & conferences",
})

# First-class product buckets. These must survive generic rules below: a
# Telangana budget is still Telangana Economy, with State Budget as a child.
_STATE_TOPIC_SUBJECTS: dict[str, tuple[str, str]] = {
    "andhra pradesh history": ("History", "Andhra Pradesh History"),
    "andhra pradesh culture": ("History", "Andhra Pradesh Culture"),
    "andhra pradesh geography": ("Geography", "Andhra Pradesh Geography"),
    "andhra pradesh economy": ("Economy", "Andhra Pradesh Economy"),
    "andhra pradesh polity & governance": ("Polity", "Andhra Pradesh Polity & Governance"),
    "telangana history": ("History", "Telangana History"),
    "telangana culture": ("History", "Telangana Culture"),
    "telangana movement": ("History", "Telangana Movement"),
    "telangana geography": ("Geography", "Telangana Geography"),
    "telangana economy": ("Economy", "Telangana Economy"),
    "telangana polity & governance": ("Polity", "Telangana Polity & Governance"),
}

# Technical subject topic anchors — topics that unambiguously belong to a specific engineering/professional subject
_ALWAYS_ELECTRICAL = frozenset({
    "circuit theory & network analysis", "electrical machines", "power systems",
    "power electronics", "measurements & instrumentation",
    "electromagnetic theory", "high voltage engineering", "electrical materials & wiring",
})
_ALWAYS_MECHANICAL = frozenset({
    "thermodynamics & heat transfer", "strength of materials",
    "theory of machines & machine design", "manufacturing technology",
    "industrial engineering & management", "refrigeration & air conditioning",
    "engineering mechanics", "metrology & quality control",
})
_ALWAYS_CIVIL = frozenset({
    "structural engineering", "geotechnical engineering",
    "transportation engineering", "irrigation & water resources",
    "concrete technology", "estimating & costing", "surveying & mapping",
    "construction materials & technology",
})
_ALWAYS_ECE = frozenset({
    "electronic devices & circuits", "digital electronics & logic design",
    "communication systems", "signals & systems",
    "microprocessors & microcontrollers", "vlsi design", "antenna & wave propagation",
})
_ALWAYS_CSE = frozenset({
    "data structures & algorithms", "database management systems",
    "computer networks", "software engineering", "theory of computation",
    "computer architecture & organization", "compiler design",
    "artificial intelligence & machine learning",
})
_ALWAYS_AGRICULTURE = frozenset({
    "soil science & agronomy", "horticulture & floriculture",
    "plant pathology & entomology", "agricultural economics & marketing",
    "seed technology & genetics", "animal husbandry & veterinary science",
    "farm machinery & engineering", "agricultural extension", "post-harvest technology",
})
_ALWAYS_FORESTRY = frozenset({
    "forest management & policy", "silviculture", "forest botany & ecology",
    "wildlife management & conservation", "agroforestry & social forestry",
    "wood science & technology", "forest survey & mapping", "forest laws & administration",
})
_ALWAYS_COMMERCE = frozenset({
    "financial accounting", "cost & management accounting",
    "business law & company law", "auditing & assurance",
    "taxation (direct & indirect)", "capital markets & securities",
})
_ALWAYS_LAW = frozenset({
    "criminal law & procedure", "civil law & procedure",
    "contract & tort law", "property & transfer law",
    "family law & personal law", "administrative law",
    "international law", "labour & industrial law", "evidence law",
})
_ALWAYS_PUBLIC_ADMIN = frozenset({
    "administrative theory & thought", "organisational behaviour",
    "public policy & analysis", "budgeting & financial administration",
    "e-governance & digital services", "rural & urban administration",
    "development administration", "comparative public administration",
    "accountability & ethics",
})

# Known OCR/AI garbled topic names → correct canonical name
_TOPIC_NAME_FIXES: dict[str, str] = {
    "synergisms": "Syllogisms",
    "awards & records": "Awards & Honours",
}

POLITY_TOPIC_CONSOLIDATION: dict[str, str] = {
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
    "constitutional development": "Constitutional Development",
    "government of india act 1935": "Government of India Act 1935",
    "government orders": "Government Orders",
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

HISTORY_TOPIC_CONSOLIDATION: dict[str, str] = {
    "ancient history": "Ancient History",
    "ancient indian history": "Ancient History",
    "ancient india": "Ancient History",
    "indus valley civilization": "Ancient History",
    "vedic period": "Ancient History",
    "mauryan empire": "Ancient History",
    "gupta empire": "Ancient History",
    "buddhism": "Ancient History",
    "jainism": "Ancient History",
    "rivers": "Ancient History",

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

GEOGRAPHY_TOPIC_CONSOLIDATION: dict[str, str] = {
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
    "ratio and proportion": "Population, Urbanization & Demography",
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

ECONOMY_TOPIC_CONSOLIDATION: dict[str, str] = {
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

SCIENCE_TOPIC_CONSOLIDATION: dict[str, str] = {
    "physics": "Physics",
    "mechanics": "Mechanics",
    "optics": "Optics",
    "chemistry": "Chemistry",
    "series": "Chemistry",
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
}

ENVIRONMENT_TOPIC_CONSOLIDATION: dict[str, str] = {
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

GENERAL_AWARENESS_TOPIC_CONSOLIDATION: dict[str, str] = {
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
    "exam instructions": "Exam Instructions",
}

_INSTITUTIONAL_TOPIC_MAPS: dict[str, dict[str, str]] = {
    "Polity": POLITY_TOPIC_CONSOLIDATION,
    "History": HISTORY_TOPIC_CONSOLIDATION,
    "Geography": GEOGRAPHY_TOPIC_CONSOLIDATION,
    "Economy": ECONOMY_TOPIC_CONSOLIDATION,
    "Science & Technology": SCIENCE_TOPIC_CONSOLIDATION,
    "Environment": ENVIRONMENT_TOPIC_CONSOLIDATION,
    "General Awareness": GENERAL_AWARENESS_TOPIC_CONSOLIDATION,
}

_TOPIC_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(newton'?s laws?|laws? of motion|momentum|angular momentum|net force|applied force|balanced forces?|unbalanced forces?)\b", re.IGNORECASE), "Mechanics"),
    (re.compile(r"\b(inertia|friction|work done|work[- ]energy|kinetic energy|potential energy|conservation of energy|projectile|velocity|acceleration|displacement)\b", re.IGNORECASE), "Mechanics"),
    (re.compile(r"\b(telescope|microscope|lens|lenses|mirror|mirrors|convergent|divergent|convex|concave|optics|reflection of light|refraction of light|ray optics|light rays?)\b", re.IGNORECASE), "Optics"),
    (re.compile(r"\b(carrom(?: striker)?|coin pile|carrom coin)\b", re.IGNORECASE), "Mechanics"),
    (re.compile(r"\b(research methodology|research limitations?|research implications?|research abstract|research title|research recommendations?)\b", re.IGNORECASE), "Research Methodology"),
    (re.compile(r"\b(air pollution|water pollution|noise pollution|thermal pollution|plastic pollution|chemical pollution|mercury pollution|atmospheric pollution|ocean pollution|pollution control|pollution control boards?|pollution control acts?|pollution control devices?|pollution control initiatives|pollution control technologies|environmental pollution|pollutants?)\b", re.IGNORECASE), "Pollution"),
    (re.compile(r"\b(buddh(a|is|ism|ist|hist)s?)\b", re.IGNORECASE), "Buddhism"),
    (re.compile(r"\b(jain(a|ism|ist)?s?)\b", re.IGNORECASE), "Jainism"),
    (re.compile(r"\b(gandhi|gandhian|mahatma gandhi|non-cooperation|civil disobedience|quit india)\b", re.IGNORECASE), "Gandhian Thought & Movements"),
    (re.compile(r"\b(telangana movement|formation of telangana|statehood movement)\b", re.IGNORECASE), "Telangana Movement"),
    (re.compile(r"\b(telangana history|social history of telangana|history of telangana|ancient and medieval history of telangana)\b", re.IGNORECASE), "Telangana History"),
    (re.compile(r"\b(telangana culture|arts and crafts|literary institutions|tribal culture|cultural aspects)\b", re.IGNORECASE), "Telangana Culture"),
    (re.compile(r"\b(maurya|ashoka|chandragupta maurya)\b", re.IGNORECASE), "Mauryan Empire"),
    (re.compile(r"\b(mughal|akbar|jahangir|shah jahan|aurangzeb)\b", re.IGNORECASE), "Mughal Empire"),
    (re.compile(r"\b(gupta)\b", re.IGNORECASE), "Gupta Empire"),
    (re.compile(r"\b(vedic|rig ved|sam ved|yajur ved|atharva ved)\b", re.IGNORECASE), "Vedic Period"),
    (re.compile(r"\b(indus\s+valley|indus\s+civili[sz]ation|harappa|harappan)\b", re.IGNORECASE), "Indus Valley Civilization"),
    (re.compile(r"\b(tribal welfare|tribal sub-?plan|tribal development schemes?|tribal welfare schemes?)\b", re.IGNORECASE), "Tribal Welfare & Development"),
    (re.compile(r"\b(tribal communities|tribes of india|tribal societies in india|tribal culture|tribal practices|tribal marriage customs|scheduled tribes population|scheduled tribes and their regions|tribal communities of india)\b", re.IGNORECASE), "Tribal Communities"),
    (re.compile(r"\b(scheduled castes and scheduled tribes act|scheduled castes and tribes act|sc/st act)\b", re.IGNORECASE), "SC/ST Protection Law"),
    (re.compile(r"\b(scheduled castes and tribes|scheduled castes|scheduled tribes|national commission for scheduled castes|national commission for scheduled tribes|declaration of scheduled tribes|commissions? for scheduled tribes|scheduled tribes committees?)\b", re.IGNORECASE), "Scheduled Castes & Scheduled Tribes"),
    (re.compile(r"\b(caste system|social stratification|social structure and castes|caste movements?|caste-based organizations?|madiga reservation porata samithi|socio-economic and caste census)\b", re.IGNORECASE), "Caste & Social Stratification"),
    (re.compile(r"\b(social reforms?|social reform movements?|social reformers?)\b", re.IGNORECASE), "Social Reform Movements"),
    (re.compile(r"\b(constitution\w*|constituent assembly)\b", re.IGNORECASE), "Constitutional Development"),
    (re.compile(r"\b(fundamental rights|article 14|article 19|article 21|article 32)\b", re.IGNORECASE), "Fundamental Rights"),
    (re.compile(r"\b(directive principles|dpsp)\b", re.IGNORECASE), "Directive Principles of State Policy"),
    (re.compile(r"\b(fundamental duties)\b", re.IGNORECASE), "Fundamental Duties"),
    (re.compile(r"\b(parliament|lok sabha|rajya sabha)\b", re.IGNORECASE), "Parliament"),
    (re.compile(r"\b(judiciary|supreme court|high court|judicial review)\b", re.IGNORECASE), "Judiciary"),
    (re.compile(r"\b(preamble)\b", re.IGNORECASE), "Preamble"),
    (re.compile(r"\b(bharatiya nyaya sanhita|bharatiya nagarik suraksha sanhita|bharatiya sakshya adhiniyam|criminal laws?|criminal procedure|evidence act|legal terminology|legal definitions|legal reforms|electoral offences?)\b", re.IGNORECASE), "Criminal Laws"),
    (re.compile(r"\b(monsoon|rainfall)\b", re.IGNORECASE), "Monsoon & Rainfall"),
    (re.compile(r"\b(river|tributary|basin)\b", re.IGNORECASE), "Rivers"),
    (re.compile(r"\b(soil)\b", re.IGNORECASE), "Soils"),
    (re.compile(r"\b(climate change|global warming|greenhouse)\b", re.IGNORECASE), "Climate Change"),
    (re.compile(r"\b(biodiversity|iucn|red list|endangered|wildlife)\b", re.IGNORECASE), "Biodiversity & Conservation"),
    (re.compile(r"\b(ecology|ecosystem|food chain|food web)\b", re.IGNORECASE), "Ecology"),
    (re.compile(r"\b(inflation|cpi|wpi)\b", re.IGNORECASE), "Inflation"),
    (re.compile(r"\b(gdp|gnp|national income)\b", re.IGNORECASE), "National Income"),
    (re.compile(r"\b(budget|fiscal deficit|revenue deficit)\b", re.IGNORECASE), "Budget & Fiscal Policy"),
    (re.compile(r"\b(monetary policy|repo rate|reverse repo|crr|slr)\b", re.IGNORECASE), "Monetary Policy"),
    (re.compile(r"\b(industr(y|ies)|industrial corridors?|industrial policy|industrial production|industrial development|manufacturing|sez|special economic zone|msme|maharatna|navratna|miniratna|psus?|public sector undertaking)\b", re.IGNORECASE), "Industries & Industrial Policy"),
    (re.compile(r"\b(telangana budget|state budgets?)\b", re.IGNORECASE), "State Budget & Economy"),
    (re.compile(r"\b(telangana schemes?|government schemes?|state policies?|policy)\b", re.IGNORECASE), "Government Schemes & Policies"),
    (re.compile(r"\b(seating arrangement|circular arrangement|linear arrangement|square arrangement)\b", re.IGNORECASE), "Seating Arrangement"),
    (re.compile(r"\b(blood relation|family tree)\b", re.IGNORECASE), "Blood Relations"),
    (re.compile(r"\b(syllogisms?|synergism)\b", re.IGNORECASE), "Syllogisms"),
    (re.compile(r"\b(coding|decoding)\b", re.IGNORECASE), "Coding-Decoding"),
    (re.compile(r"(?<!reactivity\s)(?<!electrochemical\s)\b(series)\b", re.IGNORECASE), "Series"),
    (re.compile(r"\b(direction sense|direction)\b", re.IGNORECASE), "Direction Sense"),
    (re.compile(r"\b(time,? speed|distance|relative speed|boats? and streams?)\b", re.IGNORECASE), "Time, Speed and Distance"),
    (re.compile(r"\b(time and work|work and wages|pipes and cisterns)\b", re.IGNORECASE), "Time and Work"),
    (re.compile(r"\b(profit|loss|discount|marked price)\b", re.IGNORECASE), "Profit and Loss"),
    (re.compile(r"\b(simple interest|compound interest)\b", re.IGNORECASE), "Interest"),
    (re.compile(r"\b(percentage)\b", re.IGNORECASE), "Percentages"),
    (re.compile(r"(?<!sex\s)(?<!dependency\s)\b(ratio|proportion|partnership)\b", re.IGNORECASE), "Ratio and Proportion"),
]

_SUBJECT_RULES: list[tuple[re.Pattern[str], str]] = [
    # Science & Technology rules FIRST (before Geography, to catch "Geography | Space Technology")
    (re.compile(r"\b(space technology|space missions?|isro|nasa|chandrayaan|mangalyaan|gaganyaan|pslv|gslv|rocket launch|satellite launch|space station|space exploration)\b", re.IGNORECASE), "Science & Technology"),
    (re.compile(r"\b(emerging technologies|scientists? and their contributions|biotechnology|information technology|computer|software|hardware|programming)\b", re.IGNORECASE), "Science & Technology"),
    # Physics / optics → Science & Technology (not "General Science")
    (re.compile(r"\b(newton'?s laws?|laws? of motion|momentum|angular momentum|inertia|friction|acceleration|velocity|displacement|projectile|work done|kinetic energy|potential energy|conservation of energy|carrom|telescope|microscope|lens|lenses|mirror|mirrors|convergent|divergent|convex|concave|optics)\b", re.IGNORECASE), "Science & Technology"),
    (re.compile(r"\b(indus\s+valley|indus\s+civili[sz]ation|harappa|harappan|vedic|maurya|mauryan|gupta|mughal|mughals|buddh\w*|jain\w*|gandhi\w*|telangana movement|social reform|temples? and architecture|historical places|history of telangana|telangana history|festivals? of telangana|art and culture)\b", re.IGNORECASE), "History"),
    (re.compile(r"\b(tribal communities|tribal welfare|tribes of india|caste system|social stratification|social issues|vulnerable sections|transgender community issues)\b", re.IGNORECASE), "Social Issues"),
    (re.compile(r"\b(economy of telangana|telangana economy|indian economy|economics|industr(y|ies)|industrial|msme|trade and commerce|trade policy|trade deficit|trade balance|trade war|gdp|inflation|budget|fiscal|monetary|policy resolution)\b", re.IGNORECASE), "Economy"),
    (re.compile(r"\b(climate|rainfall|river|tributary|soil|geography|agro-climatic|range|locations?)\b", re.IGNORECASE), "Geography"),
    (re.compile(r"\b(biodiversity|ecosystem|pollution|wildlife|environment|industrial disasters?)\b", re.IGNORECASE), "Environment"),
    (re.compile(r"\b(constitution|fundamental rights|directive principles|judiciary|parliament|preamble|bharatiya nyaya sanhita|bharatiya nagarik suraksha sanhita|bharatiya sakshya adhiniyam|criminal laws?|criminal procedure|evidence act|legal terminology|legal definitions|legal reforms|electoral offences?)\b", re.IGNORECASE), "Polity"),
    (re.compile(r"\b(government schemes?|state policies?|public policy|welfare schemes?)\b", re.IGNORECASE), "Polity"),
    (re.compile(r"\b(nato|united nations|un|world bank|imf|wto|international organizations?|foreign policy|bilateral relations|multilateral)\b", re.IGNORECASE), "Current Affairs"),
    (re.compile(r"\b(sports awards?|awards and honors?|books and authors?|languages of india|transport systems?|defence forces|military ranks|research institutions)\b", re.IGNORECASE), "General Awareness"),
    (re.compile(r"\b(research methodology|research limitations?|research implications?|research abstract|research title|research recommendations?)\b", re.IGNORECASE), "General Awareness"),
]

_GENERIC_SUBTOPIC_BITS = (
    "introduction", "basics", "overview", "concept", "facts", "features",
    "principles", "provisions", "causes", "effects", "impact", "classification",
    "types", "examples", "applications", "important terms", "miscellaneous",
)

_INDUSTRY_PATTERN = re.compile(
    r"\b(industry|industries|industrial|industrial corridors?|industrial polic(y|ies)|industrial production|industrial development|manufacturing|sez|special economic zone|msme|maharatna|navratna|miniratna|psus?|public sector undertaking)\b",
    re.IGNORECASE,
)
_INDUS_HISTORY_PATTERN = re.compile(
    r"\b(indus valley|harappan civilization|harappan culture|indus civilization)\b",
    re.IGNORECASE,
)
_POLITY_RESCUE_PATTERN = re.compile(
    r"\b(government of india act|reorganisation act|reorganization act|state reorganisation|state reorganization|"
    r"concurrent list|union list|state list|ordinance|fundamental rights|judgment|judgements|court|judiciary|"
    r"parliament|waqf|workmen'?s compensation act|forest rights act|manual scavengers|transgender persons|"
    r"disabilities act|government orders?|g\.o\.|go 610|committees? and commissions?|union territories|"
    r"religious laws?/acts?|social legislation|legal principles|rights of persons with disabilities|"
    r"official secrets act|right to information act|migrant workmen|personal data protection|laws and acts|"
    r"acts and laws|acts and reforms|law enforcement initiatives|national security laws|criminal laws?|"
    r"evidence act|electoral offences?|state formation|state reorganization acts?)\b",
    re.IGNORECASE,
)
_CRIMINAL_LAW_PATTERN = re.compile(
    r"\b(bharatiya nyaya sanhita|bharatiya nagarik suraksha sanhita|bharatiya sakshya adhiniyam|"
    r"criminal laws?|criminal procedure|evidence act|legal terminology|legal definitions|legal reforms|"
    r"electoral offences?)\b",
    re.IGNORECASE,
)


def clean_bucket_label(value: Any, fallback: str) -> str:
    raw = str(value or "").strip()
    if raw.lower() in _GENERIC_LABELS:
        return fallback
    return raw or fallback


def normalize_loose_label(value: Any) -> str:
    normalized = str(value or "").strip()
    if not normalized:
        return ""
    normalized = re.sub(r"\s+", " ", normalized)
    normalized = re.sub(r"\s*\([^)]*\)\s*", " ", normalized)
    normalized = re.sub(r"\btelangana state specific\b", "Telangana Specific", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bstate specific\b", "State Specific", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\btelangana culture and history\b", "Telangana History", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bhistory of telangana\b", "Telangana History", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\btelangana specific\b", "Telangana Specific", normalized, flags=re.IGNORECASE)
    state_aliases = {
        r"^ap history$": "Andhra Pradesh History",
        r"^andhra history$": "Andhra Pradesh History",
        r"^ap culture$": "Andhra Pradesh Culture",
        r"^andhra culture$": "Andhra Pradesh Culture",
        r"^ap geography$": "Andhra Pradesh Geography",
        r"^andhra geography$": "Andhra Pradesh Geography",
        r"^ap economy$": "Andhra Pradesh Economy",
        r"^andhra economy$": "Andhra Pradesh Economy",
        r"^ap polity$": "Andhra Pradesh Polity & Governance",
        r"^andhra pradesh polity$": "Andhra Pradesh Polity & Governance",
        r"^telangana polity$": "Telangana Polity & Governance",
    }
    for pattern, replacement in state_aliases.items():
        normalized = re.sub(pattern, replacement, normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bcurrent affairs and events\b", "Current Affairs", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bscheduled castes and tribes\b", "Scheduled Castes & Scheduled Tribes", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bscheduled castes and scheduled tribes\b", "Scheduled Castes & Scheduled Tribes", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\btribes of india\b", "Tribal Communities", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\btribal societies in india\b", "Tribal Communities", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\btribal communities\b", "Tribal Communities", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"^\s*caste movements and organizations\s*$", "Caste Movements", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"^\s*social reformers\s*$", "Social Reform Movements", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"^\s*social reforms?\s*$", "Social Reform Movements", normalized, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", normalized).strip()


def canonical_subject_family(subject: Any, topic: Any, subtopic: Any) -> str:
    clean_subject = normalize_loose_label(clean_bucket_label(subject, "General Knowledge"))
    clean_topic = normalize_loose_label(clean_bucket_label(topic, "General"))
    clean_subtopic = normalize_loose_label(clean_bucket_label(subtopic, clean_topic))

    # Topic-based subject overrides — topic name unambiguously signals the right subject
    topic_lc = clean_topic.lower()
    state_topic = _STATE_TOPIC_SUBJECTS.get(topic_lc)
    if state_topic:
        return state_topic[0]
    if topic_lc in _ALWAYS_CURRENT_AFFAIRS and clean_subject not in {"Current Affairs"}:
        return "Current Affairs"
    if topic_lc in _ALWAYS_LOGICAL_REASONING:
        return "Logical Reasoning"
    if topic_lc in _ALWAYS_QUANTITATIVE:
        return "Quantitative Aptitude"
    if topic_lc in _ALWAYS_ENGLISH:
        return "English Language"
    if topic_lc in _ALWAYS_HISTORY and clean_subject not in {"History"}:
        return "History"
    if topic_lc in _ALWAYS_SCIENCE and clean_subject not in {"Science & Technology"}:
        return "Science & Technology"
    if topic_lc in _ALWAYS_POLITY and clean_subject not in {"Polity"}:
        return "Polity"

    # Technical subject overrides — only correct mislabelling WITHIN the technical domain.
    # Rule: only fires when AI already assigned a technical subject — never reclassifies a GS subject.
    # This prevents GS questions about physics/thermodynamics/law from being pulled into engineering buckets.
    _TECHNICAL_SUBJECTS = {
        "electrical engineering", "mechanical engineering", "civil engineering",
        "electronics & communication engineering", "computer science & engineering",
        "chemical engineering", "agriculture", "forestry",
        "commerce & accountancy", "law", "public administration",
    }
    if clean_subject.lower() in _TECHNICAL_SUBJECTS:
        if topic_lc in _ALWAYS_ELECTRICAL:
            return "Electrical Engineering"
        if topic_lc in _ALWAYS_MECHANICAL:
            return "Mechanical Engineering"
        if topic_lc in _ALWAYS_CIVIL:
            return "Civil Engineering"
        if topic_lc in _ALWAYS_ECE:
            return "Electronics & Communication Engineering"
        if topic_lc in _ALWAYS_CSE:
            return "Computer Science & Engineering"
        if topic_lc in _ALWAYS_AGRICULTURE:
            return "Agriculture"
        if topic_lc in _ALWAYS_FORESTRY:
            return "Forestry"
        if topic_lc in _ALWAYS_COMMERCE:
            return "Commerce & Accountancy"
        if topic_lc in _ALWAYS_LAW:
            return "Law"
        if topic_lc in _ALWAYS_PUBLIC_ADMIN:
            return "Public Administration"

    rescue_text = f"{clean_topic} {clean_subtopic}"
    rescue_text_lc = rescue_text.lower()
    if re.search(r"\b(reactivity series|reactive metal|chemical reactivity)\b", rescue_text_lc):
        return "Science & Technology"
    if re.search(r"\b(sex ratio|census|population sex ratio)\b", rescue_text_lc) and clean_subject in {"Quantitative Aptitude", "General Knowledge", "General Awareness"}:
        return "Geography"
    if clean_subject in {"Science & Technology", "History", "Economy"} and topic_lc in _ALWAYS_POLITY:
        return "Polity"

    if _CRIMINAL_LAW_PATTERN.search(rescue_text) or _POLITY_RESCUE_PATTERN.search(rescue_text):
        return "Polity"

    if _INDUSTRY_PATTERN.search(clean_subtopic) and not _INDUS_HISTORY_PATTERN.search(clean_subtopic):
        return "Economy"

    # Subjects with well-defined canonical topic sets don't need regex reclassification.
    # Topic-based overrides above still fire when a topic clearly belongs elsewhere.
    _STABLE_SUBJECTS = {
        "History", "Current Affairs", "English Language", "Logical Reasoning",
        "Quantitative Aptitude", "Polity", "Science & Technology", "Environment",
    }
    if clean_subject in _STABLE_SUBJECTS:
        return clean_subject

    combined = f"{clean_subject} {clean_topic} {clean_subtopic}"
    for pattern, label in _SUBJECT_RULES:
        if pattern.search(combined):
            return label
    if clean_subject in {"Telangana Specific", "Telangana History", "Telangana Culture"}:
        return "History"
    if clean_subject in {"General Knowledge", "General", "Unclassified"}:
        return "General Awareness"
    # Geography mis-tagged as space → belongs in Science & Technology
    if clean_subject == "Geography" and re.search(r"\bspace|isro|nasa|satellite|rocket|chandrayaan|mangalyaan|gaganyaan\b", f"{clean_topic} {clean_subtopic}", re.IGNORECASE):
        return "Science & Technology"
    # Legacy subject remaps
    if clean_subject == "General Science":
        return "Science & Technology"
    if clean_subject in {"Post-Independence India", "Medieval History", "Ancient History", "Modern History", "World History"}:
        return "History"
    if clean_subject in {"Computer Knowledge", "Computer Science"}:
        return "Science & Technology"
    if clean_subject == "International Relations":
        return "Current Affairs"
    if clean_subject == "Mathematics":
        return "Quantitative Aptitude"
    if clean_subject == "Art & Culture":
        return "History"
    return clean_subject or "General Awareness"


def canonical_topic_family(subject: Any, topic: Any, subtopic: Any) -> str:
    clean_topic = normalize_loose_label(clean_bucket_label(topic, "General"))
    clean_subtopic = normalize_loose_label(clean_bucket_label(subtopic, clean_topic))
    clean_subject = normalize_loose_label(clean_bucket_label(subject, "General Awareness"))

    # Fix known OCR/AI garbled topic names before any other processing
    if clean_topic.lower() in _TOPIC_NAME_FIXES:
        return _TOPIC_NAME_FIXES[clean_topic.lower()]

    combined = f"{clean_subject} {clean_topic} {clean_subtopic}"

    # Preserve state identity before generic budget/river/industry/culture rules.
    state_topic = _STATE_TOPIC_SUBJECTS.get(clean_topic.lower())
    if state_topic:
        return state_topic[1]
    subtopic_state_topic = _STATE_TOPIC_SUBJECTS.get(clean_subtopic.lower())
    if subtopic_state_topic and subtopic_state_topic[0] == clean_subject:
        return subtopic_state_topic[1]

    if _INDUSTRY_PATTERN.search(clean_subtopic) and not _INDUS_HISTORY_PATTERN.search(clean_subtopic):
        return "Industries & Industrial Policy"

    # Space Technology always belongs under Science & Technology regardless of subject
    if re.search(r"\bspace (technology|mission|exploration|research)|isro|nasa|chandrayaan|mangalyaan|gaganyaan|pslv|gslv|satellite launch|space station\b", combined, re.IGNORECASE):
        return "Space Technology"

    rescue_text = f"{clean_topic} {clean_subtopic}"
    if clean_subject == "Polity" and (_CRIMINAL_LAW_PATTERN.search(rescue_text) or _POLITY_RESCUE_PATTERN.search(rescue_text)):
        if _CRIMINAL_LAW_PATTERN.search(rescue_text):
            return "Criminal Laws"
        if re.search(r"\bgovernment of india act\b", rescue_text, re.IGNORECASE):
            return "Government of India Act 1935"
        if re.search(r"\bgovernment orders?\b", rescue_text, re.IGNORECASE):
            return "Government Orders"

    if re.search(r"\bnewton'?s laws?|laws? of motion|momentum|angular momentum|net force|applied force|balanced forces?|unbalanced forces?|inertia|friction|acceleration|velocity|displacement|projectile|work done|kinetic energy|potential energy|conservation of energy|carrom(?: striker)?|coin pile|carrom coin\b", combined, re.IGNORECASE):
        return "Mechanics"
    if re.search(r"\btelescope|microscope|lens|lenses|mirror|mirrors|convergent|divergent|convex|concave|optics|reflection of light|refraction of light|ray optics|light rays?\b", combined, re.IGNORECASE):
        return "Optics"

    # Chemistry / metal reactivity series override
    if clean_subject == "Science & Technology" and re.search(r"\b(reactivity series|reactive metal|chemical reactivity)\b", combined, re.IGNORECASE):
        return "Chemistry"
    # Census / demography sex ratio override
    if clean_subject == "Geography" and re.search(r"\b(sex ratio|census|population sex ratio)\b", combined, re.IGNORECASE):
        return "Population, Urbanization & Demography"

    # Specific institutional topic preserves (e.g. Panchayati Raj, Judiciary, Ancient History)
    if clean_subject in _INSTITUTIONAL_TOPIC_MAPS and clean_topic.lower() in _INSTITUTIONAL_TOPIC_MAPS[clean_subject]:
        if clean_topic.lower() not in {"parliament", "general"}:
            return _INSTITUTIONAL_TOPIC_MAPS[clean_subject][clean_topic.lower()]

    for pattern, label in _TOPIC_RULES:
        if pattern.search(combined):
            if clean_subject in _INSTITUTIONAL_TOPIC_MAPS:
                return _INSTITUTIONAL_TOPIC_MAPS[clean_subject].get(label.lower(), label)
            return label

    if clean_subject == "International Relations" and re.search(r"\bnato|united nations|world bank|imf|wto|international organizations?\b", combined, re.IGNORECASE):
        return "International Organizations"
    if clean_subject == "General Awareness" and re.search(r"\bawards?|books?|authors?|languages?|sports|defence|transport|research institutions?\b", combined, re.IGNORECASE):
        if clean_subject in _INSTITUTIONAL_TOPIC_MAPS:
            return _INSTITUTIONAL_TOPIC_MAPS[clean_subject].get(clean_topic.lower(), clean_topic)
        return clean_topic
    if clean_subject == "Environment" and "pollution" in combined.lower():
        return "Environmental Pollution & Degradation"
    if clean_topic == "Telangana Specific":
        if clean_subject == "History":
            if re.search(r"\bculture|festival|dance|art|literary|tribal culture\b", combined, re.IGNORECASE):
                return "Telangana Culture"
            if re.search(r"\bmovement\b", combined, re.IGNORECASE):
                return "Telangana Movement"
            return "Telangana History"
        if clean_subject == "Economy":
            if re.search(r"\bscheme|policy\b", combined, re.IGNORECASE):
                return "Government Schemes & Policies"
            return "Telangana Economy"
        if clean_subject == "Geography":
            return "Telangana Geography"
        if clean_subject == "Polity":
            return "Telangana Polity & Governance"
    if clean_subject == "History" and re.search(r"\btelangana|hyderabad\b", combined, re.IGNORECASE):
        if re.search(r"\bmovement\b", combined, re.IGNORECASE):
            return "Telangana Movement"
        if re.search(r"\bculture|festival|dance|art|literary|tribal culture\b", combined, re.IGNORECASE):
            return "Telangana Culture"
        return "Telangana History"
    if clean_subject == "Economy" and re.search(r"\btelangana\b", combined, re.IGNORECASE):
        if re.search(r"\bscheme|policy\b", combined, re.IGNORECASE):
            return "Government Schemes & Policies"
        return "Telangana Economy"

    topic_lc = clean_topic.lower()
    subtopic_lc = clean_subtopic.lower()
    candidate = clean_topic
    if subtopic_lc == topic_lc:
        candidate = clean_topic
    elif subtopic_lc.startswith(topic_lc) or topic_lc.startswith(subtopic_lc):
        candidate = clean_topic
    elif any(bit in subtopic_lc for bit in _GENERIC_SUBTOPIC_BITS):
        candidate = clean_topic
    else:
        candidate = clean_topic or "General"

    if clean_subject in _INSTITUTIONAL_TOPIC_MAPS:
        return _INSTITUTIONAL_TOPIC_MAPS[clean_subject].get(candidate.lower(), candidate)
    return candidate or "General"


def canonical_subtopic_family(topic_family: Any, subtopic: Any) -> str:
    clean_topic_family = normalize_loose_label(clean_bucket_label(topic_family, "General"))
    clean_subtopic = normalize_loose_label(clean_bucket_label(subtopic, clean_topic_family))
    if not clean_subtopic:
        return clean_topic_family
    combined = f"{clean_topic_family} {clean_subtopic}"
    if clean_topic_family == "Mechanics":
        if re.search(r"\bsecond law of motion|newton'?s second law\b", combined, re.IGNORECASE):
            return "Newton's Laws of Motion"
        if re.search(r"\bnewton'?s laws?|laws? of motion\b", combined, re.IGNORECASE):
            return "Newton's Laws of Motion"
        if re.search(r"\bmomentum|angular momentum\b", combined, re.IGNORECASE):
            return "Momentum"
        if re.search(r"\binertia|carrom|coin pile\b", combined, re.IGNORECASE):
            return "Inertia"
        if re.search(r"\bfriction\b", combined, re.IGNORECASE):
            return "Friction"
    if clean_topic_family == "Optics":
        if re.search(r"\btelescope|astronomical telescope\b", combined, re.IGNORECASE):
            return "Optical Instruments"
        if re.search(r"\blens|lenses|convergent|divergent|convex|concave\b", combined, re.IGNORECASE):
            return "Lenses"
    if clean_subtopic.lower() == clean_topic_family.lower():
        return clean_topic_family
    return clean_subtopic


def derive_canonical_taxonomy(subject: Any, topic: Any, subtopic: Any) -> dict[str, str]:
    raw_subject = normalize_loose_label(clean_bucket_label(subject, "General Knowledge"))
    raw_topic = normalize_loose_label(clean_bucket_label(topic, "General"))
    raw_subtopic = normalize_loose_label(clean_bucket_label(subtopic, raw_topic))
    canonical_subject = canonical_subject_family(raw_subject, raw_topic, raw_subtopic)
    canonical_topic = canonical_topic_family(canonical_subject, raw_topic, raw_subtopic)
    canonical_subtopic = canonical_subtopic_family(canonical_topic, raw_subtopic)
    return {
        "canonical_subject": canonical_subject,
        "canonical_topic_family": canonical_topic,
        "canonical_subtopic_family": canonical_subtopic,
    }


def apply_canonical_taxonomy(row: dict[str, Any]) -> dict[str, Any]:
    raw_subject = row.get("subject")
    raw_topic = row.get("topic")
    raw_subtopic = row.get("subtopic")
    canonical = derive_canonical_taxonomy(raw_subject, raw_topic, raw_subtopic)
    updated = dict(row)
    updated.setdefault("raw_subject", raw_subject)
    updated.setdefault("raw_topic", raw_topic)
    updated.setdefault("raw_subtopic", raw_subtopic)
    updated.update(canonical)
    updated["subject"] = canonical["canonical_subject"]
    updated["topic"] = canonical["canonical_topic_family"]
    updated["subtopic"] = canonical["canonical_subtopic_family"]
    return updated
