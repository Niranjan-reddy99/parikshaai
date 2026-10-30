import { useState, useRef, useEffect } from "react";
import {
  Download,
  Lock,
  CheckCircle2,
  BookOpen,
  Sparkles,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Layers,
  Zap,
  ArrowRight,
  FileText,
  Clock,
  Check,
} from "lucide-react";
import { type AppUser, type View } from "../types";
import { phCapture } from "../lib/posthog";
import { MAGAZINES_ENABLED, readerHref, type Magazine } from '../lib/magazines';
import { usePublishedMagazines } from '../hooks/usePublishedMagazines';
import { MAGAZINE_SALES_ENABLED } from '../lib/magazinePurchases';
import { MagazineCover } from '../components/study/MagazineCover';
import { useAuth } from "../contexts/AuthContext";
import { API_BASE } from "../lib/api";

interface StudyMaterialViewProps {
  user: AppUser | null;
  setView: (view: View) => void;
  onOpenAuth: () => void;
  onShowToast?: (msg: string, type?: "success" | "info" | "error") => void;
}

interface ChapterInfo {
  number: string;
  title: string;
  subtopics: string;
}

interface MaterialItem {
  id: string;
  readerSlug?: string;
  samplePages?: number;
  title: string;
  category:
    | "biology"
    | "physics"
    | "chemistry"
    | "history"
    | "current-affairs"
    | "exam-analysis";
  categoryLabel: string;
  categoryColor: string;
  pages: number;
  fileSize: string;
  coverImage: string;
  examTags: string[];
  tagline: string;
  description: string;
  accuracyNote?: string;
  status: "available" | "coming_soon";
  chapters: ChapterInfo[];
  features: { title: string; desc: string; icon: string }[];
  previewImages: { label: string; src: string }[];
}

