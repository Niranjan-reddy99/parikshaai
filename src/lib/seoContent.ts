import { PREMIUM_PLANS } from './pricing';
import type { PublicLandingPath } from './seoRoutes';

export interface SeoSyllabusSection {
  title: string;
  items: string[];
}

export interface SeoFeature {
  title: string;
  desc: string;
}

export interface SeoFaq {
  q: string;
  a: string;
}

export interface SeoRelatedLink {
  title: string;
  href: string;
  description: string;
}

export interface SeoPageContent {
  path: PublicLandingPath;
  badge: string;
  h1: string;
  directAnswer: string;
  ctaPrimaryText: string;
  ctaPrimaryHref: string;
  ctaSecondaryText: string;
  ctaSecondaryHref: string;
  highlights: { title: string; desc: string }[];
  tableTitle: string;
  tableHeaders: string[];
  tableRows: string[][];
  syllabusTitle: string;
  syllabusSections: SeoSyllabusSection[];
  featuresTitle: string;
  features: SeoFeature[];
  faqs: SeoFaq[];
  relatedLinks: SeoRelatedLink[];
}

const p6 = PREMIUM_PLANS.half_yearly.price;
const p12 = PREMIUM_PLANS.yearly.price;

export const SEO_PAGE_CONTENT: Record<PublicLandingPath, SeoPageContent> = {
  '/': {
    path: '/',
    badge: 'Official PYQ Practice · AI Explanations · Pattern Intelligence',
    h1: 'Practice Real Exam Papers. Know Exactly What to Revise Next.',
    directAnswer:
      'ParikshaGPT is an AI-powered previous year question (PYQ) practice platform for UPSC Civil Services, APPSC, TSPSC, APSLPRB, and TSLPRB aspirants. We turn official examination booklets into timed test simulations, topic-wise practice modules, AI-explained solutions, and pattern-based mistake analytics.',
    ctaPrimaryText: 'Start with a Free Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Explore Pricing Plans',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: '100% Official Papers', desc: 'Directly sourced from published commission booklets with final official answer keys. Zero filler MCQs.' },
      { title: 'Timed Exam Simulation', desc: 'Real exam countdown, official negative marking, and instant scoring to simulate test hall conditions.' },
      { title: 'Pattern Intelligence', desc: 'Every question is tagged by structural frame, examiner trap, and cognitive skill needed to solve it.' },
      { title: 'Cross-Commission Access', desc: 'Prepare for UPSC and State PSC exams seamlessly under a single, unified practice platform.' },
    ],
    tableTitle: 'Live Commission & Exam Coverage Overview',
    tableHeaders: ['Commission', 'Category', 'Live Exams Covered', 'Practice Modes Available'],
    tableRows: [
      ['UPSC', 'Civil Services & Defence', 'CSE Prelims GS Paper 1, CDS GS, CAPF GS, NDA GS', 'Timed Exam & Topic Practice'],
      ['APPSC', 'Andhra Pradesh State PSC', 'Group 1 Screening, Group 2 GS, AEE General Studies', 'Timed Exam & Topic Practice'],
      ['TSPSC', 'Telangana State PSC', 'Group 1 Prelims, Group 2 GS, DAO, AEE General Studies', 'Timed Exam & Topic Practice'],
      ['APSLPRB', 'Andhra Pradesh Police', 'Police SI Prelims & Mains (GS & Arithmetic/Reasoning)', 'Timed Exam & Topic Practice'],
      ['TSLPRB', 'Telangana Police', 'Police SI Prelims & Mains (GS & Arithmetic/Reasoning)', 'Timed Exam & Topic Practice'],
    ],
    syllabusTitle: 'Comprehensive Multi-Subject Practice Coverage',
    syllabusSections: [
      {
        title: 'Core General Studies',
        items: [
          'Indian Polity & Constitution (Preamble, Fundamental Rights, Parliament, Judiciary)',
          'History of India & National Movement (Ancient, Medieval, Modern & Culture)',
          'Physical & Human Geography (Geomorphology, Climate, River Basins, Resources)',
          'Indian Economy & Public Finance (Fiscal Policy, Banking, Inflation, Growth)',
          'General Science & Technology (Everyday Physics, Chemistry, Biology, Space & Defence)',
          'Environment & Ecology (Biodiversity, Protected Areas, Climate Protocols)',
        ],
      },
      {
        title: 'State Specific & Police Papers',
        items: [
          'Telangana Movement, State Policies, Culture & Literature',
          'Andhra Pradesh Reorganisation Act 2014, State History & Economy',
          'Arithmetic, Number Systems, Commercial Mathematics & Mensuration',
          'Logical Reasoning, Analytical Ability, Data Interpretation & Coding',
          'Current Affairs: National, International & Regional Developments',
        ],
      },
    ],
    featuresTitle: 'Why Serious Aspirants Practice on ParikshaGPT',
    features: [
      { title: 'Zero Filler or Fake MCQs', desc: 'Every question has appeared in an actual competitive examination. No generic filler or AI-hallucinated questions.' },
      { title: 'Option-by-Option AI Explanations', desc: 'Clear reasoning for each choice, explaining why the correct answer holds and why distractors are traps.' },
      { title: 'Attempt History & Weak-Area Tracking', desc: 'Saved test sessions highlight subject and topic weaknesses so mocks translate into targeted revision.' },
      { title: 'Free Paper for Every Commission', desc: 'Test any commission with a complete official paper before deciding whether to unlock Premium.' },
    ],
    faqs: [
      {
        q: 'What exams does ParikshaGPT cover?',
        a: 'ParikshaGPT covers UPSC (CSE Prelims GS, CDS, CAPF, NDA), APPSC (Group 1 Prelims, Group 2 GS, AEE), TSPSC (Group 1 Prelims, Group 2 GS, DAO, AEE), APSLPRB (Police SI), and TSLPRB (Police SI). Additional verified papers are added regularly.',
      },
      {
        q: 'Are the questions on ParikshaGPT official or AI-generated?',
        a: 'Every question is 100% official, extracted directly from published commission booklets and matched to final answer keys. AI is exclusively used for generating explanations, identifying traps, and classifying cognitive skills.',
      },
      {
        q: 'What is Pattern Intelligence and why does it matter?',
        a: 'Pattern Intelligence tags each question with its structural frame (e.g. statement-based, assertion-reason), examiner trap (e.g. extreme qualifiers, negative wording), and cognitive skill required. This trains you to recognize question traps rather than memorizing isolated answers.',
      },
      {
        q: 'How much does ParikshaGPT cost?',
        a: `ParikshaGPT has a free plan with 1 free paper per commission and up to 100 bookmarks, plus one free Premium day after your first 10 answers. Premium costs ${p6} for 6 months or ${p12} for 12 months, paid once with no auto-renewal. There are no per-exam fees; all live and future papers are included.`,
      },
      {
        q: 'Can I simulate actual exam hall conditions?',
        a: 'Yes. Timed Exam Mode enforces real paper duration, deducts official negative marking (e.g. 1/3rd for UPSC/APPSC), locks answers upon submission, and provides immediate score analytics.',
      },
      {
        q: 'Do I need a credit card or debit card to start the free trial?',
        a: 'No payment details or cards are required. Simply sign in with Google to start practicing free verified papers immediately.',
      },
      {
        q: 'Can I review my mistakes and revisit wrong questions?',
        a: 'Yes. Your attempt history records all answered, incorrect, and skipped questions. You can filter by incorrect answers to analyze explanations anytime before your next mock.',
      },
    ],
    relatedLinks: [
      { title: 'UPSC CSE Prelims PYQ Practice', href: '/upsc-pyq', description: 'Practice official UPSC Civil Services GS Paper 1 questions with AI-powered trap detection.' },
      { title: 'APPSC Group 1 & 2 PYQ Practice', href: '/appsc-pyq', description: 'Practice verified APPSC screening tests and General Studies papers with AP state GK.' },
      { title: 'TSPSC Group 1 & 2 PYQ Practice', href: '/tspsc-pyq', description: 'Solve official TSPSC past papers with dedicated Telangana Movement and policy coverage.' },
      { title: 'Police Sub-Inspector SI Papers', href: '/police-si-pyq', description: 'Practice APSLPRB & TSLPRB Police SI prelims and mains questions with math solutions.' },
      { title: 'Free NCERT Revision Notes', href: '/study-material', description: 'Download master handbooks for Biology, Physics, Chemistry, and PIB Current Affairs.' },
    ],
  },

  '/upsc-pyq': {
    path: '/upsc-pyq',
    badge: 'UPSC CSE Prelims · CDS · CAPF · NDA · Official PYQ Practice',
    h1: 'UPSC Prelims Previous Year Questions (PYQ) with Answers and AI Explanations',
    directAnswer:
      'Master the Union Public Service Commission (UPSC) Civil Services Preliminary Examination with official previous year questions from CSE GS Paper 1, CDS, CAPF, and NDA. ParikshaGPT provides authentic exam simulation, negative marking analysis, statement-trap detection, and comprehensive AI explanations for every question.',
    ctaPrimaryText: 'Practice Free UPSC Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'View UPSC Pricing',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: 'Official UPSC CSE Papers', desc: 'Directly sourced from official UPSC booklets with final revised answer keys.' },
      { title: 'Timed 2-Hour Exam Simulation', desc: '100 questions, 200 marks, with 1/3rd negative marking (-0.66) to test real exam pace.' },
      { title: 'Statement-Trap Detection', desc: 'Identify extreme qualifiers ("only", "all", "drastically") and multi-statement traps.' },
      { title: 'Subject & Theme Breakdown', desc: 'Filter by Polity, Modern History, Economy, Environment, Geography, and Science.' },
    ],
    tableTitle: 'UPSC Civil Services Prelims (GS Paper I) Exam Pattern',
    tableHeaders: ['Component', 'Details / Specifications'],
    tableRows: [
      ['Exam Conducting Body', 'Union Public Service Commission (UPSC)'],
      ['Paper Name', 'Civil Services Preliminary Examination — General Studies (Paper I)'],
      ['Total Number of Questions', '100 Multiple Choice Questions (MCQs)'],
      ['Total Marks', '200 Marks (2 marks per correct answer)'],
      ['Duration', '2 Hours (120 Minutes)'],
      ['Negative Marking', '1/3rd of allotted marks (-0.66 marks per incorrect answer)'],
      ['Paper Nature', 'Merit-ranking (determines cutoff for Civil Services Mains Examination)'],
      ['Additional UPSC Papers in Bank', 'Combined Defence Services (CDS) GS, CAPF (AC) Paper 1, NDA General Ability'],
    ],
    syllabusTitle: 'UPSC Prelims General Studies Syllabus Breakdown',
    syllabusSections: [
      {
        title: 'Indian Polity & Governance',
        items: [
          'Preamble, Fundamental Rights, DPSP, & Fundamental Duties',
          'Parliament, State Legislatures, Union & State Executive',
          'Supreme Court, High Courts, Judicial Review, & Constitutional Bodies',
          'Panchayati Raj, Municipalities, & Public Policy Rights Issues',
        ],
      },
      {
        title: 'History of India & National Movement',
        items: [
          'Ancient India (Indus Valley, Vedic Age, Buddhism, Jainism, Mauryas, Guptas)',
          'Medieval India (Delhi Sultanate, Mughals, Vijayanagara Empire, Bhakti/Sufi)',
          'Modern Indian History & Freedom Struggle (1857 Revolt to 1947 Independence)',
          'Indian Art, Architecture, Literature, & Cultural Heritage',
        ],
      },
      {
        title: 'Geography (Indian & World)',
        items: [
          'Physical Geography: Geomorphology, Climatology, Oceanography',
          'Indian Geography: River Basins, Monsoons, Soils, Natural Vegetation',
          'Economic & Human Geography: Agriculture, Mineral Resources, Demographics',
        ],
      },
      {
        title: 'Economy & Sustainable Development',
        items: [
          'Macroeconomics, National Income, Fiscal & Monetary Policies',
          'Banking Structure, Inflation Management, RBI Regulations, & Financial Markets',
          'Poverty Alleviation, Inclusive Growth, & Social Sector Schemes',
          'External Sector, Balance of Payments, Forex, & International Trade',
        ],
      },
      {
        title: 'Environment, Ecology & Science',
        items: [
          'Biodiversity Conservation, National Parks, Wildlife Sanctuaries, Ramsar Sites',
          'Climate Change, Global Warming Conventions, Protocols, & Renewable Energy',
          'General Science & Emerging Tech (Biotechnology, Space Missions, Defence, AI)',
        ],
      },
    ],
    featuresTitle: 'How ParikshaGPT Improves Your UPSC Prelims Score',
    features: [
      { title: 'Statement-Trap Detection', desc: 'UPSC questions often test multi-statement elimination. We tag traps like inverted chronologies, subtle negations, and absolute qualifiers.' },
      { title: 'Pacing & Time Discipline', desc: 'Practice 100 questions in 120 minutes with time-per-question analytics to eliminate exam hall panic.' },
      { title: 'Option-Level Explanations', desc: 'Understand why incorrect options fail, reinforcing conceptual clarity across related syllabus topics.' },
    ],
    faqs: [
      {
        q: 'Why is practicing UPSC PYQs essential for Prelims?',
        a: 'UPSC frequently revisits core themes, concepts, and phrasing structures. Practicing official PYQs trains you to spot statement traps, hone elimination techniques, and allocate time effectively.',
      },
      {
        q: 'Does ParikshaGPT use official UPSC answer keys?',
        a: 'Yes. All questions and answers are calibrated against final official answer keys released by UPSC following completion of the exam cycle.',
      },
      {
        q: 'How does negative marking work in UPSC exam mode?',
        a: 'In timed exam mode, each correct answer earns +2.0 marks, while incorrect answers receive a 1/3rd penalty (-0.66 marks), replicating official Prelims scoring.',
      },
      {
        q: 'Can I practice questions by topic or only full papers?',
        a: 'You can attempt full chronological exam papers (e.g., 2023, 2022, 2021) or filter questions by specific subjects like Indian Polity, Modern History, or Environment.',
      },
      {
        q: 'What is the advantage of Pattern Intelligence for UPSC?',
        a: 'It categorizes each question by cognitive demand and trap mechanism, teaching you how to evaluate assertion-reason, pair-matching, and statement-based questions.',
      },
      {
        q: 'Are CDS and CAPF questions relevant for Civil Services Prelims?',
        a: 'Yes. CDS and CAPF papers are set by UPSC with identical academic standards and frequently test overlapping General Studies concepts.',
      },
      {
        q: 'Is there a free UPSC paper available to practice?',
        a: 'Yes. You can attempt a complete official UPSC paper for free with zero payment details required.',
      },
    ],
    relatedLinks: [
      { title: 'APPSC Group 1 & 2 PYQ Practice', href: '/appsc-pyq', description: 'Preparing for state civil services? Practice official APPSC screening and General Studies papers.' },
      { title: 'TSPSC Group 1 & 2 PYQ Practice', href: '/tspsc-pyq', description: 'Preparing for Telangana civil services? Practice official TSPSC Group 1 and 2 past papers.' },
      { title: 'Police Sub-Inspector SI Papers', href: '/police-si-pyq', description: 'Practice police recruitment General Studies and mental ability papers.' },
      { title: 'Free Science & PIB Notes', href: '/study-material', description: 'High-yield visual NCERT revision handbooks to boost your Prelims General Studies score.' },
    ],
  },

  '/appsc-pyq': {
    path: '/appsc-pyq',
    badge: 'APPSC Group 1 · Group 2 · AEE · Official PYQ Practice',
    h1: 'APPSC Group 1, Group 2 & AEE Previous Year Question Papers with Answers',
    directAnswer:
      'Prepare for Andhra Pradesh Public Service Commission (APPSC) competitive examinations including Group 1 Services Screening Test, Group 2 Services General Studies, and Assistant Executive Engineers (AEE). ParikshaGPT offers verified APPSC previous year question papers with timed test simulation, Andhra Pradesh state-specific topic analysis, and AI-powered explanations.',
    ctaPrimaryText: 'Practice Free APPSC Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'View APPSC Plans',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: 'Group 1, Group 2 & AEE Papers', desc: 'Verified official question papers from published APPSC examination booklets.' },
      { title: '1/3rd Negative Marking', desc: 'Simulates official APPSC negative marking (-0.33) for accurate score benchmarking.' },
      { title: 'Andhra Pradesh State Syllabus', desc: 'Focused coverage of AP Reorganisation Act 2014, state history, and state economy.' },
      { title: 'Official English Medium Papers', desc: 'All questions, options, and AI explanations are strictly in English, matching official English papers.' },
    ],
    tableTitle: 'APPSC Examination Pattern & Scheme of Assessment',
    tableHeaders: ['Examination', 'Paper Details', 'Questions', 'Total Marks', 'Duration', 'Negative Marking'],
    tableRows: [
      ['APPSC Group 1 Screening Test', 'General Studies & Mental Ability', '120 / 150 MCQs', '120 / 150 Marks', '120 / 150 Mins', '1/3rd (-0.33 marks)'],
      ['APPSC Group 2 Preliminary / Paper 1', 'General Studies & Mental Ability', '150 MCQs', '150 Marks', '150 Mins', '1/3rd (-0.33 marks)'],
      ['APPSC AEE (Engineering Services)', 'Paper 1: General Studies & Mental Ability', '150 MCQs', '150 Marks', '150 Mins', '1/3rd (-0.33 marks)'],
    ],
    syllabusTitle: 'APPSC General Studies & Mental Ability Syllabus Breakdown',
    syllabusSections: [
      {
        title: 'Andhra Pradesh Specific Topics',
        items: [
          'History and Culture of Andhra Pradesh (Satavahanas, Ikshvakus, Eastern Chalukyas, Vijayanagara, Modern AP)',
          'Bifurcation of Andhra Pradesh and Administrative Challenges (AP Reorganisation Act 2014)',
          'Socio-Economic Survey, Welfare Schemes, & State Budget of Andhra Pradesh',
          'Geography, River Systems (Godavari, Krishna, Penna), & Natural Resources of AP',
        ],
      },
      {
        title: 'General Studies Core',
        items: [
          'Current Affairs: National, International, and Andhra Pradesh Regional Events',
          'General Science, Information Technology, and Contemporary Scientific Discoveries',
          'Indian History, National Movement, and Socio-Cultural Evolutions',
          'Indian Constitution, Polity, Governance, and Public Administration',
          'Indian Economy, Planning, Rural Development, and Financial Inclusions',
          'Disaster Management, Environmental Ecology, and Sustainable Development',
        ],
      },
      {
        title: 'Mental Ability & Analytical Reasoning',
        items: [
          'Logical Reasoning, Analytical Ability, and Data Interpretation',
          'Basic Numeracy, Percentages, Averages, Ratios, and Data Sufficiency',
        ],
      },
    ],
    featuresTitle: 'Why APPSC Aspirants Choose ParikshaGPT',
    features: [
      { title: 'AP Reorganisation Act Mastery', desc: 'Practice specific questions on provisions, schedules, and institutional divisions under the AP Reorganisation Act 2014.' },
      { title: 'State GK vs Central GS Analytics', desc: 'Isolate whether you lose marks in Andhra Pradesh state history or national General Studies.' },
      { title: 'Timed Test Endurance', desc: 'Simulate 120 or 150-minute test conditions to ensure you complete every question comfortably.' },
    ],
    faqs: [
      {
        q: 'Which APPSC exams are currently available on ParikshaGPT?',
        a: 'The platform covers APPSC Group 1 Screening Test, Group 2 General Studies, and AEE General Studies question papers.',
      },
      {
        q: 'Does ParikshaGPT deduct negative marks for APPSC papers?',
        a: 'Yes. APPSC applies 1/3rd negative marking (-0.33 per incorrect answer), which is faithfully calculated in our timed exam mode.',
      },
      {
        q: 'Are APPSC questions and explanations available in Telugu?',
        a: 'No. All question papers, mock tests, and AI explanations on ParikshaGPT are strictly in English. We cover the official English versions of APPSC question papers.',
      },
      {
        q: 'How are AP Reorganisation Act questions explained?',
        a: 'Explanations cite specific sections, schedules, and provisions of the AP Reorganisation Act 2014 for legal clarity.',
      },
      {
        q: 'Can I attempt previous Group 1 prelims papers in one sitting?',
        a: 'Yes. The full 120/150-minute exam simulation lets you test pacing, accuracy, and endurance before exam day.',
      },
      {
        q: 'Are answer keys matched to final APPSC revised keys?',
        a: 'Yes. All answers are verified against official final keys published by APPSC following objection scrutiny.',
      },
      {
        q: 'Is there a free APPSC test available?',
        a: 'Yes. You can attempt a complete verified APPSC paper for free with no payment required.',
      },
    ],
    relatedLinks: [
      { title: 'TSPSC Group 1 & 2 PYQ Practice', href: '/tspsc-pyq', description: 'Writing TSPSC as well? Practice official Telangana PSC papers and compare question formats.' },
      { title: 'UPSC CSE Prelims PYQ Practice', href: '/upsc-pyq', description: 'Strengthen core General Studies with official UPSC Civil Services past questions.' },
      { title: 'AP Police SI PYQ Papers', href: '/police-si-pyq', description: 'Practice Andhra Pradesh Police Sub-Inspector past papers with arithmetic shortcuts.' },
      { title: 'Free Science & PIB Notes', href: '/study-material', description: 'Download visual revision handbooks for APPSC General Studies revision.' },
    ],
  },

  '/tspsc-pyq': {
    path: '/tspsc-pyq',
    badge: 'TSPSC Group 1 · Group 2 · DAO · AEE · Official PYQ Practice',
    h1: 'TSPSC Group 1, Group 2 & DAO Previous Year Question Papers with Answers',
    directAnswer:
      'Crack Telangana State Public Service Commission (TSPSC) recruitment examinations with official previous year question papers. ParikshaGPT provides comprehensive practice for TSPSC Group 1 Prelims, Group 2 Paper 1, Divisional Accounts Officer (DAO), and AEE General Studies with dedicated coverage of the Telangana Movement, state policies, culture, and timed mock simulation.',
    ctaPrimaryText: 'Practice Free TSPSC Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'View TSPSC Plans',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: 'Group 1, Group 2, DAO & AEE', desc: 'Verified official papers from published TSPSC question booklets.' },
      { title: 'Telangana Movement Specialization', desc: 'Dedicated focus on Telangana history, culture, movement phases, and state policies.' },
      { title: '150-Question Timed Simulation', desc: 'Full 150-question, 150-minute exam simulation with comprehensive score breakdown.' },
      { title: 'Weak-Area Diagnostics', desc: 'Track accuracy separately across state topics, national GS, and mental ability.' },
    ],
    tableTitle: 'TSPSC Examination Pattern & Scheme of Assessment',
    tableHeaders: ['Examination', 'Paper Details', 'Questions', 'Total Marks', 'Duration', 'Negative Marking'],
    tableRows: [
      ['TSPSC Group 1 Preliminary Test', 'General Studies & Mental Ability', '150 MCQs', '150 Marks', '150 Mins (2.5 hrs)', '0 or per notification'],
      ['TSPSC Group 2 (Paper I)', 'General Studies & General Abilities', '150 MCQs', '150 Marks', '150 Mins (2.5 hrs)', 'As per notification'],
      ['TSPSC DAO (Divisional Accounts Officer)', 'Paper I: General Studies & Abilities', '150 MCQs', '150 Marks', '150 Mins (2.5 hrs)', 'As per notification'],
      ['TSPSC AEE (Engineering Services)', 'Paper I: General Studies & Abilities', '150 MCQs', '150 Marks', '150 Mins (2.5 hrs)', 'As per notification'],
    ],
    syllabusTitle: 'TSPSC General Studies & Mental Ability Syllabus Breakdown',
    syllabusSections: [
      {
        title: 'Telangana State Specific Sections',
        items: [
          'Society, Culture, Heritage, Arts & Literature of Telangana',
          'Policies and Flagship Schemes of Telangana State',
          'Telangana Movement & Statehood Formation (1948-2014, Gentlemen Agreement, Mulki Rules, 1969 agitation)',
          'Geography and Economy of Telangana State (Agriculture, Irrigation, Industries)',
        ],
      },
      {
        title: 'General Studies Core',
        items: [
          'Current Affairs: Regional, National, and International',
          'International Relations and Events',
          'General Science in Everyday Life and Environmental Issues',
          'Indian Constitution, Polity, and Federal Governance',
          'Economic and Social Development of India',
          'History and Cultural Heritage of India',
        ],
      },
      {
        title: 'General Abilities & Reasoning',
        items: [
          'Logical Reasoning, Analytical Ability, and Data Interpretation',
          'Basic English (Class 10 Standard)',
        ],
      },
    ],
    featuresTitle: 'Why TSPSC Aspirants Rely on ParikshaGPT',
    features: [
      { title: 'Deep Telangana Movement Insights', desc: 'Explanations detail key agreements, historical committees (Fazal Ali, Girglani, Srikrishna), and pivotal milestones.' },
      { title: '150-Question Endurance Testing', desc: 'Master pacing for 150 questions in 150 minutes to eliminate time pressure during the actual exam.' },
      { title: 'Attempt History & Trend Review', desc: 'Review wrong answers with AI explanations to turn mistake patterns into revision strengths.' },
    ],
    faqs: [
      {
        q: 'Which TSPSC exams are covered on ParikshaGPT?',
        a: 'We cover TSPSC Group 1 Preliminary Test, Group 2 Paper 1, Divisional Accounts Officer (DAO), and AEE General Studies question papers.',
      },
      {
        q: 'Does the question bank cover the Telangana Movement in detail?',
        a: 'Yes. The question bank thoroughly covers the historic phases of the Telangana Movement, agreements, policies, and cultural heritage.',
      },
      {
        q: 'Are TSPSC questions and explanations available in Telugu?',
        a: 'No. All question papers, mock tests, and AI explanations on ParikshaGPT are strictly in English. We cover the official English versions of TSPSC question papers.',
      },
      {
        q: 'Are question keys verified with TSPSC final keys?',
        a: 'Yes. Every question is verified against final master answer keys published by TSPSC after resolving candidate objections.',
      },
      {
        q: 'How does timed mode help for TSPSC Group 1?',
        a: 'Attempting 150 questions in 150 minutes requires strict 1-minute-per-question pacing. Timed exam mode conditions you to maintain speed and focus.',
      },
      {
        q: 'Can I review my past attempts on TSPSC papers?',
        a: 'Yes. Your dashboard preserves full attempt histories, showing scores, time spent per section, and detailed option reviews.',
      },
      {
        q: 'Is negative marking simulated for TSPSC exams?',
        a: 'Yes. Marking rules are calibrated based on official commission guidelines for each specific exam.',
      },
      {
        q: 'Can I attempt a free TSPSC test paper?',
        a: 'Yes. You can start practicing official TSPSC papers for free without entering payment details.',
      },
      {
        q: 'Are TSPSC questions and explanations available in Telugu?',
        a: 'No. All question papers, mock tests, and AI explanations on ParikshaGPT are strictly in English. We cover the official English versions of TSPSC question papers.',
      },
    ],
    relatedLinks: [
      { title: 'APPSC Group 1 & 2 PYQ Practice', href: '/appsc-pyq', description: 'Writing APPSC as well? Practice official Andhra Pradesh PSC papers.' },
      { title: 'UPSC CSE Prelims PYQ Practice', href: '/upsc-pyq', description: 'Practice official UPSC Civil Services General Studies Paper 1 questions.' },
      { title: 'TS Police SI Previous Papers', href: '/police-si-pyq', description: 'Practice Telangana Police Sub-Inspector past papers with step-by-step arithmetic solutions.' },
      { title: 'Free Study Material Handbooks', href: '/study-material', description: 'Download visual revision handbooks for TSPSC General Studies.' },
    ],
  },

  '/police-si-pyq': {
    path: '/police-si-pyq',
    badge: 'APSLPRB · TSLPRB · Police SI Prelims & Mains · Official PYQ Practice',
    h1: 'Telangana & AP Police SI Previous Year Question Papers (TSLPRB & APSLPRB)',
    directAnswer:
      'Ace the Andhra Pradesh (APSLPRB) and Telangana (TSLPRB) Police Sub-Inspector (SCT SI Civil / AR / APSP / TSSP) recruitment exams. ParikshaGPT provides authentic previous year question papers for both Preliminary and Final Written Examinations (Mains), covering Arithmetic, Reasoning, and General Studies with timed test simulation and step-by-step AI solutions.',
    ctaPrimaryText: 'Practice Free Police SI Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'View SI Plans',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: 'APSLPRB & TSLPRB Coverage', desc: 'Verified papers for both Andhra Pradesh and Telangana Police recruitment boards.' },
      { title: 'Prelims & Mains Papers', desc: 'Covers Arithmetic, Reasoning, and General Studies papers for both exam stages.' },
      { title: 'Step-by-Step Aptitude Solutions', desc: 'Step-by-step mathematical derivations and shortcuts for speed in calculations.' },
      { title: '3-Hour Timed Exam Simulation', desc: 'Replicates authentic 180-minute hall conditions with negative marking penalties.' },
    ],
    tableTitle: 'AP & TS Police Sub-Inspector (SI) Exam Pattern Overview',
    tableHeaders: ['Recruitment Board', 'Exam Stage', 'Paper Details', 'Questions', 'Marks', 'Duration'],
    tableRows: [
      ['APSLPRB (AP Police)', 'Preliminary Written Test', 'Paper I: Arithmetic & Reasoning', '100 MCQs', '100 Marks', '3 Hours (180 mins)'],
      ['APSLPRB (AP Police)', 'Preliminary Written Test', 'Paper II: General Studies', '100 MCQs', '100 Marks', '3 Hours (180 mins)'],
      ['TSLPRB (TS Police)', 'Preliminary Written Test', 'Arithmetic, Reasoning & General Studies', '200 MCQs', '200 Marks', '3 Hours (180 mins)'],
      ['APSLPRB / TSLPRB', 'Final Written Exam (Mains)', 'Objective GS and Arithmetic/Mental Ability', '100-200 MCQs', '100-200 Marks', '3 Hours per paper'],
    ],
    syllabusTitle: 'Police Sub-Inspector Syllabus & Subject Structure',
    syllabusSections: [
      {
        title: 'Arithmetic & Test of Reasoning',
        items: [
          'Number Systems, HCF & LCM, Ratio & Proportion, Averages, Percentages',
          'Profit & Loss, Simple & Compound Interest, Work & Time, Distance & Speed',
          'Data Interpretation, Tables, Graphs, and Sequence Analysis',
          'Verbal & Non-Verbal Reasoning, Coding-Decoding, Blood Relations, Syllogisms, Clocks & Calendars',
        ],
      },
      {
        title: 'General Studies & Policing Awareness',
        items: [
          'General Science: Physics, Chemistry, Biology in daily life and technological advances',
          'Current Affairs: National & International events with state significance',
          'History of India: Modern Indian History, Freedom Struggle, and State Heritage',
          'Geography of India: Physical, Economic, and Regional Geography',
          'Indian Polity & Constitution, Police Administration, Human Rights basics',
          'Telangana / Andhra Pradesh State History, Culture, and Economy',
        ],
      },
    ],
    featuresTitle: 'Why Police SI Aspirants Prepare on ParikshaGPT',
    features: [
      { title: 'Step-by-Step Numerical Shortcuts', desc: 'Learn conceptual formulas and calculation tricks to solve quantitative questions within 45 seconds.' },
      { title: '180-Minute Exam Hall Conditioning', desc: 'Build mental stamina for long 3-hour shifts with authentic countdown clocks and negative marking.' },
      { title: 'Dual Board Advantage', desc: 'Practice overlapping topics across APSLPRB and TSLPRB to ensure zero surprises in your exam.' },
    ],
    faqs: [
      {
        q: 'Which police recruitment boards are covered on ParikshaGPT?',
        a: 'We cover both APSLPRB (Andhra Pradesh State Level Police Recruitment Board) and TSLPRB (Telangana State Level Police Recruitment Board).',
      },
      {
        q: 'Are both Prelims and Mains SI question papers included?',
        a: 'Yes. The question bank includes verified papers from both the Preliminary Written Test and Final Written Examination (Mains).',
      },
      {
        q: 'Does ParikshaGPT provide step-by-step arithmetic solutions?',
        a: 'Yes. Every quantitative aptitude question features step-by-step derivations, formulas, and shortcut methods.',
      },
      {
        q: 'Are Police SI questions and explanations available in Telugu?',
        a: 'No. All Police SI question papers, test simulations, and AI explanations on ParikshaGPT are strictly in English.',
      },
      {
        q: 'How does timed mode help for the SI exam?',
        a: 'The SI exam demands solving 100 to 200 questions within 180 minutes. Timed mode trains you to maintain speed while avoiding negative-marking traps.',
      },
      {
        q: 'Are answer keys verified from official police board sources?',
        a: 'Yes. All keys are verified against the final master answer keys published by APSLPRB and TSLPRB.',
      },
      {
        q: 'Can I practice on a smartphone?',
        a: 'Yes. The platform is responsive and mobile-optimized, allowing seamless practice on phones anytime, anywhere.',
      },
      {
        q: 'Is there a free SI practice paper available?',
        a: 'Yes. You can attempt a free official Police SI paper immediately without entering payment details.',
      },
    ],
    relatedLinks: [
      { title: 'APPSC Group 1 & 2 PYQ Practice', href: '/appsc-pyq', description: 'Practice APPSC General Studies screening papers for broader GS preparation.' },
      { title: 'TSPSC Group 1 & 2 PYQ Practice', href: '/tspsc-pyq', description: 'Practice TSPSC General Studies & Mental Ability papers.' },
      { title: 'UPSC CSE Prelims PYQ Practice', href: '/upsc-pyq', description: 'Solve UPSC Prelims questions to master high-difficulty GS concepts.' },
      { title: 'Free Science Study Notes', href: '/study-material', description: 'Download free Biology, Physics, and Chemistry revision notes for SI exams.' },
    ],
  },

  '/pricing': {
    path: '/pricing',
    badge: `Launch Price · ${p6} for 6 Months · ${p12} for 12 Months · Pay Once`,
    h1: 'ParikshaGPT Pricing Plans — Transparent, Affordable PYQ Practice',
    directAnswer:
      `ParikshaGPT has a free plan with no payment details required, and one free Premium day after your first 10 answers. Premium costs ${p6} for 6 months or ${p12} for 12 months, paid once with no auto-renewal. Premium includes all live and future verified papers across UPSC, APPSC, TSPSC, APSLPRB, and TSLPRB with unlimited AI explanations and saved attempts.`,
    ctaPrimaryText: 'Start Free Trial',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Explore Verified Exams',
    ctaSecondaryHref: '/exams',
    highlights: [
      { title: 'Free Trial Always Available', desc: '1 free paper per commission, 100 bookmarks, zero payment card required.' },
      { title: 'One Free Premium Day', desc: 'After your first 10 answers and a quick SMS check of your mobile number, open every paper for 24 hours, once per account and number, with no payment.' },
      { title: 'All Commissions Included', desc: 'UPSC, APPSC, TSPSC, APSLPRB, and TSLPRB under one single subscription.' },
      { title: 'Zero Hidden Fees', desc: 'Every future paper added during your subscription is included at zero extra cost.' },
    ],
    tableTitle: 'ParikshaGPT Plan Comparison',
    tableHeaders: ['Feature', 'Free Trial Plan', `6 Months Premium (${p6})`, `12 Months Premium (${p12})`],
    tableRows: [
      ['Price', '₹0 (Free Forever)', `${p6} (one-time payment)`, `${p12} (one-time payment)`],
      ['Validity Period', 'Unlimited', '6 Months', '12 Months'],
      ['Verified Paper Access', '1 Free Paper per Commission', 'All Live Papers across All Commissions', 'All Live Papers across All Commissions'],
      ['Timed Exam Mode', 'Included on free papers', 'Unlimited on all papers', 'Unlimited on all papers'],
      ['AI Explanations & Traps', 'Sample / Limited', 'Unlimited on all questions', 'Unlimited on all questions'],
      ['Saved Attempt History', 'Basic', 'Full Attempt History & Score Trends', 'Full Attempt History & Score Trends'],
      ['Bookmarks Capacity', 'Up to 100 Bookmarks', 'Unlimited Bookmarks', 'Unlimited Bookmarks'],
      ['Future Papers Included', 'No', 'Yes — Free automatic updates', 'Yes — Free automatic updates'],
      ['Payment Methods', 'No card needed', 'UPI, Cards, Net Banking (Razorpay)', 'UPI, Cards, Net Banking (Razorpay)'],
    ],
    syllabusTitle: 'What Your Subscription Unlocks Across All Boards',
    syllabusSections: [
      {
        title: 'Full Paper Library',
        items: [
          'All UPSC CSE Prelims, CDS, CAPF, and NDA papers',
          'All APPSC Group 1, Group 2, and AEE papers',
          'All TSPSC Group 1, Group 2, DAO, and AEE papers',
          'All APSLPRB and TSLPRB Police Sub-Inspector papers',
        ],
      },
      {
        title: 'Advanced Exam Engine',
        items: [
          'Exam mode countdown timer matching official durations',
          'Realistic negative marking algorithms (-0.33, -0.66, etc.)',
          'Pattern Intelligence tags: Question Frame, Examiner Trap, Cognitive Skill',
          'Persistent attempt logs to review mistakes anytime',
        ],
      },
    ],
    featuresTitle: 'Why Our Pricing Is Different',
    features: [
      { title: 'Single Subscription for All Commissions', desc: 'No separate fees for UPSC, APPSC, or TSPSC. One plan gives you unconditional access to the entire question bank.' },
      { title: 'Immediate Digital Activation', desc: 'Secure payment via UPI (PhonePe, Google Pay, Paytm), debit/credit cards, or net banking with instant access.' },
      { title: 'Zero Advertising or Clutter', desc: 'Distraction-free environment built exclusively for serious aspirants who want to maximize their revision efficiency.' },
    ],
    faqs: [
      {
        q: 'Is there a truly free plan available?',
        a: 'Yes. ParikshaGPT lets you practice one free verified official paper per commission and save up to 100 bookmarks without requiring any payment information.',
      },
      {
        q: 'Can I try Premium before paying?',
        a: 'Yes. After your first 10 answers you can turn on one free Premium day: every paper, mock test and explanation for 24 hours, once per account, with no payment.',
      },
      {
        q: 'Does Premium renew automatically?',
        a: `No. You pay once: ${p6} for 6 months or ${p12} for 12 months. We never charge you again on our own.`,
      },
      {
        q: 'Will I be charged when new papers or commissions are added?',
        a: 'Never. Your subscription grants complete access to every new official paper added to the platform during your active term.',
      },
      {
        q: 'What payment options do you support?',
        a: 'Payments are handled securely via Razorpay. We support UPI (Google Pay, PhonePe, Paytm, BHIM), all major Debit/Credit Cards, and Net Banking.',
      },
      {
        q: 'Can I switch from the 6-month plan to the 12-month plan?',
        a: 'Yes. You can upgrade or extend your plan from your profile dashboard at any time.',
      },
      {
        q: 'Does the plan renew automatically?',
        a: 'No unexpected renewals. You have complete control and can manually renew when your subscription period concludes.',
      },
      {
        q: 'Who can I contact if I have a payment query?',
        a: 'Write to support@parikshagpt.in with your registered email and payment ID for prompt assistance within 24 hours.',
      },
    ],
    relatedLinks: [
      { title: 'Explore All Verified Exams', href: '/exams', description: 'Browse the complete directory of live question papers across all commissions.' },
      { title: 'Free UPSC Paper Practice', href: '/upsc-pyq', description: 'Attempt a full verified UPSC Prelims GS paper at no cost.' },
      { title: 'Free APPSC Paper Practice', href: '/appsc-pyq', description: 'Attempt a full verified APPSC Group paper at no cost.' },
      { title: 'Free TSPSC Paper Practice', href: '/tspsc-pyq', description: 'Attempt a full verified TSPSC Group paper at no cost.' },
    ],
  },

  '/exams': {
    path: '/exams',
    badge: 'UPSC · APPSC · TSPSC · APSLPRB · TSLPRB · Verified Question Banks',
    h1: 'All Supported Exams & Commissions on ParikshaGPT',
    directAnswer:
      'Browse the complete directory of competitive examinations covered on ParikshaGPT. We maintain verified, official previous year question banks across Union Public Service Commission (UPSC), Andhra Pradesh Public Service Commission (APPSC), Telangana State Public Service Commission (TSPSC), APSLPRB, and TSLPRB. Every paper is matched to official question booklets and final answer keys.',
    ctaPrimaryText: 'Explore Free Papers',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'View Pricing Plans',
    ctaSecondaryHref: '/pricing',
    highlights: [
      { title: 'Verified Papers Only', desc: 'No mock simulations or synthetic questions—only authentic papers.' },
      { title: 'Active Commissions', desc: 'UPSC, APPSC, TSPSC, APSLPRB, and TSLPRB currently live.' },
      { title: 'Honest Roadmap', desc: 'Upcoming commissions (SSC, RRB, IBPS) remain clearly designated until fully verified.' },
      { title: 'Universal Subscription', desc: 'One account unlocks every exam and commission on the platform.' },
    ],
    tableTitle: 'Commission & Examination Directory',
    tableHeaders: ['Commission', 'Conducting Body', 'Category', 'Live Examinations', 'Status'],
    tableRows: [
      ['UPSC', 'Union Public Service Commission', 'Civil Services & Defence', 'CSE Prelims GS Paper 1, CDS GS, CAPF GS, NDA GS', 'Live & Verified'],
      ['APPSC', 'Andhra Pradesh Public Service Commission', 'State Civil Services', 'Group 1 Screening, Group 2 GS, AEE General Studies', 'Live & Verified'],
      ['TSPSC', 'Telangana State Public Service Commission', 'State Civil Services', 'Group 1 Prelims, Group 2 GS, DAO, AEE General Studies', 'Live & Verified'],
      ['APSLPRB', 'Andhra Pradesh State Police Recruitment', 'State Police', 'Police Sub-Inspector Prelims & Mains (GS & Arithmetic)', 'Live & Verified'],
      ['TSLPRB', 'Telangana State Police Recruitment', 'State Police', 'Police Sub-Inspector Prelims & Mains (GS & Arithmetic)', 'Live & Verified'],
      ['SSC', 'Staff Selection Commission', 'Central Staff Selection', 'CGL, CHSL, CPO General Awareness', 'Coming Soon (In Verification)'],
      ['RRB', 'Railway Recruitment Board', 'Railways', 'RRB NTPC, JE General Awareness', 'Coming Soon (In Verification)'],
    ],
    syllabusTitle: 'Subject Domains Covered Across All Examinations',
    syllabusSections: [
      {
        title: 'Core General Studies',
        items: [
          'Indian Polity, Constitution & Governance',
          'Ancient, Medieval, & Modern Indian History',
          'Physical, Human, & Economic Geography',
          'Indian Economy, Budgeting, & Fiscal Policy',
          'General Science (Physics, Chemistry, Biology) & Tech',
          'Environment, Biodiversity & Ecology',
        ],
      },
      {
        title: 'Aptitude & State Specific Modules',
        items: [
          'Arithmetic, Quantitative Aptitude & Data Interpretation',
          'Logical & Analytical Reasoning, Mental Ability',
          'Andhra Pradesh History, Reorganisation & Economy',
          'Telangana Movement, History, Culture & Schemes',
          'Current Affairs: National, International & Regional',
        ],
      },
    ],
    featuresTitle: 'Our Approach to Question Bank Quality',
    features: [
      { title: 'Uncompromising Verification Standard', desc: 'Papers are only added after every question and option is meticulously verified against the published master key.' },
      { title: 'Multi-Exam Practice from One Account', desc: 'Many aspirants appear for both UPSC and their home State PSC. ParikshaGPT makes cross-exam practice seamless.' },
      { title: 'Subject & Topic Filtering', desc: 'Isolate specific subjects like Indian Polity across multiple exam papers to test your deep subject mastery.' },
    ],
    faqs: [
      {
        q: 'How does ParikshaGPT verify question papers?',
        a: 'Each paper is transcribed directly from original exam booklets and calibrated against the commission’s final official answer keys.',
      },
      {
        q: 'Are upcoming exams like SSC and Banking available now?',
        a: 'No. We mark upcoming exams as "Coming Soon" and only publish them once the question banks pass full verification.',
      },
      {
        q: 'Can I request a missing exam or year?',
        a: 'Yes. Reach out to support@parikshagpt.in to request specific years or exams you would like prioritized.',
      },
      {
        q: 'Do I need separate plans for UPSC and State PSCs?',
        a: 'No. A single ParikshaGPT subscription provides full access to all live commissions and papers.',
      },
      {
        q: 'Are Mains questions included?',
        a: 'We support all objective Multiple Choice Question (MCQ) papers across Prelims and Mains stages. Subjective descriptive essay papers are not supported.',
      },
      {
        q: 'How frequently are new papers added?',
        a: 'New official papers are uploaded and verified as soon as commissions complete exams and release final keys.',
      },
      {
        q: 'Can I attempt a sample paper before subscribing?',
        a: 'Yes. Every live commission offers a free full-length verified paper to try before upgrading.',
      },
    ],
    relatedLinks: [
      { title: 'UPSC CSE Prelims PYQ Practice', href: '/upsc-pyq', description: 'Official UPSC CSE Prelims GS, CDS, CAPF, and NDA past papers.' },
      { title: 'APPSC Group 1 & 2 PYQ Practice', href: '/appsc-pyq', description: 'Official APPSC Group 1, Group 2, and AEE question papers.' },
      { title: 'TSPSC Group 1 & 2 PYQ Practice', href: '/tspsc-pyq', description: 'Official TSPSC Group 1, Group 2, DAO, and AEE papers.' },
      { title: 'Police SI PYQ Practice', href: '/police-si-pyq', description: 'Official APSLPRB and TSLPRB Sub-Inspector papers.' },
      { title: 'Free Study Material Handbooks', href: '/study-material', description: 'Download master revision notes for Science and PIB.' },
    ],
  },

  '/study-material': {
    path: '/study-material',
    badge: 'Free Study Material · Visual Handbooks · NCERT Summaries',
    h1: 'Free UPSC & State PSC Study Material and Master Revision Notes',
    directAnswer:
      'Download free, high-yield master revision notes and handbooks designed specifically for civil services and competitive exams. Created by ParikshaGPT, our visual handbooks cover Biology, Physics, Chemistry, and PIB Current Affairs with 4-color pedagogy, examiner trap warnings, high-retention mnemonics, and 30-minute exam one-liners.',
    ctaPrimaryText: 'Download Free Notes',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Browse All Exams',
    ctaSecondaryHref: '/exams',
    highlights: [
      { title: '100% Free Downloads', desc: 'Available at zero cost for all registered aspirants.' },
      { title: 'Visual 4-Color Pedagogy', desc: 'Distinct color coding for core facts, organs, defects, and critical numbers.' },
      { title: 'Examiner Trap Callouts', desc: 'Highlights high-frequency trick options and common exam misconceptions.' },
      { title: 'Golden One-Liners', desc: 'High-density rapid revision sheets for the final 24 hours before your exam.' },
    ],
    tableTitle: 'Free Master Revision Handbooks Catalog',
    tableHeaders: ['Handbook Title', 'Subject Category', 'Pages', 'File Size', 'Key Topics Covered', 'Target Exams'],
    tableRows: [
      ['Biology Master Revision Notes', 'Biology & Life Sciences', '22 Pages', '7.2 MB', 'Cell Biology, Genetics, Human Physiology, Plant Science, Vitamins & 40 Golden One-Liners', 'UPSC Prelims, APPSC, TSPSC, SSC, Police SI'],
      ['Physics Master Revision Notes', 'Physics & Applied Sciences', '25 Pages', '14.9 MB', 'SI Units, Mechanics, Gravitation, Thermodynamics, Optics, Electricity, Quantum & Instruments', 'UPSC Prelims, State PSCs, SSC CGL, RRB NTPC'],
      ['Chemistry Master Revision Notes', 'Chemistry & Materials', '21 Pages', '12.7 MB', 'States of Matter, Colloids, Periodic Trends, Chemical Bonding, Acids & Bases, Metallurgy, Organic', 'UPSC Prelims, APPSC, TSPSC, SSC CGL'],
      ['PIB Monthly Revision Notes (Sept)', 'Current Affairs & Policy', '29 Pages', '4.5 MB', 'Cabinet Decisions, Government Schemes, Economic Initiatives, Bilateral Pacts & Science Pointers', 'UPSC Prelims, State PSCs, SI & Defence'],
    ],
    syllabusTitle: 'Revision Handbook Pedagogical Features',
    syllabusSections: [
      {
        title: 'High-Retention Design System',
        items: [
          '4-Color Cognitive Architecture (Yellow for facts, Green for systems, Pink for traps, Blue for data)',
          'Comparative "Don’t Confuse" tables targeting high-frequency examiner distractors',
          'High-Retention Mnemonics (e.g. C-N-A-D I Sublimation hook, D-T-K, P-F-A-N)',
          'Fast revision strips on every page for 30-second concept triggers',
        ],
      },
      {
        title: 'Comprehensive Subject Coverage',
        items: [
          'All 12 Core Biology Modules from Cell Theory to Pathology and Vaccines',
          'All 8 Physics Modules including dimensional analysis and optics',
          'All 10 Chemistry Modules including Tyndall effect and organic reaction groups',
          'PIB Current Affairs synthesis structured by Ministry and Exam relevance',
        ],
      },
    ],
    featuresTitle: 'Why Aspirants Use ParikshaGPT Revision Handbooks',
    features: [
      { title: 'Zero Bloat or Filler', desc: 'Each handbook distills hundreds of pages of standard textbooks into concise, structured tables and memory anchors.' },
      { title: 'Mobile & Tablet Optimized', desc: 'Read smoothly on your phone or tablet with high-resolution vector diagrams and legible typography.' },
      { title: 'Aligned with Official PYQ Trends', desc: 'Every chapter directly emphasizes topics and concepts that repeatedly appear in official UPSC and State PSC exams.' },
    ],
    faqs: [
      {
        q: 'Are these revision handbooks completely free?',
        a: 'Yes. All master revision handbooks in the Study Notes section are 100% free for registered aspirants.',
      },
      {
        q: 'How do these handbooks differ from NCERT textbooks?',
        a: 'While NCERTs provide lengthy descriptive theory, our handbooks synthesize high-frequency exam facts into comparative tables, trap warnings, and rapid memory mnemonics.',
      },
      {
        q: 'Are the science notes helpful for State PSC exams like APPSC and TSPSC?',
        a: 'Absolutely. General Science in APPSC Group 1/2, TSPSC Group 1/2, and Police SI aligns directly with the core NCERT syllabus covered in our Biology, Physics, and Chemistry notes.',
      },
      {
        q: 'How can I download the PDF version?',
        a: 'Simply sign in to ParikshaGPT, open the Study Material section, and click the Download button on any handbook.',
      },
      {
        q: 'Will handbooks for History, Polity, and Geography be added?',
        a: 'Yes. We are currently preparing visual master revision notes for Indian Polity and Modern Indian History.',
      },
      {
        q: 'Can I read the handbooks offline?',
        a: 'Yes. Once downloaded to your device, the PDF handbooks can be read completely offline anytime.',
      },
    ],
    relatedLinks: [
      { title: 'Practice UPSC Prelims Questions', href: '/upsc-pyq', description: 'Test your NCERT science and current affairs knowledge on real UPSC PYQs.' },
      { title: 'Practice APPSC Group Questions', href: '/appsc-pyq', description: 'Apply revision concepts to verified APPSC screening tests.' },
      { title: 'Practice TSPSC Group Questions', href: '/tspsc-pyq', description: 'Solve official TSPSC questions covering science and state GK.' },
      { title: 'Practice Police SI Questions', href: '/police-si-pyq', description: 'Practice General Science MCQs from official Police SI papers.' },
    ],
  },

  '/contact': {
    path: '/contact',
    badge: 'Support · Account Help · Paper Requests · Feedback',
    h1: 'Contact ParikshaGPT Support & Aspirant Help Desk',
    directAnswer:
      'Have a question about your ParikshaGPT account, premium subscription, payment status, question verification, or exam paper coverage? We are here to help. Reach our dedicated support team via email or use the in-app reporting tools for immediate issue tracking.',
    ctaPrimaryText: 'Sign in for Support',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Email support@parikshagpt.in',
    ctaSecondaryHref: 'mailto:support@parikshagpt.in',
    highlights: [
      { title: 'Dedicated Email Support', desc: 'Direct communication with our team at support@parikshagpt.in.' },
      { title: 'Rapid Response Time', desc: 'Most queries answered within 24 to 48 business hours.' },
      { title: 'In-App Question Reporting', desc: 'Report any question ambiguity or typo directly while practicing.' },
      { title: 'Aspirant-First Service', desc: 'Personalized assistance for billing, login, and platform guidance.' },
    ],
    tableTitle: 'Support Channels & Response Time Standards',
    tableHeaders: ['Support Channel', 'Best Used For', 'Contact Details', 'Expected Response Time'],
    tableRows: [
      ['Email Help Desk', 'Account, Subscription & Billing Support', 'support@parikshagpt.in', 'Within 24 to 48 business hours'],
      ['In-App Question Flagging', 'Reporting question typos or key discrepancies', 'Click "Report" on question viewer', 'Reviewed within 48 hours'],
      ['Exam Paper Requests', 'Requesting specific commissions or past years', 'support@parikshagpt.in', 'Evaluated during roadmap updates'],
      ['Platform Operating Entity', 'Official Platform Information', 'ParikshaGPT (parikshagpt.in), India', 'Operating online'],
    ],
    syllabusTitle: 'Common Support Topics & Quick Resolutions',
    syllabusSections: [
      {
        title: 'Billing & Subscriptions',
        items: [
          'Payment confirmation delays via UPI or Card',
          'Receipt and invoice requests',
          'Subscription activation on newly registered accounts',
          'Upgrading between 6-month and 12-month plans',
        ],
      },
      {
        title: 'Platform & Question Bank',
        items: [
          'Reporting potential discrepancies in answer keys',
          'Suggesting specific exam years for upcoming uploads',
          'Troubleshooting login or authentication issues on mobile or desktop',
        ],
      },
    ],
    featuresTitle: 'Our Support Commitments',
    features: [
      { title: 'Transparent Communication', desc: 'Every support email is handled by a team member familiar with civil services exam patterns and platform technology.' },
      { title: 'Verified Key Review', desc: 'When you flag a question, our team re-checks the question booklet and official commission errata to ensure accuracy.' },
      { title: 'Continuous Reliability', desc: 'We monitor platform performance around the clock to provide uninterrupted practice for aspirants.' },
    ],
    faqs: [
      {
        q: 'How do I reach the ParikshaGPT support team?',
        a: 'Send an email to support@parikshagpt.in using the email address associated with your ParikshaGPT account.',
      },
      {
        q: 'What details should I include when reporting a payment issue?',
        a: 'Please include your registered email address, transaction reference ID or Razorpay payment ID, date of payment, and the plan chosen.',
      },
      {
        q: 'How can I report an issue with a specific question?',
        a: 'You can click the "Report" icon on any question in the practice interface, or email us with the commission name, exam year, and question number.',
      },
      {
        q: 'How long does it take to receive a response?',
        a: 'Our support team typically responds to inquiries within 24 to 48 business hours.',
      },
      {
        q: 'Can I request a new commission or exam paper to be added?',
        a: 'Yes! We welcome suggestions from aspirants. Send your requested exam and year to support@parikshagpt.in.',
      },
      {
        q: 'Do you offer telephone or WhatsApp support?',
        a: 'To maintain written records and swift resolution tracking, all support is presently managed via support@parikshagpt.in and the in-app feedback tool.',
      },
    ],
    relatedLinks: [
      { title: 'Explore Subscription Plans', href: '/pricing', description: 'Review prices, the free Premium day and what each plan includes.' },
      { title: 'Supported Exams Directory', href: '/exams', description: 'View all live commissions and question paper coverage.' },
      { title: 'Free Study Material', href: '/study-material', description: 'Download free master revision handbooks.' },
      { title: 'Privacy & Terms', href: '/legal', description: 'Review terms of service, payment policies, and data safeguards.' },
    ],
  },

  '/about': {
    path: '/about',
    badge: 'Our Mission · Verification Standards · E-E-A-T Transparency',
    h1: 'About ParikshaGPT — Built for Serious Civil Services & State PSC Aspirants',
    directAnswer:
      'ParikshaGPT is an Indian educational technology platform built to solve a fundamental problem in exam preparation: aspirants waste hundreds of hours practicing unverified questions with unreliable answer keys. We digitize official, published question booklets from UPSC, APPSC, TSPSC, APSLPRB, and TSLPRB, pairing every question with deep AI explanations, Pattern Intelligence, and timed exam simulation—strictly in English.',
    ctaPrimaryText: 'Practice Free Official Paper',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Explore Verified Exams',
    ctaSecondaryHref: '/exams',
    highlights: [
      { title: '100% Official Question Papers', desc: 'Zero synthetic or hallucinated MCQs. Every single question has appeared in an official examination.' },
      { title: 'Final Revised Key Matching', desc: 'Every answer is verified against final master keys published after commission objection windows.' },
      { title: 'Pattern Intelligence Taxonomy', desc: 'Questions classified across three pedagogical layers: frame, distractor trap, and cognitive skill.' },
      { title: 'Strictly in English', desc: 'Complete focus on high-fidelity English papers across all covered commissions.' },
    ],
    tableTitle: 'Our 4-Stage Paper Verification Methodology',
    tableHeaders: ['Stage', 'Process Details', 'Verification Standard'],
    tableRows: [
      ['1. Official Booklet Digitization', 'Sourced directly from published commission question booklets (UPSC, APPSC, TSPSC, Police boards).', '100% authentic paper transcription'],
      ['2. Final Answer Key Matching', 'Cross-checked against the official revised answer key released after public objection scrutiny.', 'Disputed questions flagged & updated'],
      ['3. Pattern Intelligence Tagging', 'Each question is classified by structural frame, distractor trap mechanism, and cognitive skill.', 'Standardized 3-layer taxonomy'],
      ['4. Pedagogical AI Explanations', 'Detailed option-level explanations breaking down why the correct answer holds and why distractors fail.', 'Conceptual & elimination reasoning'],
    ],
    syllabusTitle: 'Our Core Educational Commitments',
    syllabusSections: [
      {
        title: 'What We Do',
        items: [
          'Provide 100% authentic past examination papers in timed test and practice modes',
          'Deliver deep conceptual explanations explaining why distractors are traps',
          'Enable topic-wise and subject-wise weak area diagnostics',
          'Provide free high-yield visual study notes in General Science and Current Affairs',
        ],
      },
      {
        title: 'What We Never Do',
        items: [
          'We never use AI to generate simulated or made-up MCQs',
          'We never charge per-exam unlock fees; one plan covers all commissions',
          'We never sell or commercialize aspirant test performance data',
          'We never promote unverified answer keys before commission confirmation',
        ],
      },
    ],
    featuresTitle: 'Why We Built ParikshaGPT',
    features: [
      { title: 'Built by Aspirants & Engineers', desc: 'Designed with first-hand experience of the frustrations of competitive exam preparation in India.' },
      { title: 'Continuous Quality Monitoring', desc: 'In-app error reporting allows users to flag potential discrepancies, which are reviewed within 48 hours.' },
      { title: 'Transparent Pricing', desc: 'Free trial forever with 1 paper per commission, and simple flat-rate subscriptions with zero hidden renewals.' },
    ],
    faqs: [
      {
        q: 'Who created ParikshaGPT and why?',
        a: 'ParikshaGPT was created by engineers and educators who experienced the shortcomings of existing exam preparation apps—specifically, low-quality fake MCQs, incorrect answer keys, and lack of option-level explanations. We built a platform focused purely on official exam papers.',
      },
      {
        q: 'Does ParikshaGPT use AI to generate questions?',
        a: 'No. AI is never used to create questions. Every question is an official past examination question. AI is only used to generate clear explanations, analyze distractors, and classify question patterns.',
      },
      {
        q: 'What languages does ParikshaGPT support?',
        a: 'All question papers, mock tests, and AI explanations on ParikshaGPT are strictly in English.',
      },
      {
        q: 'Are question papers and explanations available in Telugu?',
        a: 'No. All question papers, mock tests, and AI explanations on ParikshaGPT are strictly in English. While state examinations like APPSC and TSPSC are covered for their specific syllabi, the question bank and explanations are maintained exclusively in English.',
      },
      {
        q: 'How are question keys verified?',
        a: 'We verify all questions against official master answer keys published by respective commissions (UPSC, APPSC, TSPSC, APSLPRB, TSLPRB) after official objection processes conclude.',
      },
      {
        q: 'How do you handle question errors or disputed keys?',
        a: 'If an aspirant spots a typo or ambiguity, they can flag it using the in-app "Report" tool. Our team reviews flags against official errata within 48 hours.',
      },
      {
        q: 'How can I contact the ParikshaGPT team?',
        a: 'You can email us directly at support@parikshagpt.in for any inquiries, paper suggestions, or account assistance.',
      },
    ],
    relatedLinks: [
      { title: 'All Supported Examinations', href: '/exams', description: 'Browse verified question papers across UPSC, APPSC, TSPSC, and Police boards.' },
      { title: 'Subscription Pricing Plans', href: '/pricing', description: 'Review prices, the free Premium day and what each plan includes.' },
      { title: 'Free Study Material', href: '/study-material', description: 'Download visual revision handbooks for Biology, Physics, Chemistry, and PIB.' },
      { title: 'Contact Support Desk', href: '/contact', description: 'Reach our team for account help, paper suggestions, or billing inquiries.' },
    ],
  },

  '/legal': {
    path: '/legal',
    badge: 'Compliance · Privacy Policy · Terms of Service',
    h1: 'ParikshaGPT Legal Documentation, Privacy Policy & Terms of Service',
    directAnswer:
      'Review the ParikshaGPT Privacy Policy, Terms of Service, and platform guidelines. We are committed to safeguarding aspirant personal data, maintaining transparent subscription terms, and providing a secure environment for civil services exam preparation.',
    ctaPrimaryText: 'Read Privacy Terms',
    ctaPrimaryHref: '/#login',
    ctaSecondaryText: 'Contact Legal Support',
    ctaSecondaryHref: '/contact',
    highlights: [
      { title: 'User Privacy First', desc: 'We do not sell or rent personal information to third parties.' },
      { title: 'Secure Transactions', desc: 'All payments processed via encrypted Razorpay gateways.' },
      { title: 'Official Content Integrity', desc: 'Question papers are public past examination papers used for educational reference.' },
    ],
    tableTitle: 'Legal Policies & Platform Guidelines Overview',
    tableHeaders: ['Policy Section', 'Key Provision', 'User Rights / Details'],
    tableRows: [
      ['Privacy Policy', 'Data Protection', 'We store only necessary account information (email, name, attempt records) securely.'],
      ['Terms of Service', 'Service Availability', 'Personal non-commercial license to access verified practice questions and analytics.'],
      ['Refund & Cancellation', 'Digital Goods Policy', 'Free trial available before purchase; subscriptions grant immediate digital access.'],
      ['Contact for Legal Notices', 'Communication', 'Direct inquiries to support@parikshagpt.in.'],
    ],
    syllabusTitle: 'Compliance & Data Protection Commitments',
    syllabusSections: [
      {
        title: 'Data Security & Storage',
        items: [
          'Industry-standard encryption for user authentication and session tokens',
          'No unauthorized sharing of user study metrics or personal contact details',
          'Strict access controls to database infrastructure',
        ],
      },
      {
        title: 'Educational Fair Use',
        items: [
          'Past question papers are sourced from public commission publications for educational revision',
          'Explanations and pattern tags are proprietary to ParikshaGPT',
        ],
      },
    ],
    featuresTitle: 'Privacy and Trust Pillars',
    features: [
      { title: 'Aspirant Data Privacy', desc: 'Your test performance, bookmark records, and study habits belong to you and are never monetized.' },
      { title: 'Clear Subscription Terms', desc: 'No recurring surprise charges; plans run for fixed terms of 6 or 12 months as selected.' },
      { title: 'Respect for Intellectual Property', desc: 'We respect commission copyrights and provide original AI pedagogical analysis.' },
    ],
    faqs: [
      {
        q: 'How is my personal data handled by ParikshaGPT?',
        a: 'We only collect information required for account authentication and practice tracking. We do not sell user data to third parties.',
      },
      {
        q: 'Are payments on ParikshaGPT secure?',
        a: 'Yes. All payments are processed through Razorpay, a PCI-DSS compliant payment gateway using end-to-end encryption.',
      },
      {
        q: 'Can I cancel my subscription?',
        a: 'Subscriptions provide immediate access to digital study materials and question banks. Free papers are provided so you can evaluate the platform before subscribing.',
      },
      {
        q: 'Who owns the question papers and explanations?',
        a: 'Past examination papers are official public documents published by respective examination bodies. The explanatory solutions, pattern classifications, and software interface are original works of ParikshaGPT.',
      },
      {
        q: 'How do I request account deletion or data export?',
        a: 'Contact support@parikshagpt.in from your registered email address with your deletion request.',
      },
    ],
    relatedLinks: [
      { title: 'Support & Contact Desk', href: '/contact', description: 'Get in touch for questions regarding privacy, billing, or account details.' },
      { title: 'Subscription Pricing', href: '/pricing', description: 'Review our clear, no-hidden-cost pricing tiers.' },
      { title: 'All Supported Exams', href: '/exams', description: 'Browse verified exam coverage across all commissions.' },
    ],
  },
};
