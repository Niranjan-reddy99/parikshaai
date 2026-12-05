import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { type AppUser, type View } from '../types';
import { phCapture } from '../lib/posthog';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE } from '../lib/api';
import { Chiluka } from '../components/mascot/Chiluka';
import '../styles/play/study-material.css';

/* Free study notes in the "Play" design, shared by phone and laptop. Class prefix: sm-. */

interface StudyMaterialViewProps {
  user: AppUser | null;
  setView: (view: View) => void;
  onOpenAuth: () => void;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface ChapterInfo {
  number: string;
  title: string;
  subtopics: string;
}

interface MaterialItem {
  id: string;
  title: string;
  category: 'biology' | 'physics' | 'chemistry' | 'history' | 'current-affairs' | 'exam-analysis';
  categoryLabel: string;
  categoryColor: string;
  pages: number;
  fileSize: string;
  coverImage: string;
  examTags: string[];
  tagline: string;
  description: string;
  accuracyNote?: string;
  status: 'available' | 'coming_soon';
  chapters: ChapterInfo[];
  features: { title: string; desc: string; icon: string }[];
  previewImages: { label: string; src: string }[];
}

const STUDY_MATERIALS: MaterialItem[] = [
  {
    id: 'biology-master-notes',
    title: 'Biology — Complete Master Revision Notes',
    category: 'biology',
    categoryLabel: 'Biology & Life Sciences',
    categoryColor: '#10b981',
    pages: 22,
    fileSize: '7.2 MB',
    coverImage: '/study-material/biology_cover.png',
    examTags: ['SSC CGL / CHSL', 'RRB NTPC', 'APPSC Group 1 & 2', 'TSPSC Group 1, 2, 3', 'Police SI', 'UPSC Prelims'],
    tagline: 'Hand-crafted visual revision guide with 4-color pedagogy and 40 golden exam one-liners.',
    description: 'Designed specifically for rapid revision before competitive exams. Synthesizes 1,000+ NCERT facts into structured tables, comparative trap callouts, and memory hooks.',
    status: 'available',
    features: [
      { title: '4-Color Learning Taxonomy', desc: 'Yellow for Core Facts, Green for Organs, Pink for Defects, Blue for Critical Data', icon: '🎨' },
      { title: 'Examiner Trap Warnings', desc: '"Don\'t Confuse" comparative callouts targeting high-frequency trick options', icon: '⚠️' },
      { title: 'High-Retention Mnemonics', desc: 'Proven memory hooks like D-T-K, P-F-A-N, and "In(sulin) sinks sugar"', icon: '💡' },
      { title: '40 Golden Master One-Liners', desc: 'Rapid-fire static GK summary for 30-minute revision the night before exams', icon: '⚡' },
    ],
    chapters: [
      { number: '01', title: 'Cell Biology — Unit of Life', subtopics: 'Cell theory, Organelles structure & function, Mitosis vs Meiosis' },
      { number: '02', title: 'Genetics & Heredity', subtopics: 'Mendel\'s Laws, DNA vs RNA, High-yield Genetic Disorders' },
      { number: '03', title: 'Human Physiology — I', subtopics: 'Digestive enzymes, Circulatory system, Heart chambers, Blood groups' },
      { number: '04', title: 'Human Physiology — II', subtopics: 'Respiratory pathway, Excretory system & Nephron, Body fluids' },
      { number: '05', title: 'Human Physiology — III', subtopics: 'Nervous system, Glands & Hormones, Skeletal & Muscular systems' },
      { number: '06', title: 'Sense Organs & Reproduction', subtopics: 'Eye defects & lenses, Ear ossicles, Embryology & Contraception' },
      { number: '07', title: 'Plant Science & Classification', subtopics: '5-Kingdom Whittaker, Cryptogams to Phanerogams, Plant tissues' },
      { number: '08', title: 'Plant Physiology & Economic Botany', subtopics: 'Photosynthesis dark/light reactions, Phytohormones, Plant drugs' },
      { number: '09', title: 'Animal Kingdom & Zoology', subtopics: '9 Phyla unique features, Venomous snakes, Human evolution timeline' },
      { number: '10', title: 'Biomolecules & Nutrition', subtopics: 'Carbohydrates, 20 Amino acids, Saturated vs Trans fats, Enzymes' },
      { number: '11', title: 'Vitamins & Minerals Tables', subtopics: 'Fat vs Water soluble, Deficiency diseases, Daily food sources' },
      { number: '12', title: 'Health, Immunity & Static GK', subtopics: 'Bacterial/Viral/Protozoan pathogens, Vaccines, 40 Master One-Liners' },
    ],
    previewImages: [
      { label: 'Cover & Full Syllabus Index', src: '/study-material/preview/p1_cover.png' },
      { label: 'Cell Biology & Organelles', src: '/study-material/preview/p2_cell.png' },
      { label: 'Human Physiology (Circulatory & Digestive)', src: '/study-material/preview/p4_physiology.png' },
      { label: 'Biomolecules & Nutrition Tables', src: '/study-material/preview/p14_nutrition.png' },
      { label: '40 Golden Rapid-Revision One-Liners', src: '/study-material/preview/p22_oneliners.png' },
    ],
  },
  {
    id: 'physics-master-notes',
    title: 'Physics — Complete Master Revision Notes',
    category: 'physics',
    categoryLabel: 'Physics & Applied Sciences',
    categoryColor: '#3b82f6',
    pages: 25,
    fileSize: '14.9 MB',
    coverImage: '/study-material/physics_cover.png',
    examTags: ['State PSCs', 'SSC CGL / CHSL / CPO', 'RRB NTPC / JE', 'Defence & UPSC Prelims'],
    tagline: 'v4.0 Concept + Application + Trap Edition across all 8 Core Physics Modules.',
    description: 'Complete 25-page handbook synthesizing Units & Dimensions, Mechanics, Gravitation, Thermodynamics, Wave Motion, Optics, Electricity, Quantum, and Scientific Instruments.',
    status: 'available',
    features: [
      { title: '7 Fundamental SI Units & Constants', desc: 'Base dimensions, derived SI units, and astronomical units (Parsec > Ly > AU)', icon: '📐' },
      { title: 'Examiner Trap Warnings', desc: 'Current is scalar, Parsec is distance not time, CSL mass limit', icon: '⚠️' },
      { title: 'Newton\'s Laws & Mechanics', desc: 'Kinematics formulas, inertia, impulse (F·Δt = Δp), and action-reaction examples', icon: '🍎' },
      { title: '30-Second Fast Revision Strips', desc: 'High-frequency exam triggers & 1-liner triggers on every single page', icon: '⚡' },
    ],
    chapters: [
      { number: '01', title: 'Units, Measurements & Constants', subtopics: '7 Fundamental SI units, derived units, dimensional formulas, scalars vs vectors vs tensors' },
      { number: '02', title: 'Mechanics, Motion & Conservation Laws', subtopics: 'Distance vs displacement, acceleration, Newton\'s 3 laws, impulse & momentum' },
      { number: '03', title: 'Work, Elasticity & Gravitation', subtopics: 'Energy, Hooke\'s law, acceleration due to gravity, Kepler\'s laws, satellites' },
      { number: '04', title: 'Fluids, Heat & Thermodynamics', subtopics: 'Pressure, Archimedes principle, gas laws, latent heat' },
      { number: '05', title: 'SHM, Waves & Sound', subtopics: 'Simple pendulum, EM spectrum, echo, seismic waves' },
      { number: '06', title: 'Optics & Vision', subtopics: 'Mirrors, lenses, TIR, dispersion, scattering, eye defects' },
      { number: '07', title: 'Electricity to Astrophysics', subtopics: 'Current, magnetism, quantum, nuclear, atomic models' },
      { number: '08', title: 'Scientific Instruments & Discoveries', subtopics: 'Master instrument-use table, scientists, years and inventions' },
    ],
    previewImages: [
      { label: 'Cover & 8-Section Master Index', src: '/study-material/preview/physics_p1.png' },
      { label: 'Units, Measurements & Constants', src: '/study-material/preview/physics_p2.png' },
      { label: 'Gravitation & Variations of g', src: '/study-material/preview/physics_p8.png' },
      { label: 'Optics, Light, Dispersion & Scattering', src: '/study-material/preview/physics_p16.png' },
      { label: 'Nuclear Fission, Fusion & Stars', src: '/study-material/preview/physics_p21.png' },
    ],
  },
  {
    id: 'chemistry-master-notes',
    title: 'Chemistry — Complete Master Revision Notes',
    category: 'chemistry',
    categoryLabel: 'Chemistry & Materials',
    categoryColor: '#10b981',
    pages: 21,
    fileSize: '12.7 MB',
    coverImage: '/study-material/chemistry_cover.png',
    examTags: ['APPSC / TSPSC / BPSC / UPPCS', 'SSC CGL', 'RRB NTPC', 'UPSC Prelims'],
    tagline: 'High-Yield Master Guide with 10 Sections, 20+ Master Tables & Tyndall Effect breakdown.',
    description: 'Complete 21-page handbook covering States of Matter, Atomic Models, Periodic Trends, Chemical Bonding, Acids & Bases, Metallurgy, Organic Chemistry, and Environmental Pollution.',
    status: 'available',
    features: [
      { title: '5 States of Matter & Energy Trends', desc: 'Solid, Liquid, Gas, Plasma & BEC with intermolecular force and kinetic energy trends', icon: '🧊' },
      { title: 'Colloids & Tyndall Effect Guide', desc: 'True solution (<1nm) vs Colloid (1–100nm) vs Suspension (>100nm)', icon: '🧪' },
      { title: 'High-Retention Mnemonics', desc: 'C-N-A-D I Sublimation hook (Camphor, Naphthalene, NH₄Cl, Dry Ice, Iodine)', icon: '💡' },
      { title: '9 Separation Techniques Chart', desc: 'Evaporation, Centrifugation, Fractional Distillation & Chromatography', icon: '⚗️' },
    ],
    chapters: [
      { number: '01', title: 'Matter, States & Separation Techniques', subtopics: 'Five states of matter, Tyndall effect, Sublimation mnemonics, separation chart' },
      { number: '02', title: 'Atomic Structure & Models', subtopics: 'Subatomic particles, Thomson, Rutherford, Bohr models' },
      { number: '03', title: 'Periodic Table & Trends', subtopics: 'Evolution, Mendeleev, Modern table, periodic trends & special elements' },
      { number: '04', title: 'Chemical Bonding & Molecular Structure', subtopics: 'Ionic, Covalent, Coordinate, Hydrogen bonding' },
      { number: '05', title: 'Acids, Bases, Salts & Indicators', subtopics: 'Arrhenius, Bronsted, Lewis, pH scale, natural & synthetic indicators' },
      { number: '06', title: 'Metals, Non-Metals & Metallurgy', subtopics: 'Ores, calcination, roasting, alloys & corrosion' },
      { number: '07', title: 'Organic Chemistry & Hydrocarbons', subtopics: 'Carbon versatility, alkanes, alkenes, functional groups & polymers' },
      { number: '08', title: 'Everyday Chemistry & Fuels', subtopics: 'Calorific value, LPG, CNG, soaps, detergents & explosives' },
      { number: '09', title: 'Chemical Reactions & Electrochemistry', subtopics: 'Types of reactions, redox, oxidation numbers, galvanic cells' },
      { number: '10', title: 'Environmental Chemistry & Pollution', subtopics: 'Smog, acid rain, greenhouse effect, ozone depletion' },
    ],
    previewImages: [
      { label: 'Cover & Target Govt Examinations', src: '/study-material/preview/chemistry_p1.png' },
      { label: 'States of Matter & Colloidal Solutions', src: '/study-material/preview/chemistry_p3.png' },
      { label: 'Evolution of Periodic Table & Trends', src: '/study-material/preview/chemistry_p7.png' },
      { label: 'pH Scale, Indicators & Neutralization', src: '/study-material/preview/chemistry_p11.png' },
      { label: 'Environmental Pollutants & Water Hardness', src: '/study-material/preview/chemistry_p20.png' },
    ],
  },
  {
    id: 'pib-september-2026-notes',
    title: 'PIB Monthly Revision Notes — September 2026',
    category: 'current-affairs',
    categoryLabel: 'PIB & Current Affairs',
    categoryColor: '#0284c7',
    pages: 29,
    fileSize: '4.5 MB',
    coverImage: '/study-material/pib_september_2026_cover.png',
    examTags: ['UPSC Prelims', 'State PSCs (APPSC / TSPSC / UPPCS / BPSC)', 'SSC CGL / CHSL', 'RBI Grade B / Regulatory', 'Defence & CAPF'],
    tagline: 'Exam-centric 29-page monthly revision notes with 47 PIB topics, 25+ schemes matrix, and 24 practice MCQs.',
    description: 'Synthesizes all essential Press Information Bureau releases from September 2026 into 8 core thematic modules, exam-pin recall lines, rapid-fire statistical triggers, a complete Schemes-at-a-Glance master table, and 24 practice MCQs with solutions.',
    status: 'available',
    features: [
      { title: '47 Thematic Topic Modules', desc: 'Economy, Sci-Tech, Energy, Infrastructure, Agriculture, Social Sector, Polity & Security', icon: '📰' },
      { title: 'Exam-Pin Memory Triggers', desc: 'Dedicated "Exam pin" one-liner summaries on every single topic for rapid night-before recall', icon: '📌' },
      { title: 'Schemes at a Glance Matrix', desc: 'Launch dates, nodal ministries, financial outlays, and key facts across 25+ government initiatives', icon: '🏛️' },
      { title: 'Rapid-Fire Stats & 24 MCQs', desc: 'High-frequency economic indicators, September calendar, and 24 exam-tested MCQs with solutions', icon: '⚡' },
    ],
    chapters: [
      { number: '01', title: 'Economy & Business (7 Topics)', subtopics: 'GDP Q1 2026-27 (7.8%), 12 Yrs Make in India, Districts as Export Hubs (DEH), ECLGS 5.0, NSWS, Bharat Maritime Insurance Pool (BMIP), Global Fintech Fest 2026 & DPI' },
      { number: '02', title: 'Science, Tech & Industry (4 Topics)', subtopics: 'Semicon 2.0 (₹1.27L cr) & ECMS, Data Centres & Tax Holiday, IMEI Tampering & Telecom Act 2023, WAVES OTT & MyWAVES' },
      { number: '03', title: 'Energy, Environment & Infrastructure (7 Topics)', subtopics: 'Geothermal Energy (Puga Valley), Green Highways & NH-GCI, Domestic PNG Incentive, Clean Air: NCAP & CAQM, Water Security (JSJB, IIWW, Namami Gange), Swachh Bharat & SHS 2026, PMKKKY & DMF' },
      { number: '04', title: 'Agriculture, Rural & Fisheries (5 Topics)', subtopics: 'Jute Golden Fibre & MSP, PM Kisan Maandhan (PM-KMY), Decentralised Grain Storage & PACS, PM Matsya Sampada (PMMSY), Bamboo & DAY-NRLM Community Cadres' },
      { number: '05', title: 'Social Sector, Health & Education (6 Topics)', subtopics: 'AB PM-JAY 70+ Expansion, PMAY-U 2.0 (4 Verticals), Poshan Maah 2026 & Janaushadhi, PM Vishwakarma (18 Trades), DDU-GKY 2.0 & PM-AJAY, PM SHRI Schools & ULLAS' },
      { number: '06', title: 'Polity, Governance, Security & IR (4 Topics)', subtopics: '18th BRICS Summit (New Delhi), UPSC Centenary (1926–2026), Bankers\' Books Evidence Act 2026, Vibrant Villages Programme (VVP-I & II)' },
      { number: '07', title: 'Culture, Tourism & Days (2 Topics)', subtopics: 'World Tourism Day 2026 (AI in Tourism), 72nd National Film Awards & India Cine Hub' },
      { number: '08', title: 'PIB Deep Dives, Master Matrix & 24 MCQs', subtopics: 'Samudra Manthan, Bio-CNG, Dumpsite Biomining, Water+, Schemes at a Glance Table, September Calendar, Rapid-Fire Numbers & 24 Practice Questions' },
    ],
    previewImages: [
      { label: 'Cover & Topic Overview', src: '/study-material/preview/pib_sep_p1.png' },
      { label: 'Economy: Global Fintech Fest & DPI', src: '/study-material/preview/pib_sep_p4.png' },
      { label: 'Science & Tech: Semicon 2.0 & ECMS', src: '/study-material/preview/pib_sep_p5.png' },
      { label: 'Energy & Water: JSJB & Swachhata Hi Seva', src: '/study-material/preview/pib_sep_p9.png' },
      { label: 'Schemes at a Glance Master Matrix', src: '/study-material/preview/pib_sep_p23.png' },
      { label: 'Practice Questions (12 Exam MCQs)', src: '/study-material/preview/pib_sep_p25.png' },
    ],
  },
  {
    id: 'telangana-si-pyq-analysis-2022',
    title: 'Telangana SI — Arithmetic & Reasoning PYQ Analysis',
    category: 'exam-analysis',
    categoryLabel: 'TSLPRB SI / Previous-Year Analysis',
    categoryColor: '#0f766e',
    pages: 50,
    fileSize: '1.0 MB',
    coverImage: '/study-material/telangana_si_pyq_analysis_cover.svg',
    examTags: ['TSLPRB SI Prelims', 'Telangana Police', 'State Police Exams'],
    tagline: '897 questions from six SI papers — know what to study, attempt first, and leave for later.',
    description: 'A 50-page previous-year analysis of Telangana SI Arithmetic and Reasoning papers from 2016, 2018, 2022, and 2023. It maps focus topics, recurring patterns, attempt strategy, question levels, and the source-question bank.',
    accuracyNote: 'Study-aid notice: this analysis was prepared from available source data. Although reviewed, occasional transcription or classification errors may remain. Verify exam-critical details with the original question paper and report any issue to ParikshaGPT.',
    status: 'available',
    features: [
      { title: '897 Questions, Six Papers', desc: 'Analysis covers 2016, 2018, 2022, and 2023 Telangana SI papers', icon: '🧭' },
      { title: '30 Topics & 81 Patterns', desc: 'Prioritise recurring Arithmetic and Reasoning areas by actual question frequency', icon: '📊' },
      { title: 'Attempt Strategy', desc: 'Separate easy, medium, and hard questions to manage time under pressure', icon: '🎯' },
      { title: 'Source Question Bank', desc: 'Review each listed question with its level and preparation guidance', icon: '✅' },
    ],
    chapters: [
      { number: '01', title: 'Focus Topics', subtopics: 'Ranked Arithmetic and Reasoning topics by question frequency across six papers' },
      { number: '02', title: 'Exam Patterns', subtopics: 'Repeated patterns and the time they generally demand' },
      { number: '03', title: 'Attempt Strategy', subtopics: 'Easy, medium, and hard question selection for the exam hall' },
      { number: '04', title: 'Question Bank & Data Notes', subtopics: 'Source questions, levels, guidance, and how the analysis was counted' },
    ],
    previewImages: [],
  },
  {
    id: 'telangana-movement-notes',
    title: 'Telangana Movement & State Formation (1948–2014)',
    category: 'history',
    categoryLabel: 'State Specific / Telangana',
    categoryColor: '#f59e0b',
    pages: 35,
    fileSize: '8.4 MB',
    coverImage: '/study-material/telangana_cover.svg',
    examTags: ['TSPSC Group 1, 2, 3, 4', 'TSLPRB SI & Constable'],
    tagline: 'Complete chronological blueprint of Phase I, II & III with official committees.',
    description: 'Comprehensive timeline from Operation Polo (1948), 1952 Mulki Agitation, Gentlemen\'s Agreement, 1969 Agitation, GO 36, to 2014 State Formation.',
    status: 'coming_soon',
    features: [
      { title: 'Committee Recommendation Matrix', desc: 'Wanchoo, Vashishta Bhargava, and Kumarayya committees comparison', icon: '🏛️' },
      { title: 'Official Orders & Accords', desc: 'GO 36, Eight-Point & Five-Point Formulae, 32nd Amendment', icon: '📜' },
      { title: 'Phase I to III Chronology', desc: 'Exact dates, martyrs, student leaders, and literary poets catalog', icon: '📅' },
    ],
    chapters: [
      { number: '01', title: 'Phase I: The Idea of Telangana', subtopics: 'Hyderabad State (1948), Mulki rules, 1956 Gentlemen\'s Agreement' },
      { number: '02', title: '1969 Agitation & GO 36', subtopics: 'Ravindranath fast, GO 36 repatriation, Wanchoo & Bhargava reports' },
      { number: '03', title: 'Phase II: Mobilisational Phase', subtopics: 'Jai Andhra movement, 6-Point formula, Mass organisations' },
      { number: '04', title: 'Phase III: Towards State Formation', subtopics: '2001–2014 Agitation, Srikrishna Committee, AP Reorganisation Act' },
    ],
    previewImages: [],
  },
];

const SHORT_LABEL: Record<MaterialItem['category'], string> = {
  biology: 'Biology',
  physics: 'Physics',
  chemistry: 'Chemistry',
  'current-affairs': 'PIB monthly',
  'exam-analysis': 'SI paper analysis',
  history: 'Telangana',
};
const CATEGORY_ICON: Record<MaterialItem['category'], string> = {
  biology: '🧬', physics: '⚡', chemistry: '🧪', 'current-affairs': '📰', 'exam-analysis': '🎯', history: '🏛️',
};
const CHAPTER_PREVIEW = 4;

export function StudyMaterialView({ user, setView: _setView, onOpenAuth, onShowToast }: StudyMaterialViewProps) {
  const { getApiToken } = useAuth();
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [downloading, setDownloading] = useState(false);
  const [showAllChapters, setShowAllChapters] = useState(false);

  const current = STUDY_MATERIALS[activeIdx];
  const available = current.status === 'available';
  const hasPreview = current.previewImages.length > 0;
  const chapters = showAllChapters ? current.chapters : current.chapters.slice(0, CHAPTER_PREVIEW);

  const select = (idx: number) => {
    setActiveIdx(idx);
    setShowAllChapters(false);
  };
  const handleNext = () => select((activeIdx + 1) % STUDY_MATERIALS.length);
  const handlePrev = () => select((activeIdx - 1 + STUDY_MATERIALS.length) % STUDY_MATERIALS.length);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = touchStartXRef.current - e.changedTouches[0].clientX;
    if (diff > 50) handleNext();
    else if (diff < -50) handlePrev();
    touchStartXRef.current = null;
  };