const STUDY_MATERIALS: MaterialItem[] = [
  {
    id: "biology-master-notes",
    title: "Biology — Complete Master Revision Notes",
    category: "biology",
    categoryLabel: "Biology & Life Sciences",
    categoryColor: "#10b981",
    pages: 22,
    fileSize: "7.2 MB",
    coverImage: "/study-material/biology_cover.png",
    examTags: [
      "SSC CGL / CHSL",
      "RRB NTPC",
      "APPSC Group 1 & 2",
      "TSPSC Group 1, 2, 3",
      "Police SI",
      "UPSC Prelims",
    ],
    tagline:
      "Hand-crafted visual revision guide with 4-color pedagogy and 40 golden exam one-liners.",
    description:
      "Designed specifically for rapid revision before competitive exams. Synthesizes 1,000+ NCERT facts into structured tables, comparative trap callouts, and memory hooks.",
    status: "available",
    features: [
      {
        title: "4-Color Learning Taxonomy",
        desc: "Yellow for Core Facts, Green for Organs, Pink for Defects, Blue for Critical Data",
        icon: "🎨",
      },
      {
        title: "Examiner Trap Warnings",
        desc: '"Don\'t Confuse" comparative callouts targeting high-frequency trick options',
        icon: "⚠️",
      },
      {
        title: "High-Retention Mnemonics",
        desc: 'Proven memory hooks like D-T-K, P-F-A-N, and "In(sulin) sinks sugar"',
        icon: "💡",
      },
      {
        title: "40 Golden Master One-Liners",
        desc: "Rapid-fire static GK summary for 30-minute revision the night before exams",
        icon: "⚡",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Cell Biology — Unit of Life",
        subtopics:
          "Cell theory, Organelles structure & function, Mitosis vs Meiosis",
      },
      {
        number: "02",
        title: "Genetics & Heredity",
        subtopics: "Mendel's Laws, DNA vs RNA, High-yield Genetic Disorders",
      },
      {
        number: "03",
        title: "Human Physiology — I",
        subtopics:
          "Digestive enzymes, Circulatory system, Heart chambers, Blood groups",
      },
      {
        number: "04",
        title: "Human Physiology — II",
        subtopics:
          "Respiratory pathway, Excretory system & Nephron, Body fluids",
      },
      {
        number: "05",
        title: "Human Physiology — III",
        subtopics:
          "Nervous system, Glands & Hormones, Skeletal & Muscular systems",
      },
      {
        number: "06",
        title: "Sense Organs & Reproduction",
        subtopics:
          "Eye defects & lenses, Ear ossicles, Embryology & Contraception",
      },
      {
        number: "07",
        title: "Plant Science & Classification",
        subtopics:
          "5-Kingdom Whittaker, Cryptogams to Phanerogams, Plant tissues",
      },
      {
        number: "08",
        title: "Plant Physiology & Economic Botany",
        subtopics:
          "Photosynthesis dark/light reactions, Phytohormones, Plant drugs",
      },
      {
        number: "09",
        title: "Animal Kingdom & Zoology",
        subtopics:
          "9 Phyla unique features, Venomous snakes, Human evolution timeline",
      },
      {
        number: "10",
        title: "Biomolecules & Nutrition",
        subtopics:
          "Carbohydrates, 20 Amino acids, Saturated vs Trans fats, Enzymes",
      },
      {
        number: "11",
        title: "Vitamins & Minerals Tables",
        subtopics:
          "Fat vs Water soluble, Deficiency diseases, Daily food sources",
      },
      {
        number: "12",
        title: "Health, Immunity & Static GK",
        subtopics:
          "Bacterial/Viral/Protozoan pathogens, Vaccines, 40 Master One-Liners",
      },
    ],
    previewImages: [
      {
        label: "Cover & Full Syllabus Index",
        src: "/study-material/preview/p1_cover.png",
      },
      {
        label: "Cell Biology & Organelles",
        src: "/study-material/preview/p2_cell.png",
      },
      {
        label: "Human Physiology (Circulatory & Digestive)",
        src: "/study-material/preview/p4_physiology.png",
      },
      {
        label: "Biomolecules & Nutrition Tables",
        src: "/study-material/preview/p14_nutrition.png",
      },
      {
        label: "40 Golden Rapid-Revision One-Liners",
        src: "/study-material/preview/p22_oneliners.png",
      },
    ],
  },
  {
    id: "physics-master-notes",
    title: "Physics — Complete Master Revision Notes",
    category: "physics",
    categoryLabel: "Physics & Applied Sciences",
    categoryColor: "#3b82f6",
    pages: 25,
    fileSize: "14.9 MB",
    coverImage: "/study-material/physics_cover.png",
    examTags: [
      "State PSCs",
      "SSC CGL / CHSL / CPO",
      "RRB NTPC / JE",
      "Defence & UPSC Prelims",
    ],
    tagline:
      "v4.0 Concept + Application + Trap Edition across all 8 Core Physics Modules.",
    description:
      "Complete 25-page handbook synthesizing Units & Dimensions, Mechanics, Gravitation, Thermodynamics, Wave Motion, Optics, Electricity, Quantum, and Scientific Instruments.",
    status: "available",
    features: [
      {
        title: "7 Fundamental SI Units & Constants",
        desc: "Base dimensions, derived SI units, and astronomical units (Parsec > Ly > AU)",
        icon: "📐",
      },
      {
        title: "Examiner Trap Warnings",
        desc: "Current is scalar, Parsec is distance not time, CSL mass limit",
        icon: "⚠️",
      },
      {
        title: "Newton's Laws & Mechanics",
        desc: "Kinematics formulas, inertia, impulse (F·Δt = Δp), and action-reaction examples",
        icon: "🍎",
      },
      {
        title: "30-Second Fast Revision Strips",
        desc: "High-frequency exam triggers & 1-liner triggers on every single page",
        icon: "⚡",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Units, Measurements & Constants",
        subtopics:
          "7 Fundamental SI units, derived units, dimensional formulas, scalars vs vectors vs tensors",
      },
      {
        number: "02",
        title: "Mechanics, Motion & Conservation Laws",
        subtopics:
          "Distance vs displacement, acceleration, Newton's 3 laws, impulse & momentum",
      },
      {
        number: "03",
        title: "Work, Elasticity & Gravitation",
        subtopics:
          "Energy, Hooke's law, acceleration due to gravity, Kepler's laws, satellites",
      },
      {
        number: "04",
        title: "Fluids, Heat & Thermodynamics",
        subtopics: "Pressure, Archimedes principle, gas laws, latent heat",
      },
      {
        number: "05",
        title: "SHM, Waves & Sound",
        subtopics: "Simple pendulum, EM spectrum, echo, seismic waves",
      },
      {
        number: "06",
        title: "Optics & Vision",
        subtopics: "Mirrors, lenses, TIR, dispersion, scattering, eye defects",
      },
      {
        number: "07",
        title: "Electricity to Astrophysics",
        subtopics: "Current, magnetism, quantum, nuclear, atomic models",
      },
      {
        number: "08",
        title: "Scientific Instruments & Discoveries",
        subtopics:
          "Master instrument-use table, scientists, years and inventions",
      },
    ],
    previewImages: [
      {
        label: "Cover & 8-Section Master Index",
        src: "/study-material/preview/physics_p1.png",
      },
      {
        label: "Units, Measurements & Constants",
        src: "/study-material/preview/physics_p2.png",
      },
      {
        label: "Gravitation & Variations of g",
        src: "/study-material/preview/physics_p8.png",
      },
      {
        label: "Optics, Light, Dispersion & Scattering",
        src: "/study-material/preview/physics_p16.png",
      },
      {
        label: "Nuclear Fission, Fusion & Stars",
        src: "/study-material/preview/physics_p21.png",
      },
    ],
  },
  {
    id: "chemistry-master-notes",
    title: "Chemistry — Complete Master Revision Notes",
    category: "chemistry",
    categoryLabel: "Chemistry & Materials",
    categoryColor: "#10b981",
    pages: 21,
    fileSize: "12.7 MB",
    coverImage: "/study-material/chemistry_cover.png",
    examTags: [
      "APPSC / TSPSC / BPSC / UPPCS",
      "SSC CGL",
      "RRB NTPC",
      "UPSC Prelims",
    ],
    tagline:
      "High-Yield Master Guide with 10 Sections, 20+ Master Tables & Tyndall Effect breakdown.",
    description:
      "Complete 21-page handbook covering States of Matter, Atomic Models, Periodic Trends, Chemical Bonding, Acids & Bases, Metallurgy, Organic Chemistry, and Environmental Pollution.",
    status: "available",
    features: [
      {
        title: "5 States of Matter & Energy Trends",
        desc: "Solid, Liquid, Gas, Plasma & BEC with intermolecular force and kinetic energy trends",
        icon: "🧊",
      },
      {
        title: "Colloids & Tyndall Effect Guide",
        desc: "True solution (<1nm) vs Colloid (1–100nm) vs Suspension (>100nm)",
        icon: "🧪",
      },
      {
        title: "High-Retention Mnemonics",
        desc: "C-N-A-D I Sublimation hook (Camphor, Naphthalene, NH₄Cl, Dry Ice, Iodine)",
        icon: "💡",
      },
      {
        title: "9 Separation Techniques Chart",
        desc: "Evaporation, Centrifugation, Fractional Distillation & Chromatography",
        icon: "⚗️",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Matter, States & Separation Techniques",
        subtopics:
          "Five states of matter, Tyndall effect, Sublimation mnemonics, separation chart",
      },
      {
        number: "02",
        title: "Atomic Structure & Models",
        subtopics: "Subatomic particles, Thomson, Rutherford, Bohr models",
      },
      {
        number: "03",
        title: "Periodic Table & Trends",
        subtopics:
          "Evolution, Mendeleev, Modern table, periodic trends & special elements",
      },
      {
        number: "04",
        title: "Chemical Bonding & Molecular Structure",
        subtopics: "Ionic, Covalent, Coordinate, Hydrogen bonding",
      },
      {
        number: "05",
        title: "Acids, Bases, Salts & Indicators",
        subtopics:
          "Arrhenius, Bronsted, Lewis, pH scale, natural & synthetic indicators",
      },
      {
        number: "06",
        title: "Metals, Non-Metals & Metallurgy",
        subtopics: "Ores, calcination, roasting, alloys & corrosion",
      },
      {
        number: "07",
        title: "Organic Chemistry & Hydrocarbons",
        subtopics:
          "Carbon versatility, alkanes, alkenes, functional groups & polymers",
      },
      {
        number: "08",
        title: "Everyday Chemistry & Fuels",
        subtopics: "Calorific value, LPG, CNG, soaps, detergents & explosives",
      },
      {
        number: "09",
        title: "Chemical Reactions & Electrochemistry",
        subtopics:
          "Types of reactions, redox, oxidation numbers, galvanic cells",
      },
      {
        number: "10",
        title: "Environmental Chemistry & Pollution",
        subtopics: "Smog, acid rain, greenhouse effect, ozone depletion",
      },
    ],
    previewImages: [
      {
        label: "Cover & Target Govt Examinations",
        src: "/study-material/preview/chemistry_p1.png",
      },
      {
        label: "States of Matter & Colloidal Solutions",
        src: "/study-material/preview/chemistry_p3.png",
      },
      {
        label: "Evolution of Periodic Table & Trends",
        src: "/study-material/preview/chemistry_p7.png",
      },
      {
        label: "pH Scale, Indicators & Neutralization",
        src: "/study-material/preview/chemistry_p11.png",
      },
      {
        label: "Environmental Pollutants & Water Hardness",
        src: "/study-material/preview/chemistry_p20.png",
      },
    ],
  },
  {
    id: "pib-september-2026-notes",
    title: "PIB Monthly Revision Notes — September 2026",
    category: "current-affairs",
    categoryLabel: "PIB & Current Affairs",
    categoryColor: "#0284c7",
    pages: 29,
    fileSize: "4.5 MB",
    coverImage: "/study-material/pib_september_2026_cover.png",
    examTags: [
      "UPSC Prelims",
      "State PSCs (APPSC / TSPSC / UPPCS / BPSC)",
      "SSC CGL / CHSL",
      "RBI Grade B / Regulatory",
      "Defence & CAPF",
    ],
    tagline:
      "Exam-centric 29-page monthly revision notes with 47 PIB topics, 25+ schemes matrix, and 24 practice MCQs.",
    description:
      "Synthesizes all essential Press Information Bureau releases from September 2026 into 8 core thematic modules, exam-pin recall lines, rapid-fire statistical triggers, a complete Schemes-at-a-Glance master table, and 24 practice MCQs with solutions.",
    status: "available",
    features: [
      {
        title: "47 Thematic Topic Modules",
        desc: "Economy, Sci-Tech, Energy, Infrastructure, Agriculture, Social Sector, Polity & Security",
        icon: "📰",
      },
      {
        title: "Exam-Pin Memory Triggers",
        desc: 'Dedicated "Exam pin" one-liner summaries on every single topic for rapid night-before recall',
        icon: "📌",
      },
      {
        title: "Schemes at a Glance Matrix",
        desc: "Launch dates, nodal ministries, financial outlays, and key facts across 25+ government initiatives",
        icon: "🏛️",
      },
      {
        title: "Rapid-Fire Stats & 24 MCQs",
        desc: "High-frequency economic indicators, September calendar, and 24 exam-tested MCQs with solutions",
        icon: "⚡",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Economy & Business (7 Topics)",
        subtopics:
          "GDP Q1 2026-27 (7.8%), 12 Yrs Make in India, Districts as Export Hubs (DEH), ECLGS 5.0, NSWS, Bharat Maritime Insurance Pool (BMIP), Global Fintech Fest 2026 & DPI",
      },
      {
        number: "02",
        title: "Science, Tech & Industry (4 Topics)",
        subtopics:
          "Semicon 2.0 (₹1.27L cr) & ECMS, Data Centres & Tax Holiday, IMEI Tampering & Telecom Act 2023, WAVES OTT & MyWAVES",
      },
      {
        number: "03",
        title: "Energy, Environment & Infrastructure (7 Topics)",
        subtopics:
          "Geothermal Energy (Puga Valley), Green Highways & NH-GCI, Domestic PNG Incentive, Clean Air: NCAP & CAQM, Water Security (JSJB, IIWW, Namami Gange), Swachh Bharat & SHS 2026, PMKKKY & DMF",
      },
      {
        number: "04",
        title: "Agriculture, Rural & Fisheries (5 Topics)",
        subtopics:
          "Jute Golden Fibre & MSP, PM Kisan Maandhan (PM-KMY), Decentralised Grain Storage & PACS, PM Matsya Sampada (PMMSY), Bamboo & DAY-NRLM Community Cadres",
      },
      {
        number: "05",
        title: "Social Sector, Health & Education (6 Topics)",
        subtopics:
          "AB PM-JAY 70+ Expansion, PMAY-U 2.0 (4 Verticals), Poshan Maah 2026 & Janaushadhi, PM Vishwakarma (18 Trades), DDU-GKY 2.0 & PM-AJAY, PM SHRI Schools & ULLAS",
      },
      {
        number: "06",
        title: "Polity, Governance, Security & IR (4 Topics)",
        subtopics:
          "18th BRICS Summit (New Delhi), UPSC Centenary (1926–2026), Bankers' Books Evidence Act 2026, Vibrant Villages Programme (VVP-I & II)",
      },
      {
        number: "07",
        title: "Culture, Tourism & Days (2 Topics)",
        subtopics:
          "World Tourism Day 2026 (AI in Tourism), 72nd National Film Awards & India Cine Hub",
      },
      {
        number: "08",
        title: "PIB Deep Dives, Master Matrix & 24 MCQs",
        subtopics:
          "Samudra Manthan, Bio-CNG, Dumpsite Biomining, Water+, Schemes at a Glance Table, September Calendar, Rapid-Fire Numbers & 24 Practice Questions",
      },
    ],
    previewImages: [
      {
        label: "Cover & Topic Overview",
        src: "/study-material/preview/pib_sep_p1.png",
      },
      {
        label: "Economy: Global Fintech Fest & DPI",
        src: "/study-material/preview/pib_sep_p4.png",
      },
      {
        label: "Science & Tech: Semicon 2.0 & ECMS",
        src: "/study-material/preview/pib_sep_p5.png",
      },
      {
        label: "Energy & Water: JSJB & Swachhata Hi Seva",
        src: "/study-material/preview/pib_sep_p9.png",
      },
      {
        label: "Schemes at a Glance Master Matrix",
        src: "/study-material/preview/pib_sep_p23.png",
      },
      {
        label: "Practice Questions (12 Exam MCQs)",
        src: "/study-material/preview/pib_sep_p25.png",
      },
    ],
  },
  {
    id: "telangana-si-pyq-analysis-2022",
    title: "Telangana SI — Arithmetic & Reasoning PYQ Analysis",
    category: "exam-analysis",
    categoryLabel: "TSLPRB SI / Previous-Year Analysis",
    categoryColor: "#0f766e",
    pages: 50,
    fileSize: "1.0 MB",
    coverImage: "/study-material/telangana_si_pyq_analysis_cover.svg",
    examTags: ["TSLPRB SI Prelims", "Telangana Police", "State Police Exams"],
    tagline:
      "897 questions from six SI papers — know what to study, attempt first, and leave for later.",
    description:
      "A 50-page previous-year analysis of Telangana SI Arithmetic and Reasoning papers from 2016, 2018, 2022, and 2023. It maps focus topics, recurring patterns, attempt strategy, question levels, and the source-question bank.",
    accuracyNote:
      "Study-aid notice: this analysis was prepared from available source data. Although reviewed, occasional transcription or classification errors may remain. Verify exam-critical details with the original question paper and report any issue to ParikshaGPT.",
    status: "available",
    features: [
      {
        title: "897 Questions, Six Papers",
        desc: "Analysis covers 2016, 2018, 2022, and 2023 Telangana SI papers",
        icon: "🧭",
      },
      {
        title: "30 Topics & 81 Patterns",
        desc: "Prioritise recurring Arithmetic and Reasoning areas by actual question frequency",
        icon: "📊",
      },
      {
        title: "Attempt Strategy",
        desc: "Separate easy, medium, and hard questions to manage time under pressure",
        icon: "🎯",
      },
      {
        title: "Source Question Bank",
        desc: "Review each listed question with its level and preparation guidance",
        icon: "✅",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Focus Topics",
        subtopics:
          "Ranked Arithmetic and Reasoning topics by question frequency across six papers",
      },
      {
        number: "02",
        title: "Exam Patterns",
        subtopics: "Repeated patterns and the time they generally demand",
      },
      {
        number: "03",
        title: "Attempt Strategy",
        subtopics:
          "Easy, medium, and hard question selection for the exam hall",
      },
      {
        number: "04",
        title: "Question Bank & Data Notes",
        subtopics:
          "Source questions, levels, guidance, and how the analysis was counted",
      },
    ],
    previewImages: [],
  },
  {
    id: "telangana-movement-notes",
    title: "Telangana Movement & State Formation (1948–2014)",
    category: "history",
    categoryLabel: "State Specific / Telangana",
    categoryColor: "#f59e0b",
    pages: 35,
    fileSize: "8.4 MB",
    coverImage: "/study-material/telangana_cover.svg",
    examTags: ["TSPSC Group 1, 2, 3, 4", "TSLPRB SI & Constable"],
    tagline:
      "Complete chronological blueprint of Phase I, II & III with official committees.",
    description:
      "Comprehensive timeline from Operation Polo (1948), 1952 Mulki Agitation, Gentlemen's Agreement, 1969 Agitation, GO 36, to 2014 State Formation.",
    status: "coming_soon",
    features: [
      {
        title: "Committee Recommendation Matrix",
        desc: "Wanchoo, Vashishta Bhargava, and Kumarayya committees comparison",
        icon: "🏛️",
      },
      {
        title: "Official Orders & Accords",
        desc: "GO 36, Eight-Point & Five-Point Formulae, 32nd Amendment",
        icon: "📜",
      },
      {
        title: "Phase I to III Chronology",
        desc: "Exact dates, martyrs, student leaders, and literary poets catalog",
        icon: "📅",
      },
    ],
    chapters: [
      {
        number: "01",
        title: "Phase I: The Idea of Telangana",
        subtopics:
          "Hyderabad State (1948), Mulki rules, 1956 Gentlemen's Agreement",
      },
      {
        number: "02",
        title: "1969 Agitation & GO 36",
        subtopics:
          "Ravindranath fast, GO 36 repatriation, Wanchoo & Bhargava reports",
      },
      {
        number: "03",
        title: "Phase II: Mobilisational Phase",
        subtopics: "Jai Andhra movement, 6-Point formula, Mass organisations",
      },
      {
        number: "04",
        title: "Phase III: Towards State Formation",
        subtopics:
          "2001–2014 Agitation, Srikrishna Committee, AP Reorganisation Act",
      },
    ],
    previewImages: [],
  },
];