  const handleDownload = async (material: MaterialItem) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (material.status === 'coming_soon') {
      onShowToast?.('These notes are still being written. They will be here soon.', 'info');
      return;
    }

    setDownloading(true);
    phCapture('study_material_download', {
      material_id: material.id,
      title: material.title,
      user_id: user.uid,
    });

    try {
      const token = await getApiToken();
      const res = await fetch(`${API_BASE}/study-material/${material.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        if (res.status === 401) {
          onOpenAuth();
          return;
        }
        throw new Error('Download failed');
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${material.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_ParikshaGPT.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
      onShowToast?.('Downloaded. You will find it in your downloads.', 'success');
    } catch (err) {
      console.error('Download error:', err);
      onShowToast?.('The download did not finish. Check your connection and try again.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPreview = (material: MaterialItem) => {
    setPreviewItem(material);
    setPreviewPageIndex(0);
    phCapture('study_material_preview_opened', {
      material_id: material.id,
      title: material.title,
    });
  };

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewItem(null);
      if (e.key === 'ArrowRight') setPreviewPageIndex(p => Math.min(previewItem.previewImages.length - 1, p + 1));
      if (e.key === 'ArrowLeft') setPreviewPageIndex(p => Math.max(0, p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  const availableCount = STUDY_MATERIALS.filter(m => m.status === 'available').length;
  const previewPage = previewItem?.previewImages[previewPageIndex];

  return (
    <div className="sm">
      <header className="sm-head ph-rise">
        <div className="sm-head-copy">
          <span className="sm-kicker"><Sparkles size={13} /> Free study notes</span>
          <h1>Revision notes you can download free</h1>
          <p>Hand-made PDF notes for quick revision before your exam. Free to download once you sign in.</p>
        </div>
        <div className="sm-head-art" aria-hidden="true">
          <Chiluka mood="wave" size={86} />
          <span className="sm-head-stat"><b>{availableCount}</b> notes ready</span>
        </div>
      </header>

      <div className="sm-shelf ph-rise" style={{ '--i': 1 } as CSSProperties} role="tablist" aria-label="Study notes">
        {STUDY_MATERIALS.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeIdx === idx}
            className="sm-book"
            data-on={activeIdx === idx || undefined}
            style={{ '--tone': item.categoryColor } as CSSProperties}
            onClick={() => select(idx)}
          >
            <span className="sm-book-cover"><img src={item.coverImage} alt="" loading="lazy" /></span>
            <span className="sm-book-copy">
              <b>{CATEGORY_ICON[item.category]} {SHORT_LABEL[item.category]}</b>
              <small data-soon={item.status !== 'available' || undefined}>
                {item.status === 'available' ? `${item.pages} pages` : 'Coming soon'}
              </small>
            </span>
          </button>
        ))}
      </div>

      <article
        key={current.id}
        className="sm-detail ph-rise"
        style={{ '--i': 2, '--tone': current.categoryColor } as CSSProperties}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        aria-live="polite"
      >
        <div className="sm-cover-col">
          <button
            type="button"
            className="sm-cover"
            onClick={() => hasPreview && handleOpenPreview(current)}
            disabled={!hasPreview}
            aria-label={hasPreview ? `Preview pages of ${current.title}` : current.title}
          >
            <img src={current.coverImage} alt="" loading="eager" />
            <span className="sm-cover-badge" data-soon={!available || undefined}>
              {available ? `${current.pages} pages · PDF` : 'Coming soon'}
            </span>
            {hasPreview && <span className="sm-cover-hover"><Eye size={18} /> Preview pages</span>}
          </button>
          {hasPreview ? (
            <button type="button" className="sm-btn sm-btn-ghost" onClick={() => handleOpenPreview(current)}>
              <Eye size={16} /> See sample pages
            </button>
          ) : (
            <p className="sm-cover-note"><Clock size={14} /> Sample pages coming soon</p>
          )}
        </div>

        <div className="sm-info">
          <div className="sm-info-top">
            <span className="sm-cat">{current.categoryLabel}</span>
            <span className="sm-nav">
              <span>{activeIdx + 1} of {STUDY_MATERIALS.length}</span>
              <button type="button" onClick={handlePrev} aria-label="Previous notes"><ChevronLeft size={18} /></button>
              <button type="button" onClick={handleNext} aria-label="Next notes"><ChevronRight size={18} /></button>
            </span>
          </div>
          <h2>{current.title}</h2>
          <ul className="sm-facts">
            <li><FileText size={15} /> {current.pages} pages</li>
            <li><Download size={15} /> {current.fileSize}</li>
            <li data-tone={available ? 'green' : 'amber'}>{available ? <><Check size={15} /> Free</> : <><Clock size={15} /> Being written</>}</li>
          </ul>
          <p className="sm-desc">{current.description}</p>
          {current.accuracyNote && <p className="sm-warn">{current.accuracyNote}</p>}

          <h3 className="sm-sub">What you get</h3>
          <ul className="sm-features">
            {current.features.map((feat) => (
              <li key={feat.title}>
                <span aria-hidden="true">{feat.icon}</span>
                <span><b>{feat.title}</b><small>{feat.desc}</small></span>
              </li>
            ))}
          </ul>

          {current.chapters.length > 0 && (
            <>
              <h3 className="sm-sub">Inside ({current.chapters.length} {current.chapters.length === 1 ? 'section' : 'sections'})</h3>
              <ol className="sm-chapters">
                {chapters.map((ch) => (
                  <li key={ch.number}>
                    <span className="sm-ch-no">{ch.number}</span>
                    <span><b>{ch.title}</b><small>{ch.subtopics}</small></span>
                  </li>
                ))}
              </ol>
              {current.chapters.length > CHAPTER_PREVIEW && (
                <button type="button" className="sm-more" aria-expanded={showAllChapters} onClick={() => setShowAllChapters(v => !v)}>
                  {showAllChapters ? 'Show fewer' : `Show all ${current.chapters.length} sections`}
                  <ChevronDown size={15} data-open={showAllChapters || undefined} />
                </button>
              )}
            </>
          )}

          <h3 className="sm-sub">Useful for</h3>
          <div className="sm-tags">
            {current.examTags.map((tag) => <span key={tag}>{tag}</span>)}
          </div>

          <div className="sm-cta">
            {available ? (
              user ? (
                <>
                  <button type="button" className="sm-btn sm-btn-lg" onClick={() => handleDownload(current)} disabled={downloading}>
                    <Download size={18} /> {downloading ? 'Getting your PDF…' : `Download free PDF · ${current.fileSize}`}
                  </button>
                  <small>A printable PDF, saved to your device.</small>
                </>
              ) : (
                <>
                  <button type="button" className="sm-btn sm-btn-lg" onClick={onOpenAuth}>
                    <Lock size={17} /> Sign in to download free
                  </button>
                  <small>Sign in with Google. The notes stay free.</small>
                </>
              )
            ) : (
              <>
                <button type="button" className="sm-btn sm-btn-lg" disabled>
                  <Clock size={17} /> Coming soon
                </button>
                <small>These notes are still being written. Pick another set above.</small>
              </>
            )}
          </div>
        </div>
      </article>

      {previewItem && previewPage && (
        <div className="sm-modal" role="dialog" aria-modal="true" aria-label={`Sample pages of ${previewItem.title}`} onClick={() => setPreviewItem(null)}>
          <div className="sm-modal-card" onClick={(e) => e.stopPropagation()}>
            <header className="sm-modal-head">
              <div>
                <b>{previewItem.title}</b>
                <small>Sample page {previewPageIndex + 1} of {previewItem.previewImages.length} · {previewPage.label}</small>
              </div>
              <button type="button" className="sm-icon-btn" onClick={() => setPreviewItem(null)} aria-label="Close preview"><X size={20} /></button>
            </header>
            <div className="sm-modal-body">
              <img src={previewPage.src} alt={previewPage.label} />
            </div>
            <footer className="sm-modal-foot">
              <div className="sm-modal-pager">
                <button type="button" className="sm-icon-btn" disabled={previewPageIndex === 0} onClick={() => setPreviewPageIndex(p => Math.max(0, p - 1))} aria-label="Previous page"><ChevronLeft size={18} /></button>
                <span>{previewPageIndex + 1} / {previewItem.previewImages.length}</span>
                <button type="button" className="sm-icon-btn" disabled={previewPageIndex === previewItem.previewImages.length - 1} onClick={() => setPreviewPageIndex(p => Math.min(previewItem.previewImages.length - 1, p + 1))} aria-label="Next page"><ChevronRight size={18} /></button>
              </div>
              {user ? (
                <button type="button" className="sm-btn" onClick={() => { const item = previewItem; setPreviewItem(null); void handleDownload(item); }}>
                  <Download size={16} /> Download all {previewItem.pages} pages
                </button>
              ) : (
                <button type="button" className="sm-btn" onClick={() => { setPreviewItem(null); onOpenAuth(); }}>
                  <Lock size={16} /> Sign in to download
                </button>
              )}
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