function magazineMaterial(issue: Magazine): MaterialItem {
  return {
    id: `magazine-${issue.slug}`, readerSlug: issue.slug, samplePages: issue.sample_pages,
    title: issue.title, category: 'current-affairs', categoryLabel: 'Current Affairs Magazine',
    categoryColor: '#0f766e', pages: issue.page_count, fileSize: MAGAZINE_SALES_ENABLED ? 'PDF · ₹49' : 'Read online',
    coverImage: '/study-material/magazine-cover.svg', examTags: [], tagline: 'Read, revise and prepare together.',
    description: issue.description || (MAGAZINE_SALES_ENABLED ? `Preview ${issue.sample_pages} pages free, then buy the complete ${issue.page_count}-page PDF for ₹49 and read offline.` : `A ${issue.page_count}-page current affairs issue for your revision library. Preview ${issue.sample_pages} pages free, then invite two new friends to unlock the complete issue.`),
    status: 'available', chapters: [], previewImages: [],
    features: [
      { title: `${issue.sample_pages} Free Preview Pages`, desc: 'Start reading the sample without signing in.', icon: '📖' },
      { title: `${issue.page_count}-Page Issue`, desc: MAGAZINE_SALES_ENABLED ? 'Download your purchased PDF and read offline.' : 'Read the complete issue in the online reader.', icon: '📚' },
      { title: MAGAZINE_SALES_ENABLED ? 'One-time Purchase · ₹49' : 'Unlock with Two Friends', desc: MAGAZINE_SALES_ENABLED ? 'Buy this booklet separately. No invitations or Premium membership required.' : 'Two new friends sign up through your link and verify their email.', icon: '📘' },
      { title: MAGAZINE_SALES_ENABLED ? 'Read Offline' : 'Your Personal Copy', desc: MAGAZINE_SALES_ENABLED ? 'Return to this booklet while signed in to download your purchased PDF again.' : 'Full pages include your personalised watermark.', icon: '🔖' },
    ],
  };
}

export function StudyMaterialView({
  user,
  setView: _setView,
  onOpenAuth,
  onShowToast,
}: StudyMaterialViewProps) {
  const { getApiToken } = useAuth();
  const { magazines, error: magazineError, loading: magazineLoading, retry: retryMagazines } = usePublishedMagazines();
  const [activeId, setActiveId] = useState(() => new URLSearchParams(window.location.search).get('material') || STUDY_MATERIALS[0].id);
  const visibleMagazines = magazines.slice(0, 3);
  const requestedIssue = magazines.find(issue => `magazine-${issue.slug}` === activeId);
  if (requestedIssue && !visibleMagazines.includes(requestedIssue)) visibleMagazines.push(requestedIssue);
  const materials = [...STUDY_MATERIALS, ...visibleMagazines.map(magazineMaterial)];
  const selectedMaterial = materials.find(item => item.id === activeId);
  const activeIdx = Math.max(0, materials.findIndex(item => item.id === activeId));
  const waitingForMagazine = activeId.startsWith('magazine-') && !selectedMaterial && magazineLoading;
  const missingMagazine = MAGAZINES_ENABLED && activeId.startsWith('magazine-') && !selectedMaterial && !magazineLoading && !magazineError;
  const touchStartXRef = useRef<number | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (previewItem && !previewDialog.current?.open)
      previewDialog.current?.showModal();
    else if (!previewItem && previewDialog.current?.open)
      previewDialog.current.close();
  }, [previewItem]);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [downloading, setDownloading] = useState(false);

  const current = selectedMaterial || materials[0];

  useEffect(() => {
    const bar = filterBarRef.current;
    const pill = bar?.children[activeIdx];
    if (!bar || !pill) return;
    const bounds = bar.getBoundingClientRect();
    const selected = pill.getBoundingClientRect();
    if (selected.left < bounds.left) bar.scrollLeft += selected.left - bounds.left;
    else if (selected.right > bounds.right) bar.scrollLeft += selected.right - bounds.right;
  }, [activeIdx]);

  const handleNext = () => {
    setActiveId(previous => {
      const index = Math.max(0, materials.findIndex(item => item.id === previous));
      return materials[(index + 1) % materials.length].id;
    });
  };

  const handlePrev = () => {
    setActiveId(previous => {
      const index = Math.max(0, materials.findIndex(item => item.id === previous));
      return materials[(index - 1 + materials.length) % materials.length].id;
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = touchStartXRef.current - e.changedTouches[0].clientX;
    if (diff > 40) {
      handleNext();
    } else if (diff < -40) {
      handlePrev();
    }
    touchStartXRef.current = null;
  };

  const handleDownload = async (material: MaterialItem) => {
    if (material.readerSlug) return; // Paid booklets use the separate verified-purchase download route.
    if (!user) {
      onOpenAuth();
      return;
    }

    if (material.status === "coming_soon") {
      onShowToast?.(
        "This handbook is currently being curated and will be available soon!",
        "info",
      );
      return;
    }

    setDownloading(true);
    phCapture("study_material_download", {
      material_id: material.id,
      title: material.title,
      user_id: user.uid,
    });

    try {
      const token = await getApiToken();
      const res = await fetch(
        `${API_BASE}/study-material/${material.id}/download`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );

      if (!res.ok) {
        if (res.status === 401) {
          onOpenAuth();
          return;
        }
        if (res.status === 404) {
          onShowToast?.(
            "Downloads are not available on this environment yet. You can still view the sample pages.",
            "info",
          );
          return;
        }
        throw new Error("Download failed");
      }

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `${material.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_ParikshaGPT.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);

      onShowToast?.("Download complete! Saved to your downloads.", "success");
    } catch (err) {
      console.error("Download error:", err);
      onShowToast?.(
        "Download failed. Please check your connection and try again.",
        "error",
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPreview = (material: MaterialItem) => {
    setPreviewItem(material);
    setPreviewPageIndex(0);
    phCapture("study_material_preview_opened", {
      material_id: material.id,
      title: material.title,
    });
  };

  return (
    <div className="study-notes-container">
      <style>{`
        .study-notes-container {
          max-width: 1080px;
          margin: 0 auto;
          padding: 20px 16px 80px;
          font-family: var(--font-sans);
          color: var(--text);
        }

        .sn-header {
          margin-bottom: 28px;
        }

        .sn-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 99px;
          font-size: 11px;
          font-weight: 750;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          background: rgba(16, 185, 129, 0.12);
          color: #059669;
          margin-bottom: 10px;
        }

        .sn-title {
          font-size: clamp(24px, 4vw, 32px);
          font-weight: 850;
          color: var(--text);
          letter-spacing: -0.02em;
          line-height: 1.2;
          margin: 0 0 8px 0;
        }

        .sn-subtitle {
          font-size: 14.5px;
          color: var(--text-sec);
          margin: 0;
          line-height: 1.6;
          max-width: 720px;
        }

        .study-notes-container a.sn-cta-btn, .study-notes-container a.sn-preview-btn { text-decoration: none; min-height: 44px; }
        .study-notes-container :is(a, button, [role="button"]):focus-visible { outline: 3px solid var(--accent, #0f766e); outline-offset: 3px; }
        .sn-magazine-cover-link { position: absolute; inset: 0; z-index: 1; border-radius: inherit; }
        .study-notes-container .sn-magazine-cover-link:focus-visible { outline-offset: -4px; }
        .sn-magazine-library-link { display: inline-flex; gap: 8px; align-items: center; min-height: 44px; margin-top: 8px; color: var(--accent); font-size: 13px; font-weight: 650; text-decoration: none; }
        .sn-magazine-error { color: var(--text-sec); font-size: 13px; line-height: 1.6; }
        .sn-magazine-error button { min-height: 44px; margin-left: 8px; padding: 8px 12px; border: 1px solid var(--border); background: var(--bg-alt); color: var(--text); border-radius: 8px; cursor: pointer; }

        /* Filter Tabs */
        .sn-filter-bar {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 6px;
          margin-bottom: 28px;
          scrollbar-width: none;
        }
        .sn-filter-bar::-webkit-scrollbar { display: none; }

        .sn-filter-btn {
          min-height: 44px;
          border: 1px solid var(--border);
          background: var(--bg);
          color: var(--text-sec);
          padding: 7px 15px;
          border-radius: 99px;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        .sn-filter-btn.active {
          background: var(--text);
          color: var(--bg);
          border-color: var(--text);
        }
        .sn-filter-magazine { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }

        /* Featured Hero Card */
        .sn-featured-card {
          background: var(--bg);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: clamp(20px, 3.5vw, 36px);
          box-shadow: 0 10px 30px -10px rgba(0,0,0,0.06);
          margin-bottom: 36px;
          position: relative;
        }

        .sn-card-grid {
          display: grid;
          grid-template-columns: 280px 1fr;
          gap: clamp(24px, 4vw, 40px);
          align-items: start;
        }

        @media (max-width: 820px) {
          .sn-card-grid {
            grid-template-columns: 1fr;
          }
        }

        /* Book Mockup */
        .sn-book-wrapper {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 14px;
        }

        .sn-book-frame {
          position: relative;
          width: 100%;
          max-width: 280px;
          aspect-ratio: 1 / 1.414;
          border-radius: 14px;
          overflow: hidden;
          background: #ffffff;
          border: 1px solid rgba(0,0,0,0.12);
          box-shadow: 0 16px 36px -10px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(0,0,0,0.04);
          cursor: pointer;
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .sn-book-frame:hover {
          transform: translateY(-4px);
          box-shadow: 0 22px 48px -12px rgba(37, 99, 235, 0.28);
        }

        .sn-book-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
        }

        .sn-book-overlay {
          position: absolute;
          inset: 0;
          background: rgba(15, 23, 42, 0.4);
          backdrop-filter: blur(2px);
          opacity: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          color: #ffffff;
          font-weight: 700;
          font-size: 13px;
          transition: opacity 0.2s ease;
        }
        .sn-book-frame:hover .sn-book-overlay {
          opacity: 1;
        }

        .sn-book-badge {
          position: absolute;
          top: 10px;
          left: 10px;
          background: #10b981;
          color: #ffffff;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          padding: 3px 8px;
          border-radius: 5px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.2);
        }

        .sn-preview-btn {
          width: 100%;
          max-width: 280px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          padding: 10px 16px;
          background: var(--bg-alt);
          border: 1px solid var(--border);
          border-radius: 10px;
          font-size: 13px;
          font-weight: 650;
          color: var(--text);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .sn-preview-btn:hover {
          border-color: #2563eb;
          color: #2563eb;
        }

        /* Content Column */
        .sn-content-col {
          display: flex;
          flex-direction: column;
        }

        .sn-pill-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 10px;
        }

        .sn-cat-tag {
          font-size: 11.5px;
          font-weight: 750;
          padding: 2px 9px;
          border-radius: 6px;
        }

        .sn-card-title {
          font-size: clamp(20px, 3vw, 26px);
          font-weight: 850;
          color: var(--text);
          line-height: 1.25;
          margin: 0 0 8px 0;
        }

        .sn-card-desc {
          font-size: 14px;
          color: var(--text-sec);
          line-height: 1.6;
          margin: 0 0 20px 0;
        }
        .sn-accuracy-note {
          margin: 2px 0 0;
          padding: 10px 12px;
          border-left: 3px solid #f59e0b;
          border-radius: 8px;
          background: rgba(245, 158, 11, 0.09);
          color: var(--text-sec);
          font-size: 12px;
          line-height: 1.55;
        }

        /* 2x2 Feature Grid */
        .sn-features-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 22px;
        }
        @media (max-width: 600px) {
          .sn-features-grid {
            grid-template-columns: 1fr;
          }
        }

        .sn-feat-box {
          background: var(--bg-alt);
          border: 1px solid var(--border);
          border-radius: 12px;
          padding: 12px 14px;
        }
        .sn-feat-title {
          font-size: 12.5px;
          font-weight: 750;
          color: var(--text);
          display: flex;
          align-items: center;
          gap: 6px;
          margin-bottom: 4px;
        }
        .sn-feat-desc {
          font-size: 11.5px;
          color: var(--text-sec);
          line-height: 1.45;
          margin: 0;
        }

        /* Target Exam Chips */
        .sn-exams-wrap {
          margin-bottom: 24px;
        }
        .sn-section-label {
          font-size: 11px;
          font-weight: 750;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--text-tert);
          margin-bottom: 8px;
        }
        .sn-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .sn-chip {
          font-size: 11.5px;
          font-weight: 550;
          padding: 3px 9px;
          border-radius: 6px;
          background: var(--bg-alt);
          border: 1px solid var(--border);
          color: var(--text-sec);
        }

        /* Download Button CTA */
        .sn-cta-btn {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          padding: 14px 24px;
          border-radius: 12px;
          font-size: 14.5px;
          font-weight: 750;
          border: none;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .sn-cta-primary {
          background: #2563eb;
          color: #ffffff;
          box-shadow: 0 8px 24px -4px rgba(37, 99, 235, 0.4);
        }
        .sn-cta-primary:hover {
          background: #1d4ed8;
          transform: translateY(-1px);
        }
        .sn-cta-subtext {
          text-align: center;
          font-size: 12px;
          color: var(--text-tert);
          margin-top: 8px;
        }

        .sn-cta-disabled {
          background: var(--bg-alt);
          color: var(--text-tert);
          border: 1px solid var(--border);
          cursor: not-allowed;
          box-shadow: none;
        }

        /* Top Carousel Navigation */
        .sn-nav-controls {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
          flex-wrap: wrap;
        }
        .sn-nav-arrows {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-left: auto;
        }
        .sn-nav-counter {
          font-size: 12px;
          font-weight: 700;
          color: var(--text-sec);
          margin-right: 4px;
        }
        .sn-nav-arrow-btn {
          width: 44px;
          height: 44px;
          border-radius: 99px;
          border: 1px solid var(--border);
          background: var(--bg);
          color: var(--text);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .sn-nav-arrow-btn:hover {
          border-color: #2563eb;
          color: #2563eb;
          background: var(--bg-alt);
        }

        /* Swipe Indicator Dots */
        .sn-dots-bar {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 8px;
          margin-top: 18px;
          margin-bottom: 36px;
        }
        .sn-dot {
          height: 8px;
          border-radius: 99px;
          border: none;
          cursor: pointer;
          padding: 0;
          transition: all 0.2s ease;
        }

        /* Bottom Deck Strip */
        .sn-deck-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
          margin-top: 14px;
        }
        @media (max-width: 860px) {
          .sn-deck-grid {
            display: flex;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            padding-bottom: 8px;
            scrollbar-width: none;
          }
          .sn-deck-grid::-webkit-scrollbar { display: none; }
          .sn-deck-card {
            min-width: 220px;
            scroll-snap-align: start;
          }
        }
        .sn-deck-card {
          background: var(--bg);
          border: 1px solid var(--border);
          border-radius: 14px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .sn-deck-card:hover {
          border-color: #2563eb;
          transform: translateY(-2px);
        }
        .sn-deck-card.active {
          border-color: #2563eb;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.25);
          background: var(--bg-alt);
        }

        .sn-native-dialog { margin:auto; padding:0; width:min(840px,calc(100vw - 24px)); max-width:calc(100vw - 24px); max-height:calc(100dvh - 24px); border:0; border-radius:20px; background:var(--bg); color:var(--text); }
        .sn-native-dialog::backdrop { background:rgba(15,23,42,.78); backdrop-filter:blur(8px); }
        .sn-native-dialog .sn-modal-card { width:100%; max-height:calc(100dvh - 24px); }
        /* Preview Modal */
        .sn-modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1200;
          background: rgba(15, 23, 42, 0.78);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .sn-modal-card {
          width: min(840px, 100%);
          max-height: 92vh;
          background: var(--bg);
          border-radius: 20px;
          border: 1px solid var(--border);
          box-shadow: 0 25px 70px rgba(0,0,0,0.4);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .sn-modal-header {
          padding: 14px 20px;
          border-bottom: 1px solid var(--border);
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: var(--bg-alt);
        }
        .sn-modal-body {
          flex: 1;
          overflow-y: auto;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          background: rgba(0,0,0,0.03);
        }
        .sn-modal-img {
          max-width: 100%;
          max-height: 65vh;
          border-radius: 8px;
          box-shadow: 0 12px 30px rgba(0,0,0,0.18);
          object-fit: contain;
        }
        .sn-modal-footer {
          padding: 14px 20px;
          border-top: 1px solid var(--border);
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          background: var(--bg);
        }
      `}</style>

      {/* Header */}
      <div className="sn-header">
        <div className="sn-badge">
          <Sparkles size={13} />
          Free Revision Resources
        </div>
        <h1 className="sn-title">Study Material &amp; Master Notes</h1>
        <p className="sn-subtitle">
          {MAGAZINES_ENABLED ? <>Visual revision handbooks, official PYQ blueprints and current affairs magazines. Download available handbooks or read magazines online.</> : <>
            Hand-crafted visual revision handbooks, comparative cheat sheets, and official PYQ blueprints. Free to download for all registered <strong style={{ color: "var(--text)" }}>ParikshaGPT</strong> aspirants.
          </>}
        </p>
      </div>

      {magazineError && <p className="sn-magazine-error" role="status">{magazineError}<button onClick={retryMagazines}>Retry magazines</button></p>}

      {missingMagazine && <p className="sn-magazine-error" role="status">This magazine is no longer available. Choose another resource below.</p>}
      {waitingForMagazine ? <p className="sn-magazine-error" role="status">Loading magazine details…</p> : <>
      {/* Carousel Navigation Bar */}
      <div className="sn-nav-controls">
        {/* Quick-switch Category Pills */}
        <div className="sn-filter-bar" ref={filterBarRef} style={{ margin: 0 }}>
          {materials.map((item, idx) => {
            const active = activeIdx === idx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveId(item.id)}
                aria-pressed={active}
                className={`sn-filter-btn ${item.readerSlug ? "sn-filter-magazine" : ""} ${active ? "active" : ""}`}
                title={item.readerSlug ? item.title : undefined}
              >
                {item.readerSlug && `📖 ${item.title}`}
                {item.category === "biology" &&
                  `🧬 Biology (${item.status === "available" ? "Available" : "Coming Soon"})`}
                {item.category === "physics" &&
                  `⚡ Physics (${item.status === "available" ? "Available" : "Coming Soon"})`}
                {item.category === "chemistry" &&
                  `🧪 Chemistry (${item.status === "available" ? "Available" : "Coming Soon"})`}
                {item.category === "current-affairs" && !item.readerSlug &&
                  `📰 PIB Monthly (${item.status === "available" ? "Available" : "Coming Soon"})`}
                {item.category === "exam-analysis" &&
                  `🎯 SI PYQ Analysis (${item.status === "available" ? "Available" : "Coming Soon"})`}
                {item.category === "history" &&
                  `🏛️ Telangana (${item.status === "available" ? "Available" : "Coming Soon"})`}
              </button>
            );
          })}
        </div>

        {/* Next / Prev Controls */}
        <div className="sn-nav-arrows">
          <span className="sn-nav-counter">
            {activeIdx + 1} / {materials.length}
          </span>
          <button
            type="button"
            className="sn-nav-arrow-btn"
            onClick={handlePrev}
            aria-label="Previous handbook"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="sn-nav-arrow-btn"
            onClick={handleNext}
            aria-label="Next handbook"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Swipeable Slide Card */}
      <div
        className="sn-featured-card"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{ userSelect: "none" }}
      >
        <div className="sn-card-grid">
          {/* Left: Book Cover Mockup & Preview */}
          <div className="sn-book-wrapper">
            <div
              className="sn-book-frame"
              onClick={() => {
                if (current.previewImages.length > 0) {
                  handleOpenPreview(current);
                }
              }}
              style={{
                cursor:
                  current.previewImages.length > 0 ? "pointer" : "default",
              }}
              title={
                current.previewImages.length > 0
                  ? "Click to preview sample pages"
                  : current.title
              }
            >
              {current.readerSlug ? <MagazineCover slug={current.readerSlug} title={current.title} className="sn-book-img" loading="eager" /> : <img
                src={current.coverImage} alt={current.title} className="sn-book-img" loading="eager"
              />}
              {current.readerSlug && <a href={readerHref(current.readerSlug)} className="sn-magazine-cover-link" aria-label={`Read ${current.title} online`} />}
              <div
                className="sn-book-badge"
                style={{
                  background:
                    current.status === "available"
                      ? "#10b981"
                      : current.categoryColor,
                }}
              >
                {current.status === "available"
                  ? `${current.pages} Pages • ${current.readerSlug && !MAGAZINE_SALES_ENABLED ? "Online" : "PDF"}`
                  : "COMING SOON"}
              </div>

              {current.previewImages.length > 0 && (
                <div className="sn-book-overlay">
                  <Eye size={18} />
                  <span>Preview Pages</span>
                </div>
              )}
            </div>

            {current.readerSlug ? <a className="sn-preview-btn" href={readerHref(current.readerSlug)}><Eye size={15} /><span>Read {current.samplePages} Sample Pages</span></a> : current.previewImages.length > 0 ? (
              <button
                type="button"
                className="sn-preview-btn"
                onClick={() => handleOpenPreview(current)}
              >
                <Eye size={15} />
                <span>View Sample Pages</span>
              </button>
            ) : (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-tert)",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Clock size={13} />
                <span>Sample preview coming soon</span>
              </div>
            )}
          </div>

          {/* Right: Metadata & Actions */}
          <div className="sn-content-col">
            <div className="sn-pill-row">
              <span
                className="sn-cat-tag"
                style={{
                  background: `${current.categoryColor}18`,
                  color: current.categoryColor,
                }}
              >
                {current.categoryLabel}
              </span>
              <span style={{ fontSize: 12, color: "var(--text-tert)" }}>•</span>
              <span
                style={{
                  fontSize: 12,
                  color: "var(--text-sec)",
                  fontWeight: 600,
                }}
              >
                {current.fileSize}
              </span>
              <span style={{ fontSize: 12, color: "var(--text-tert)" }}>•</span>
              <span
                style={{
                  fontSize: 12,
                  color:
                    current.status === "available"
                      ? "#10b981"
                      : "var(--text-tert)",
                  fontWeight: 700,
                }}
              >
                {current.status === "available"
                  ? (current.readerSlug ? "Free preview" : "100% Free")
                  : "In Preparation"}
              </span>
            </div>

            <h2 className="sn-card-title">{current.title}</h2>
            <p className="sn-card-desc">{current.description}</p>
            {current.accuracyNote && (
              <p className="sn-accuracy-note">{current.accuracyNote}</p>
            )}

            {/* 2x2 Feature Highlights */}
            <div className="sn-features-grid">
              {current.features.map((feat, idx) => (
                <div key={idx} className="sn-feat-box">
                  <div className="sn-feat-title">
                    <span>{feat.icon}</span>
                    <span>{feat.title}</span>
                  </div>
                  <p className="sn-feat-desc">{feat.desc}</p>
                </div>
              ))}
            </div>

            {/* Target Exams */}
            {current.examTags.length > 0 && <div className="sn-exams-wrap">
              <div className="sn-section-label">Target Exams:</div>
              <div className="sn-chips">
                {current.examTags.map((tag) => (
                  <span key={tag} className="sn-chip">
                    {tag}
                  </span>
                ))}
              </div>
            </div>}

            {/* Action CTA Button */}
            {current.readerSlug ? <div>
              <a className="sn-cta-btn sn-cta-primary" href={readerHref(current.readerSlug)}><BookOpen size={18} /><span>{MAGAZINE_SALES_ENABLED ? 'Preview & buy PDF · ₹49' : 'Read magazine online'}</span><ArrowRight size={17} /></a>
              <div className="sn-cta-subtext">{MAGAZINE_SALES_ENABLED ? 'Free sample, one-time purchase and your own watermarked PDF. No invitations needed.' : `Preview free. Invite two new friends who verify their email to unlock all ${current.pages} pages.`}</div>
            </div> : current.status === "available" ? (
              user ? (
                <div>
                  <button
                    type="button"
                    className="sn-cta-btn sn-cta-primary"
                    onClick={() => handleDownload(current)}
                    disabled={downloading}
                  >
                    <Download size={18} />
                    <span>
                      {downloading
                        ? "Preparing Download..."
                        : `Download Free PDF (${current.fileSize})`}
                    </span>
                  </button>
                  <div className="sn-cta-subtext">
                    Verified high-resolution PDF with printable layout.
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    className="sn-cta-btn sn-cta-primary"
                    onClick={onOpenAuth}
                  >
                    <Lock size={17} />
                    <span>
                      Sign In to Download Free PDF ({current.fileSize})
                    </span>
                  </button>
                  <div className="sn-cta-subtext">
                    Free instant unlock upon signing in with your Google
                    account.
                  </div>
                </div>
              )
            ) : (
              <div>
                <button
                  type="button"
                  disabled
                  className="sn-cta-btn sn-cta-disabled"
                >
                  <Clock size={16} />
                  <span>Curating Questions &amp; Traps — Coming Soon</span>
                </button>
                <div className="sn-cta-subtext">
                  This handbook is in active curation. Swipe or click another
                  subject to explore.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Swipe Indicator Dots */}
      <div className="sn-dots-bar">
        {materials.map((item, dotIdx) => (
          <button
            key={dotIdx}
            type="button"
            onClick={() => setActiveId(item.id)}
            aria-label={`Go to slide ${dotIdx + 1}`}
            className="sn-dot"
            style={{
              width: activeIdx === dotIdx ? 24 : 8,
              background: activeIdx === dotIdx ? "#2563eb" : "var(--border)",
            }}
          />
        ))}
      </div>

      </>}

      {/* Horizontal Deck Overview Strip */}
      <div style={{ marginTop: 24 }}>
        <div className="sn-section-label">
          All Available &amp; Upcoming Handbooks:
        </div>
        <div className="sn-deck-grid">
          {materials.map((item, idx) => {
            const isSelected = activeIdx === idx;
            return (
              <div
                key={item.id}
                role="button" tabIndex={0} aria-label={`Select ${item.title}`} aria-pressed={isSelected}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActiveId(item.id); } }}
                className={`sn-deck-card ${isSelected ? "active" : ""}`}
                onClick={() => setActiveId(item.id)}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 750,
                      color: item.categoryColor,
                      background: `${item.categoryColor}15`,
                      padding: "2px 7px",
                      borderRadius: 4,
                    }}
                  >
                    {item.categoryLabel.split(" ")[0]}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color:
                        item.status === "available"
                          ? "#059669"
                          : "var(--text-tert)",
                      background:
                        item.status === "available"
                          ? "rgba(16, 185, 129, 0.12)"
                          : "var(--bg-alt)",
                      padding: "2px 6px",
                      borderRadius: 4,
                    }}
                  >
                    {item.status === "available" ? "Available" : "Coming Soon"}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <div
                    style={{
                      width: 44,
                      height: 60,
                      borderRadius: 6,
                      overflow: "hidden",
                      flexShrink: 0,
                      border: "1px solid var(--border)",
                      background: "#fff",
                    }}
                  >
                    {item.readerSlug ? <MagazineCover slug={item.readerSlug} title={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <img
                      src={item.coverImage} alt={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />}
                  </div>
                  <div>
                    <h4
                      style={{
                        margin: "0 0 3px 0",
                        fontSize: 12.5,
                        fontWeight: 750,
                        color: "var(--text)",
                        lineHeight: 1.25,
                      }}
                    >
                      {item.title.split("—")[0].trim()}
                    </h4>
                    <span style={{ fontSize: 11, color: "var(--text-tert)" }}>
                      {item.pages} Pages • {item.fileSize}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {MAGAZINES_ENABLED && magazines.length > 0 && <a className="sn-magazine-library-link" href="/magazines">Browse all magazines <ArrowRight size={16} /></a>}

      {/* Interactive In-App Page Preview Modal */}
      <dialog
        ref={previewDialog}
        className="sn-native-dialog"
        aria-labelledby="sn-preview-title"
        onClose={() => setPreviewItem(null)}
      >
        {previewItem && (
          <div className="sn-modal-card" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="sn-modal-header">
              <div>
                <div
                  id="sn-preview-title"
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: "var(--text)",
                  }}
                >
                  {previewItem.title}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-sec)",
                    marginTop: 2,
                  }}
                >
                  Sample Page {previewPageIndex + 1} of{" "}
                  {previewItem.previewImages.length}:{" "}
                  {previewItem.previewImages[previewPageIndex]?.label}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close sample preview"
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-tert)",
                  cursor: "pointer",
                  padding: 6,
                  borderRadius: 8,
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body: High Res Page Image */}
            <div className="sn-modal-body">
              {previewItem.previewImages[previewPageIndex] && (
                <img
                  src={previewItem.previewImages[previewPageIndex].src}
                  alt={previewItem.previewImages[previewPageIndex].label}
                  className="sn-modal-img"
                />
              )}
            </div>

            {/* Modal Footer */}
            <div className="sn-modal-footer">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  disabled={previewPageIndex === 0}
                  onClick={() => setPreviewPageIndex((p) => Math.max(0, p - 1))}
                  style={{
                    background: "var(--bg-alt)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "6px 12px",
                    cursor: previewPageIndex === 0 ? "not-allowed" : "pointer",
                    opacity: previewPageIndex === 0 ? 0.4 : 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12.5,
                    color: "var(--text)",
                  }}
                >
                  <ChevronLeft size={16} /> Prev
                </button>

                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "var(--text-sec)",
                  }}
                >
                  {previewPageIndex + 1} / {previewItem.previewImages.length}
                </span>

                <button
                  type="button"
                  disabled={
                    previewPageIndex === previewItem.previewImages.length - 1
                  }
                  onClick={() =>
                    setPreviewPageIndex((p) =>
                      Math.min(previewItem.previewImages.length - 1, p + 1),
                    )
                  }
                  style={{
                    background: "var(--bg-alt)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "6px 12px",
                    cursor:
                      previewPageIndex === previewItem.previewImages.length - 1
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      previewPageIndex === previewItem.previewImages.length - 1
                        ? 0.4
                        : 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12.5,
                    color: "var(--text)",
                  }}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>

              <div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewItem(null);
                      handleDownload(previewItem);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 18px",
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Download size={15} />
                    <span>
                      Download Full {previewItem.pages}-Page PDF (
                      {previewItem.fileSize})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewItem(null);
                      onOpenAuth();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 18px",
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Lock size={15} />
                    <span>Sign In to Download Full PDF</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
