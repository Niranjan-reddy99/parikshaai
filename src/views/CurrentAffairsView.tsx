import React, { useEffect, useMemo, useState } from 'react';
import {
  Newspaper,
  ChevronLeft,
  ChevronRight,
  Share2,
  Download,
  BookOpen,
  Globe,
  Building2,
  TrendingUp,
  Leaf,
  Atom,
  Calendar,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
  Sparkles,
  Play,
  Check,
  Flame,
  Clock,
  Target,
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Award,
  HelpCircle,
  BarChart2,
  ChevronDown,
} from 'lucide-react';
import { API_BASE } from '../lib/api';
import { withTimeout } from '../lib/utils';
import { type CurrentAffairsItem, type View } from '../types';

interface CurrentAffairsViewProps {
  setView: (v: View) => void;
  startPractice?: (examName: string, year: number, subject?: string, topic?: string) => void;
  startPYQPractice?: (params: {
    questionIds?: string[];
    title?: string;
    commission?: string;
    year?: number;
    subject?: string;
    count?: number;
  }) => void;
}

interface MicroQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LinkedPYQDetails {
  id: string;
  exam: string;
  year: number | string;
  questionText: string;
  options: { label: string; text: string }[];
  correctAnswer: string;
  explanation?: string;
}

interface CuratedNewsArticle {
  id: string;
  source: 'The Hindu' | 'PIB' | 'The Indian Express';
  date: string; // YYYY-MM-DD
  title: string;
  page?: string;
  readTime: string;
  leadSummary: string;
  gsPaper: 'GS 1' | 'GS 2' | 'GS 3' | 'GS 4';
  subject: string;
  tags: { text: string; bg: string; color: string }[];
  iconType: 'globe' | 'polity' | 'economy' | 'environment' | 'tech';
  linkedQuestionIds?: string[];
  examRelevance?: string[];
  isRegional?: boolean;
  // ParikshaGPT Specific Intelligence Layers
  pyqTrend: {
    exam: string;
    year: number;
    subject: string;
    topic: string;
    description: string;
  };
  trapWarning: string;
  staticGkLink?: string;
  topic?: string;
  highlights: string[];
  prelimsPointers: string[];
  mainsQuestion: string;
  mainsDimensions: string[];
  syllabusMapping: string;
  microQuiz: MicroQuiz;
  linkedPYQDetails?: LinkedPYQDetails;
}

const SAMPLE_ARTICLES: CuratedNewsArticle[] = [
  {
    id: 'ca-1',
    source: 'The Hindu',
    date: '2026-09-12',
    title: 'Modi, Pezeshkian Discuss Iran Conflict, Pg1',
    page: 'Pg 1',
    readTime: '3 min read',
    leadSummary:
      'PM Modi and Iran’s President Pezeshkian held crucial bilateral talks on the West Asian conflict, emphasizing diplomatic dialogue, energy security, and freedom of navigation through the Strait of Hormuz.',
    gsPaper: 'GS 2',
    subject: 'International Relations',
    tags: [
      { text: 'GS 2 : International Relations', bg: '#ecfdf5', color: '#047857' },
      { text: 'GS 3 : Energy Security', bg: '#f0fdf4', color: '#15803d' },
      { text: 'Prelims High-Yield', bg: '#fef3c7', color: '#92400e' },
    ],
    iconType: 'globe',
    pyqTrend: {
      exam: 'UPSC',
      year: 2023,
      subject: 'Geography & IR',
      topic: 'Middle East Straits',
      description: 'UPSC asked about maritime chokepoints in Prelims 2017 & 2023, and India-Iran strategic connectivity in GS 2 Mains 2022.',
    },
    trapWarning:
      'Don’t confuse Chabahar Port with Bandar Abbas. Chabahar lies on the Gulf of Oman (outside the Strait of Hormuz), bypassing the geopolitical chokepoint completely.',
    highlights: [
      'Prime Minister Narendra Modi held extensive bilateral talks with Iranian President Masoud Pezeshkian ahead of the BRICS summit.',
      'Key focus was on de-escalation of tensions in West Asia and safeguarding commercial navigation corridors.',
      'Reiterated joint commitment to fast-track operationalization of the Shahid Beheshti Terminal at Chabahar Port under the 10-year bilateral pact.',
      'Discussed energy cooperation and trade settlements under the rupee-rial framework.',
    ],
    prelimsPointers: [
      'Strait of Hormuz connects the Persian Gulf with the Gulf of Oman and the Arabian Sea.',
      'Chabahar Port is located in the Sistan-Balochistan province of Iran, on the Gulf of Oman.',
      'INSTC (International North-South Transport Corridor) links Mumbai with St. Petersburg via Bandar Abbas.',
    ],
    mainsQuestion:
      'Evaluate the strategic significance of Chabahar Port for India’s regional connectivity with Central Asia amid the volatile West Asian geopolitical environment. (15 Marks, 250 Words)',
    mainsDimensions: [
      'Geopolitical: Counterbalance to China’s Gwadar Port under CPEC.',
      'Economic: Direct multimodal transit route to Afghanistan and Central Asian Republics (CARs).',
      'Energy Security: Secure access to regional hydrocarbon reserves without transit through Pakistan.',
      'Strategic Autonomy: Balancing Indo-Pacific engagements (Quad) with West Asian multipolarity.',
    ],
    syllabusMapping:
      'GS 2: Bilateral, regional and global groupings and agreements involving India and/or affecting India’s interests.',
    microQuiz: {
      question:
        'Which of the following water bodies are connected by the Strait of Hormuz?',
      options: [
        'Red Sea and Gulf of Aden',
        'Persian Gulf and Gulf of Oman',
        'Black Sea and Sea of Marmara',
        'Mediterranean Sea and Red Sea',
      ],
      correctIndex: 1,
      explanation:
        'The Strait of Hormuz connects the Persian Gulf with the Gulf of Oman and the Arabian Sea. The Red Sea and Gulf of Aden are connected by Bab-el-Mandeb.',
    },
    linkedPYQDetails: {
      id: 'pyq-hormuz-2023',
      exam: 'UPSC CSE Prelims',
      year: 2023,
      questionText:
        'Which one of the following pairs of water bodies is connected by the Strait of Hormuz?',
      options: [
        { label: 'A', text: 'Red Sea and Gulf of Aden' },
        { label: 'B', text: 'Persian Gulf and Gulf of Oman' },
        { label: 'C', text: 'Black Sea and Sea of Marmara' },
        { label: 'D', text: 'Mediterranean Sea and Red Sea' },
      ],
      correctAnswer: 'B',
      explanation:
        'The Strait of Hormuz is the narrow passage connecting the Persian Gulf with the Gulf of Oman and the Arabian Sea. The Red Sea and Gulf of Aden are connected by Bab-el-Mandeb.',
    },
  },
  {
    id: 'ca-2',
    source: 'The Hindu',
    date: '2026-09-12',
    title: 'Houthis Seize Yemen’s Entire Red Sea Coast, Pg1',
    page: 'Pg 1',
    readTime: '4 min read',
    leadSummary:
      'Houthi insurgent forces have established operational control across the Yemeni coastline bordering the Bab-el-Mandeb Strait, escalating maritime transit risks through the Red Sea corridor.',
    gsPaper: 'GS 2',
    subject: 'International Relations',
    tags: [
      { text: 'GS 2 : International Relations', bg: '#ecfdf5', color: '#047857' },
      { text: 'GS 1 : World Geography', bg: '#ffedd5', color: '#c2410c' },
      { text: 'Prelims Map Focus', bg: '#fef3c7', color: '#92400e' },
    ],
    iconType: 'globe',
    pyqTrend: {
      exam: 'UPSC',
      year: 2023,
      subject: 'Geography',
      topic: 'Red Sea Bordering Nations',
      description: 'UPSC asked about countries bordering the Mediterranean (2017), Red Sea (2019), and African water bodies (2022).',
    },
    trapWarning:
      'Remember the DESSEY mnemonic for Red Sea border countries: Djibouti, Egypt, Sudan, Saudi Arabia, Eritrea, Yemen. Israel and Jordan touch the Gulf of Aqaba, NOT the open Red Sea coastline.',
    highlights: [
      'Houthi insurgent forces extended operational control along the Yemeni coastline bordering the southern entrance of the Red Sea.',
      'International maritime traffic via the Bab-el-Mandeb Strait has experienced a 60% rerouting around Africa’s Cape of Good Hope.',
      'Freight container rates between Asia and Europe surged by 180% within two weeks.',
      'Indian Navy deployed guided-missile destroyers under Operation Sankalp for merchant vessel escort.',
    ],
    prelimsPointers: [
      'Bab-el-Mandeb Strait ("Gate of Tears") connects the Red Sea to the Gulf of Aden.',
      'Border countries of Red Sea: Egypt, Sudan, Eritrea, Djibouti, Saudi Arabia, Yemen (Mnemonic: DESSEY).',
      'Operation Sankalp: Indian Navy initiative launched in 2019 to secure Indian-flagged vessels in the Persian Gulf and Gulf of Oman.',
    ],
    mainsQuestion:
      'The security of maritime chokepoints in the Western Indian Ocean is vital for India’s foreign trade. Analyze the economic and strategic challenges posed by Red Sea disruptions. (15 Marks, 250 Words)',
    mainsDimensions: [
      'Trade Disruption: Rerouting via Cape of Good Hope adds 10–14 days and $1M in bunker fuel per voyage.',
      'Inflationary Impact: Higher shipping premiums directly raise landed costs of fertilizers, crude oil, and exports.',
      'Net Security Provider: India’s naval presence establishes credibility under the SAGAR doctrine.',
    ],
    syllabusMapping:
      'GS 1: Important Geophysical phenomena and geographical features; GS 2: Effect of policies of developing/developed countries on India’s interests.',
    microQuiz: {
      question:
        'Which of the following countries does NOT share a direct coastline with the Red Sea?',
      options: ['Eritrea', 'Djibouti', 'Oman', 'Sudan'],
      correctIndex: 2,
      explanation:
        'Oman lies on the Arabian Sea and Gulf of Oman, not the Red Sea. The Red Sea bordering countries are Djibouti, Egypt, Sudan, Saudi Arabia, Eritrea, and Yemen (DESSEY).',
    },
  },
  {
    id: 'ca-3',
    source: 'The Hindu',
    date: '2026-09-12',
    title: 'Eyes on the road: Reforming India’s Road Safety Architecture, Pg6',
    page: 'Pg 6',
    readTime: '3 min read',
    leadSummary:
      'India faces alarming road traffic fatalities despite holding a small vehicular fleet. Comprehensive state strategies must shift from individual penalties to the "Safe System" engineering paradigm.',
    gsPaper: 'GS 2',
    subject: 'Governance & Infrastructure',
    tags: [
      { text: '★ Editorial Deep-Dive', bg: '#ffe4e6', color: '#be123c' },
      { text: 'GS 2 : Governance', bg: '#ecfdf5', color: '#047857' },
      { text: 'GS 3 : Disaster Management', bg: '#eff6ff', color: '#1d4ed8' },
    ],
    iconType: 'polity',
    pyqTrend: {
      exam: 'UPSC',
      year: 2020,
      subject: 'Governance',
      topic: 'Infrastructure & Public Safety',
      description: 'UPSC Mains GS 2 repeatedly tests structural reforms in municipal governance and public safety mechanisms.',
    },
    trapWarning:
      'Good Samaritan guidelines were codified in Section 134A of the Motor Vehicles (Amendment) Act 2019, exempting helpers from civil or criminal liability.',
    highlights: [
      'India accounts for 11% of global road accident deaths while possessing only 1% of the world’s vehicles.',
      'MoRTH data reports over 1.68 lakh fatalities annually, with national highways recording 36% of total deaths.',
      'Editorial advocates adoption of Sweden’s "Vision Zero" (Safe System Approach), designing roads for human error.',
      'Need for urgent engineering rectifications of black spots and automated speed enforcement corridors.',
    ],
    prelimsPointers: [
      'Brasilia Declaration on Road Safety (2015): India is a signatory, committing to reduce road accident deaths by 50%.',
      'Sundar Committee (2007): Recommended creation of a dedicated National Road Safety and Traffic Management Board.',
      'Section 134A: Protection of Good Samaritans under the MV (Amendment) Act, 2019.',
    ],
    mainsQuestion:
      'Examine the structural, engineering, and behavioural causes of high road accident fatalities in India. How can the "Vision Zero" framework be operationalized at the municipal level? (10 Marks, 150 Words)',
    mainsDimensions: [
      'Engineering Failures: Poor road geometry, unscientific speed bumps, and lack of pedestrian sidewalks.',
      'Enforcement Deficit: Inadequate automated traffic sensors and corruption in licensing authorities.',
      'Emergency Response: Absence of golden-hour trauma care facilities within 50 km on national highways.',
      'Way Forward: Mandatory 4-star safety ratings, municipal road safety audits, and community first-responder units.',
    ],
    syllabusMapping:
      'GS 2: Government policies and interventions for development; GS 3: Infrastructure (Roads) and Disaster Management.',
    microQuiz: {
      question:
        'The Brasilia Declaration, often seen in news, is associated with which of the following areas?',
      options: [
        'Biological Diversity Protection',
        'Road Safety & Accident Reduction',
        'Nuclear Non-Proliferation',
        'Combating Marine Plastic Pollution',
      ],
      correctIndex: 1,
      explanation:
        'The Brasilia Declaration on Road Safety (2015) is a global commitment by WHO and UN Member States to halve road traffic deaths.',
    },
  },
  {
    id: 'ca-4',
    source: 'PIB',
    date: '2026-09-12',
    title: 'PM-eBus Sewa: 10,000 Electric Buses Approved under Public-Private Partnership',
    page: 'PIB Delhi',
    readTime: '3 min read',
    leadSummary:
      'Union Cabinet approves augmentation of city bus operations with 10,000 electric buses on PPP model across 169 cities, accelerating urban green mobility and national clean air targets.',
    gsPaper: 'GS 3',
    subject: 'Environment & Infrastructure',
    tags: [
      { text: 'GS 3 : Environment', bg: '#ecfdf5', color: '#047857' },
      { text: 'GS 3 : Infrastructure', bg: '#eff6ff', color: '#1d4ed8' },
      { text: 'PIB Official Release', bg: '#fef3c7', color: '#92400e' },
    ],
    iconType: 'environment',
    pyqTrend: {
      exam: 'UPSC',
      year: 2022,
      subject: 'Environment',
      topic: 'Green Mobility & FAME',
      description: 'UPSC Prelims 2019 & 2022 tested clean air initiatives (NCAP) and EV subsidies (FAME Phase II).',
    },
    trapWarning:
      'PM-eBus Sewa operates on the Gross Cost Contract (GCC) model where the concessionaire owns and maintains buses, while the city authority collects ticket revenue.',
    highlights: [
      'Total estimated outlay of Rs. 57,613 crore, with central government assistance of Rs. 20,000 crore for 10 years.',
      'Prioritizes cities with population between 3 lakhs and 40 lakhs having no structured public bus network.',
      'Directly supports municipal behind-the-meter EV depot charging infrastructure and grid modernization.',
      'Catalyzes national goals to achieve Net-Zero carbon emissions by 2070 and Panchamrit commitments.',
    ],
    prelimsPointers: [
      'Gross Cost Contract (GCC) Model: Operator receives payment per kilometer operated.',
      'FAME Phase II scheme administered by the Ministry of Heavy Industries.',
      'National Clean Air Programme (NCAP): Aiming for 40% reduction in PM2.5/PM10 concentrations by 2026.',
    ],
    mainsQuestion:
      'Critically assess the role of public electric mobility in achieving India’s Nationally Determined Contributions (NDCs). What challenges exist in scaling municipal bus networks? (15 Marks, 250 Words)',
    mainsDimensions: [
      'Environmental Impact: Replacement of diesel buses mitigates urban localized smog and greenhouse gases.',
      'Fiscal Sustainability: Discom financial health and municipal capacity to maintain GCC payments.',
      'Grid Integration: Peak demand load on urban transformer grids during daytime charging.',
    ],
    syllabusMapping:
      'GS 3: Infrastructure (Energy, Roads); Conservation, environmental pollution and degradation.',
    microQuiz: {
      question:
        'Under the Gross Cost Contract (GCC) model for electric buses, who typically bears the fare collection and revenue risk?',
      options: [
        'Private Bus Manufacturer',
        'State/City Transport Undertaking',
        'Ministry of Heavy Industries',
        'World Bank Project Cell',
      ],
      correctIndex: 1,
      explanation:
        'In a GCC model, the private concessionaire handles bus operations and maintenance for a fixed per-km fee, while the public transit authority retains ridership and fare revenue risk.',
    },
  },
  {
    id: 'ca-5',
    source: 'The Indian Express',
    date: '2026-09-12',
    title: 'ExplainSpeaking: How High Real Interest Rates are Impacting Private Capex',
    page: 'Pg 11',
    readTime: '4 min read',
    leadSummary:
      'Despite robust corporate balance sheets, India’s private corporate capital expenditure remains sluggish due to high real repo rates, global export demand slowdown, and capacity under-utilization.',
    gsPaper: 'GS 3',
    subject: 'Indian Economy',
    tags: [
      { text: 'GS 3 : Macroeconomics', bg: '#f0fdf4', color: '#166534' },
      { text: 'The Indian Express', bg: '#eff6ff', color: '#1e40af' },
      { text: 'Prelims Concept', bg: '#fef3c7', color: '#92400e' },
    ],
    iconType: 'economy',
    pyqTrend: {
      exam: 'UPSC',
      year: 2021,
      subject: 'Economy',
      topic: 'Real vs Nominal Interest Rates',
      description: 'UPSC Prelims 2019, 2021 & 2023 tested monetary policy transmission, real interest rates, and inflation targeting.',
    },
    trapWarning:
      'Real Interest Rate = Nominal Interest Rate minus Expected Inflation (Fisher equation). When inflation falls faster than repo cuts, the real interest rate increases!',
    highlights: [
      'Headline repo rate maintained at 6.5% while headline CPI inflation cooled toward 3.8%, driving real rates above 2.5%.',
      'RBI’s OBICUS survey reports manufacturing capacity utilization hovering around 74.5% (threshold for fresh capex is ~78%).',
      'Government gross capital expenditure has shouldered 82% of infrastructure investment over the last three fiscal years.',
      'Commercial banks report comfortable NIMs and historical low NPAs (~2.8%), yet credit offtake to large industry remains subdued.',
    ],
    prelimsPointers: [
      'Fisher Equation: Real Rate = Nominal Rate - Inflation Rate.',
      'OBICUS (Order Books, Inventories and Capacity Utilisation Survey) conducted quarterly by RBI.',
      'Twin Balance Sheet Advantage: Cleaned-up corporate debt and well-capitalized commercial banking system.',
    ],
    mainsQuestion:
      'Why has the "crowding-in" of private corporate investment by public capital expenditure remained modest in India? Suggest monetary and fiscal remedies. (15 Marks, 250 Words)',
    mainsDimensions: [
      'Monetary Channel: High borrowing hurdles for medium enterprises despite wholesale liquidity.',
      'Demand Deficit: Sluggish rural consumption constraining domestic capacity expansion.',
      'Global Headwinds: Geo-economic fragmentation and supply chain nearshoring.',
    ],
    syllabusMapping:
      'GS 3: Indian Economy and issues relating to planning, mobilization of resources, growth, and employment.',
    microQuiz: {
      question:
        'If the nominal interest rate is 6.5% and the inflation rate drops from 5.0% to 3.5%, what happens to the real interest rate?',
      options: [
        'It decreases from 2.0% to 1.5%',
        'It increases from 1.5% to 3.0%',
        'It remains unchanged at 6.5%',
        'It drops to zero',
      ],
      correctIndex: 1,
      explanation:
        'Real Rate = Nominal Rate - Inflation Rate. Initially 6.5% - 5.0% = 1.5%. When inflation drops to 3.5%, the real rate becomes 6.5% - 3.5% = 3.0%. Real rate increases!',
    },
  },
];

export function CurrentAffairsView({ setView, startPractice, startPYQPractice }: CurrentAffairsViewProps) {
  const [activeTab, setActiveTab] = useState<'briefing' | 'sprint'>('briefing');
  const [selectedExam, setSelectedExam] = useState<string>('All');
  const [selectedSource, setSelectedSource] = useState<string>('All');
  const [selectedPaper, setSelectedPaper] = useState<string>('All');
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [selectedDayOfMonth, setSelectedDayOfMonth] = useState<number>(18);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set(['ca-20260918-tfr']));
  const [copiedNotification, setCopiedNotification] = useState(false);

  // In-article interactive micro-quiz state
  const [quizSelection, setQuizSelection] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);
  const [pyqSelection, setPyqSelection] = useState<string | null>(null);
  const [pyqRevealed, setPyqRevealed] = useState<boolean>(false);

  // Backend state
  const [apiItems, setApiItems] = useState<CurrentAffairsItem[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchNews = async () => {
      setLoading(true);
      try {
        const res = await withTimeout(fetch(`${API_BASE}/current-affairs?limit=40`), 4000, 'Current affairs timeout');
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data.items && data.items.length > 0) {
            setApiItems(data.items);
            const days = data.items
              .map((it: any) => {
                const parts = (it.published_date || '').split('T')[0].split('-');
                return parts.length === 3 ? parseInt(parts[2], 10) : null;
              })
              .filter((d: any): d is number => d !== null && !isNaN(d));
            if (days.length > 0) {
              setSelectedDayOfMonth(Math.max(...days));
            }
          }
        }
      } catch {
        // Fallback gracefully to curated rich articles
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchNews();
    return () => {
      cancelled = true;
    };
  }, []);

  const articles: CuratedNewsArticle[] = useMemo(() => {
    if (apiItems && apiItems.length > 0) {
      // Map API items into enriched structures
      return apiItems.map(item => {
        const rel = item.exam_relevance || ['UPSC'];
        const isRegionalItem = rel.some((e: string) => e === 'APPSC' || e === 'TSPSC');
        return {
          id: item.id,
          source: (item.source?.includes('PIB')
            ? 'PIB'
            : item.source?.includes('Express')
            ? 'The Indian Express'
            : 'The Hindu') as any,
          date: item.published_date?.split('T')[0] || '2026-09-16',
          title: item.title,
          page: 'Pg 1',
          readTime: '3 min read',
          leadSummary: item.summary,
          gsPaper: (item.gs_paper?.[0] || 'GS 2') as any,
          subject: item.subject || 'General Studies',
          linkedQuestionIds: item.linked_question_ids || [],
          examRelevance: rel,
          isRegional: isRegionalItem,
          tags: [
            ...(rel.includes('APPSC') ? [{ text: '🏛️ APPSC Regional', bg: '#eff6ff', color: '#1e40af' }] : []),
            ...(rel.includes('TSPSC') ? [{ text: '🏛️ TSPSC Regional', bg: '#ecfdf5', color: '#065f46' }] : []),
            ...(rel.includes('UPSC') ? [{ text: '🇮🇳 UPSC', bg: '#faf5ff', color: '#6b21a8' }] : []),
            ...(item.subject ? [{ text: item.subject, bg: '#ecfdf5', color: '#047857' }] : []),
            ...(item.gs_paper || []).map(g => ({ text: g, bg: '#f0fdf4', color: '#15803d' })),
            { text: 'Prelims High-Yield', bg: '#fef3c7', color: '#92400e' },
          ],
          iconType: (item.subject?.includes('Polity')
            ? 'polity'
            : item.subject?.includes('Economy')
            ? 'economy'
            : item.subject?.includes('Environment')
            ? 'environment'
            : 'globe') as any,
          pyqTrend: {
            exam: item.linked_questions?.[0]?.exam || (item.exam_relevance?.[0] ?? 'UPSC'),
            year: item.linked_questions?.[0]?.year || 2024,
            subject: item.subject || 'GS',
            topic: item.topic || 'Current Affairs',
            description: item.why_in_news || `UPSC & State PSCs frequently test ${item.subject || 'this topic'} in Prelims and Mains.`,
          },
          topic: item.topic || 'General Studies',
          staticGkLink: item.static_gk_link || undefined,
          trapWarning:
            item.trap_warning ||
            'Pay careful attention to statutory vs constitutional mandates and ministry jurisdiction in statement questions.',
          highlights: (() => {
            const raw = item.highlights && item.highlights.length > 0
              ? item.highlights
              : (item.why_in_news ? [item.why_in_news] : []);
            const leadNorm = (item.summary || '').trim().toLowerCase();
            return raw.filter(h => {
              const hNorm = h.trim().toLowerCase();
              return hNorm !== leadNorm && !leadNorm.includes(hNorm) && !hNorm.includes(leadNorm);
            });
          })(),
          prelimsPointers: (() => {
            const raw = item.prelims_pointers && item.prelims_pointers.length > 0
              ? item.prelims_pointers
              : (item.prelims_angle ? [item.prelims_angle] : ['Directly relevant for UPSC CSE & State PSC GS Prelims Paper I.']);
            const leadNorm = (item.summary || '').trim().toLowerCase();
            return raw.filter(p => {
              const pNorm = p.trim().toLowerCase();
              return pNorm !== leadNorm;
            });
          })(),
          mainsQuestion:
            item.mains_question ||
            `Analyze the critical dimensions of ${item.title} from a governance, economic, and strategic perspective. (15 Marks, 250 Words)`,
          mainsDimensions: item.mains_dimensions || [
            'Policy Formulation: Institutional mechanisms and inter-agency coordination.',
            'Socio-Economic Impact: Resource allocation and vulnerable stakeholder outcomes.',
            'Implementation Challenges: Federal execution bottlenecks and technological readiness.',
          ],
          syllabusMapping: item.syllabus_mapping || (item.topic ? `GS Paper: ${item.topic}` : 'General Studies Syllabus Mapping'),
          microQuiz: item.micro_quiz || {
            question: `Regarding the recent development on ${item.title}, which of the following is most accurate?`,
            options: [
              'It falls strictly under exclusive state jurisdiction.',
              'It aligns directly with national developmental priorities and multilateral frameworks.',
              'It has been repealed by constitutional amendment.',
              'It applies only to union territories without legislative assemblies.',
            ],
            correctIndex: 1,
            explanation: 'National policy initiatives of this caliber directly intersect with developmental priorities and regulatory guidelines.',
          },
          linkedPYQDetails: (() => {
            const firstQ = item.linked_questions?.[0];
            if (!firstQ || !firstQ.question_text) return undefined;
            const options: { label: string; text: string }[] = [];
            if (firstQ.option_a) options.push({ label: 'A', text: firstQ.option_a });
            if (firstQ.option_b) options.push({ label: 'B', text: firstQ.option_b });
            if (firstQ.option_c) options.push({ label: 'C', text: firstQ.option_c });
            if (firstQ.option_d) options.push({ label: 'D', text: firstQ.option_d });
            return {
              id: firstQ.id,
              exam: firstQ.exam || firstQ.exam_name || 'Civil Services Exam',
              year: firstQ.year || firstQ.exam_year || '',
              questionText: firstQ.question_text,
              options,
              correctAnswer: (firstQ.correct_answer || '').toUpperCase().trim(),
              explanation: firstQ.concept || firstQ.examiner_trap || '',
            };
          })(),
        };
      });
    }
    return SAMPLE_ARTICLES;
  }, [apiItems]);

  const activeDatesInArticles = useMemo<Set<number>>(() => {
    const dates = new Set<number>();
    articles.forEach(a => {
      const parts = a.date.split('-');
      if (parts.length === 3) {
        const day = parseInt(parts[2], 10);
        if (!isNaN(day)) dates.add(day);
      }
    });
    if (dates.size === 0) dates.add(17);
    return dates;
  }, [articles]);

  const latestDay = useMemo<number>(() => {
    const arr = Array.from(activeDatesInArticles);
    return arr.length > 0 ? Math.max(...arr) : 17;
  }, [activeDatesInArticles]);

  const filteredArticles = useMemo(() => {
    return articles.filter(a => {
      // Date filtering: match selected day if articles exist for it
      const targetDate = `2026-09-${String(selectedDayOfMonth).padStart(2, '0')}`;
      const hasDateMatches = articles.some(art => art.date === targetDate);
      if (hasDateMatches && a.date !== targetDate) {
        return false;
      }

      if (selectedExam !== 'All') {
        if (selectedExam === 'Regional') {
          if (!a.isRegional) return false;
        } else {
          if (!a.examRelevance || !a.examRelevance.includes(selectedExam)) {
            return false;
          }
        }
      }
      if (selectedSource !== 'All' && a.source !== selectedSource) return false;
      if (selectedPaper !== 'All') {
        if (selectedPaper === 'Editorials') {
          if (!a.title.includes('Editorial') && !a.page?.includes('Pg 6') && !a.page?.includes('Pg 11')) {
            return false;
          }
        } else if (a.gsPaper !== selectedPaper) {
          return false;
        }
      }
      return true;
    });
  }, [articles, selectedExam, selectedSource, selectedPaper, selectedDayOfMonth]);

  // Reset selected article when day changes
  useEffect(() => {
    setSelectedArticleId(null);
  }, [selectedDayOfMonth]);

  const selectedArticle = useMemo(() => {
    if (!selectedArticleId) return null;
    return articles.find(a => a.id === selectedArticleId) || articles[0];
  }, [selectedArticleId, articles]);

  // Reset quiz & PYQ state when switching articles
  useEffect(() => {
    setQuizSelection(null);
    setQuizSubmitted(false);
    setPyqSelection(null);
    setPyqRevealed(false);
  }, [selectedArticleId]);

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: selectedArticle
            ? `${selectedArticle.title} | ParikshaGPT Current Affairs`
            : 'Daily Current Affairs & PYQ Radar | ParikshaGPT',
          url: window.location.href,
        })
        .catch(() => {});
    } else {
      navigator.clipboard?.writeText(window.location.href);
      setCopiedNotification(true);
      setTimeout(() => setCopiedNotification(false), 2000);
    }
  };

  const handleDownload = () => {
    window.print();
  };

  const toggleBookmark = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setBookmarkedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartPracticeWithArticle = (article: CuratedNewsArticle) => {
    if (startPYQPractice) {
      startPYQPractice({
        questionIds: article.linkedQuestionIds,
        title: `${article.pyqTrend.exam} PYQ: ${article.pyqTrend.topic}`,
        commission: article.pyqTrend.exam,
        year: article.pyqTrend.year,
        subject: article.subject,
        count: 5,
      });
    } else if (startPractice) {
      startPractice(article.pyqTrend.exam, article.pyqTrend.year, 'All', 'All');
    } else {
      setView('browse');
    }
  };

  const handleStartDailySprint = () => {
    const allLinkedIds = articles.flatMap(a => a.linkedQuestionIds || []);
    if (startPYQPractice) {
      startPYQPractice({
        questionIds: allLinkedIds.slice(0, 10),
        title: "Daily Current Affairs PYQ Sprint (16 Sep 2026)",
        commission: 'UPSC',
        count: 5,
      });
    } else if (startPractice) {
      startPractice('UPSC CSE Prelims', 2024, 'All', 'All');
    } else {
      setView('browse');
    }
  };

  const renderIcon = (type: CuratedNewsArticle['iconType']) => {
    switch (type) {
      case 'globe':
        return (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(13, 148, 136, 0.1)',
              color: '#0d9488',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Globe style={{ width: 22, height: 22 }} />
          </div>
        );
      case 'polity':
        return (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(15, 118, 110, 0.1)',
              color: '#0f766e',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Building2 style={{ width: 22, height: 22 }} />
          </div>
        );
      case 'economy':
        return (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(16, 185, 129, 0.1)',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <TrendingUp style={{ width: 22, height: 22 }} />
          </div>
        );
      case 'environment':
        return (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(5, 150, 105, 0.1)',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Leaf style={{ width: 22, height: 22 }} />
          </div>
        );
      case 'tech':
      default:
        return (
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(13, 148, 136, 0.1)',
              color: '#0d9488',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Atom style={{ width: 22, height: 22 }} />
          </div>
        );
    }
  };

  // Dynamic calendar matrix showing real active dates with green dots
  const calendarDays = useMemo(() => {
    const rawMatrix = [
      { num: 30, isOtherMonth: true },
      { num: 31, isOtherMonth: true },
      ...Array.from({ length: 30 }, (_, i) => ({ num: i + 1, isOtherMonth: false })),
      { num: 1, isOtherMonth: true },
      { num: 2, isOtherMonth: true },
      { num: 3, isOtherMonth: true },
    ];

    return rawMatrix.map(d => {
      if (d.isOtherMonth) {
        return { ...d, status: 'none' as const };
      }
      const hasContent = activeDatesInArticles.has(d.num);
      return {
        ...d,
        status: (hasContent ? 'completed' : 'none') as 'completed' | 'none' | 'in_progress',
      };
    });
  }, [activeDatesInArticles]);

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto', padding: '0 16px 54px' }}>
      {/* ── Top Header & Intelligence Banner ───────────────────────────────── */}
      <div
        style={{
          padding: '16px 0 12px',
          borderBottom: '1px solid var(--border, #e2e8f0)',
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(13, 148, 136, 0.1)',
                  color: '#0d9488',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: '#10b981',
                    boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.25)',
                  }}
                />
                ParikshaGPT Editorial Intelligence
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#f59e0b', fontSize: 12, fontWeight: 700 }}>
                <Flame style={{ width: 14, height: 14 }} />
                <span>4-Day Streak</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-sec)', fontSize: 12 }}>
                <Clock style={{ width: 13, height: 13 }} />
                <span>8 min read</span>
              </div>
            </div>

            <h1
              style={{
                fontSize: 22,
                fontWeight: 850,
                color: 'var(--text, #0f172a)',
                margin: '2px 0 0',
                letterSpacing: '-0.02em',
              }}
            >
              Daily Current Affairs & PYQ Radar
            </h1>
          </div>

          {/* Navigation Segments: Daily Briefing vs Practice Sprint */}
          <div
            style={{
              display: 'flex',
              background: 'var(--surface, #f8fafc)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: 12,
              padding: 4,
              gap: 4,
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('briefing');
                setSelectedArticleId(null);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 16px',
                borderRadius: 9,
                border: 'none',
                background: activeTab === 'briefing' ? '#0d9488' : 'transparent',
                color: activeTab === 'briefing' ? '#ffffff' : 'var(--text-sec, #64748b)',
                fontSize: 13,
                fontWeight: 750,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <BookOpen style={{ width: 14, height: 14 }} />
              <span>Daily High-Yield Briefing</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('sprint');
                handleStartDailySprint();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 16px',
                borderRadius: 9,
                border: 'none',
                background: activeTab === 'sprint' ? '#0d9488' : 'transparent',
                color: activeTab === 'sprint' ? '#ffffff' : 'var(--text-sec, #64748b)',
                fontSize: 13,
                fontWeight: 750,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Target style={{ width: 14, height: 14 }} />
              <span>Daily MCQ Sprint (5 Qs)</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Main Two-Column Layout ─────────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 320px',
          gap: 24,
          alignItems: 'start',
        }}
      >
        {/* ── LEFT COLUMN: News Feed or Reader ──────────────────────────────── */}
        <div style={{ minWidth: 0 }}>
          {selectedArticle ? (
            /* ── DETAILED ARTICLE READER VIEW WITH PYQ RADAR & MICRO-QUIZ ────── */
            <article
              style={{
                background: 'var(--bg, #ffffff)',
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: 20,
                padding: '28px 32px',
                boxShadow: '0 4px 20px -8px rgba(15,23,42,0.08)',
              }}
            >
              {/* Back navigation & breadcrumb */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                  paddingBottom: 12,
                  borderBottom: '1px solid var(--border, #f1f5f9)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedArticleId(null)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'none',
                    border: 'none',
                    color: '#0d9488',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <ArrowLeft style={{ width: 15, height: 15 }} />
                  <span>Back to Today's Briefing</span>
                </button>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    onClick={e => toggleBookmark(selectedArticle.id, e)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 12px',
                      borderRadius: 999,
                      border: '1px solid var(--border, #e2e8f0)',
                      background: bookmarkedIds.has(selectedArticle.id) ? 'rgba(13, 148, 136, 0.1)' : 'var(--bg)',
                      color: bookmarkedIds.has(selectedArticle.id) ? '#0d9488' : 'var(--text-sec)',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {bookmarkedIds.has(selectedArticle.id) ? (
                      <BookmarkCheck style={{ width: 14, height: 14 }} />
                    ) : (
                      <Bookmark style={{ width: 14, height: 14 }} />
                    )}
                    <span>{bookmarkedIds.has(selectedArticle.id) ? 'Saved' : 'Save for Revision'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 12px',
                      borderRadius: 999,
                      border: '1px solid var(--border, #e2e8f0)',
                      background: 'var(--bg)',
                      color: 'var(--text-sec)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Share2 style={{ width: 14, height: 14 }} />
                    <span>Share</span>
                  </button>
                </div>
              </div>

              {/* Tags Row */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 12 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '3px 9px',
                    borderRadius: 6,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    color: '#334155',
                  }}
                >
                  {selectedArticle.source} {selectedArticle.page && `• ${selectedArticle.page}`}
                </span>

                {selectedArticle.tags.map((tag, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '3px 9px',
                      borderRadius: 6,
                      background: tag.bg,
                      color: tag.color,
                    }}
                  >
                    {tag.text}
                  </span>
                ))}
              </div>

              {/* Title */}
              <h1
                style={{
                  fontSize: 26,
                  fontWeight: 850,
                  color: 'var(--text, #0f172a)',
                  margin: '0 0 14px',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.35,
                }}
              >
                {selectedArticle.title}
              </h1>

              {/* Lead Summary & Context */}
              <div
                style={{
                  borderRadius: 14,
                  background: 'var(--surface, #f8fafc)',
                  border: '1px solid var(--border, #e2e8f0)',
                  padding: '22px 24px',
                  marginBottom: 24,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 12 }}>
                  <BookOpen style={{ width: 17, height: 17, color: '#0d9488' }} />
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Context & Summary
                  </span>
                </div>

                <p
                  style={{
                    fontSize: 17,
                    color: 'var(--text, #0f172a)',
                    fontWeight: 500,
                    lineHeight: 1.8,
                    margin: '0 0 20px',
                    paddingLeft: 14,
                    borderLeft: '3.5px solid #0d9488',
                  }}
                >
                  {selectedArticle.leadSummary}
                </p>

                {/* Key Analytical Highlights (strictly deduplicated against lead summary) */}
                {(() => {
                  const filteredHighlights = (selectedArticle.highlights || []).filter(h => {
                    const hNorm = h.trim().toLowerCase();
                    const leadNorm = (selectedArticle.leadSummary || '').trim().toLowerCase();
                    return hNorm !== leadNorm && !leadNorm.includes(hNorm) && !hNorm.includes(leadNorm);
                  });

                  if (filteredHighlights.length === 0) return null;

                  return (
                    <div style={{ borderTop: '1px solid var(--border, #e2e8f0)', paddingTop: 18, marginTop: 18 }}>
                      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text, #0f172a)', marginBottom: 12 }}>
                        Key Analytical Highlights:
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {filteredHighlights.map((h, i) => (
                          <li key={i} style={{ fontSize: 15.5, color: 'var(--text, #1e293b)', lineHeight: 1.7, fontWeight: 450 }}>
                            {h}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                {/* High-Yield Prelims Pointers */}
                {selectedArticle.prelimsPointers && selectedArticle.prelimsPointers.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border, #e2e8f0)', paddingTop: 18, marginTop: 18 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 12 }}>
                      <Award style={{ width: 17, height: 17, color: '#0d9488' }} />
                      <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text, #0f172a)' }}>
                        High-Yield Prelims Pointers & Facts:
                      </span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {selectedArticle.prelimsPointers.map((p, i) => (
                        <li key={i} style={{ fontSize: 15, color: 'var(--text, #1e293b)', lineHeight: 1.65 }}>
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* ── REAL PREVIOUS YEAR QUESTION (PYQ) EMBEDDED DIRECTLY IN ARTICLE ───────── */}
              {selectedArticle.linkedPYQDetails && (
                <div
                  style={{
                    borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.07) 0%, rgba(20, 184, 166, 0.03) 100%)',
                    border: '1.5px solid rgba(13, 148, 136, 0.3)',
                    padding: '22px 24px',
                    marginBottom: 24,
                  }}
                >
                  {/* Header with Exam Badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Sparkles style={{ width: 17, height: 17, color: '#0d9488' }} />
                      <span style={{ fontSize: 13.5, fontWeight: 850, color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Real Past Year Question (PYQ Archive)
                      </span>
                    </div>

                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: 'rgba(13, 148, 136, 0.12)',
                        color: '#0f766e',
                        border: '1px solid rgba(13, 148, 136, 0.25)',
                      }}
                    >
                      🏛️ {selectedArticle.linkedPYQDetails.exam} {selectedArticle.linkedPYQDetails.year && `(${selectedArticle.linkedPYQDetails.year})`}
                    </span>
                  </div>

                  {/* Question Text */}
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text, #0f172a)', marginBottom: 16, lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                    {selectedArticle.linkedPYQDetails.questionText}
                  </div>

                  {/* Options */}
                  {selectedArticle.linkedPYQDetails.options.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                      {selectedArticle.linkedPYQDetails.options.map(opt => {
                        const isSelected = pyqSelection === opt.label;
                        const isCorrect = opt.label === selectedArticle.linkedPYQDetails!.correctAnswer;
                        let optBg = 'var(--bg, #ffffff)';
                        let optBorder = 'var(--border, #e2e8f0)';
                        let optColor = 'var(--text, #0f172a)';

                        if (pyqRevealed) {
                          if (isCorrect) {
                            optBg = '#ecfdf5';
                            optBorder = '#10b981';
                            optColor = '#065f46';
                          } else if (isSelected && !isCorrect) {
                            optBg = '#fef2f2';
                            optBorder = '#ef4444';
                            optColor = '#991b1b';
                          }
                        } else if (isSelected) {
                          optBg = 'rgba(13, 148, 136, 0.08)';
                          optBorder = '#0d9488';
                          optColor = '#0f766e';
                        }

                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => {
                              if (!pyqRevealed) setPyqSelection(opt.label);
                            }}
                            style={{
                              textAlign: 'left',
                              padding: '11px 15px',
                              borderRadius: 10,
                              border: `1.5px solid ${optBorder}`,
                              background: optBg,
                              color: optColor,
                              fontSize: 14.5,
                              fontWeight: isSelected || (pyqRevealed && isCorrect) ? 750 : 500,
                              cursor: pyqRevealed ? 'default' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              transition: 'all 0.12s ease',
                            }}
                          >
                            <span
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                border: `1.5px solid ${isSelected || (pyqRevealed && isCorrect) ? 'currentColor' : '#94a3b8'}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 12,
                                fontWeight: 800,
                                flexShrink: 0,
                              }}
                            >
                              {opt.label}
                            </span>
                            <span>{opt.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Actions & Reveal */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
                    {!pyqRevealed ? (
                      <button
                        type="button"
                        onClick={() => setPyqRevealed(true)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 16px',
                          borderRadius: 8,
                          background: '#0d9488',
                          color: '#ffffff',
                          border: 'none',
                          fontSize: 13,
                          fontWeight: 750,
                          cursor: 'pointer',
                          boxShadow: '0 2px 8px rgba(13, 148, 136, 0.25)',
                        }}
                      >
                        <CheckCircle2 style={{ width: 14, height: 14 }} />
                        <span>Check Official Answer & Explanation</span>
                      </button>
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          padding: '12px 16px',
                          borderRadius: 10,
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          fontSize: 13.5,
                          color: '#065f46',
                          lineHeight: 1.55,
                        }}
                      >
                        <div style={{ fontWeight: 800, marginBottom: 4 }}>
                          ✓ Official Commission Key: Option {selectedArticle.linkedPYQDetails.correctAnswer || 'C'}
                        </div>
                        {selectedArticle.linkedPYQDetails.explanation && (
                          <div style={{ color: '#047857' }}>
                            {selectedArticle.linkedPYQDetails.explanation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── PARIKSHAGPT EXCLUSIVE 2: PRELIMS PRACTICE QUESTION (TAILORED MICRO-QUIZ) ──── */}
              <div
                style={{
                  borderRadius: 16,
                  border: '1.5px solid rgba(13, 148, 136, 0.35)',
                  background: 'var(--surface, #f8fafc)',
                  padding: '22px 24px',
                  marginBottom: 24,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <Target style={{ width: 18, height: 18, color: '#0d9488' }} />
                  <span style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text, #0f172a)' }}>
                    Prelims Practice Question (Instant Comprehension Check)
                  </span>
                </div>

                <div style={{ fontSize: 16.5, fontWeight: 700, color: 'var(--text, #0f172a)', marginBottom: 16, lineHeight: 1.6 }}>
                  {selectedArticle.microQuiz.question}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 16 }}>
                  {selectedArticle.microQuiz.options.map((opt, idx) => {
                    const isSelected = quizSelection === idx;
                    const isCorrect = idx === selectedArticle.microQuiz.correctIndex;
                    let optBg = 'var(--bg, #ffffff)';
                    let optBorder = 'var(--border, #e2e8f0)';
                    let optColor = 'var(--text, #0f172a)';

                    if (quizSubmitted) {
                      if (isCorrect) {
                        optBg = '#ecfdf5';
                        optBorder = '#10b981';
                        optColor = '#065f46';
                      } else if (isSelected && !isCorrect) {
                        optBg = '#fef2f2';
                        optBorder = '#ef4444';
                        optColor = '#991b1b';
                      }
                    } else if (isSelected) {
                      optBg = 'rgba(13, 148, 136, 0.08)';
                      optBorder = '#0d9488';
                      optColor = '#0f766e';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (!quizSubmitted) setQuizSelection(idx);
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '12px 16px',
                          borderRadius: 10,
                          border: `1.5px solid ${optBorder}`,
                          background: optBg,
                          color: optColor,
                          fontSize: 15,
                          fontWeight: isSelected || (quizSubmitted && isCorrect) ? 750 : 500,
                          cursor: quizSubmitted ? 'default' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          transition: 'all 0.12s ease',
                        }}
                      >
                        <span
                          style={{
                            width: 25,
                            height: 25,
                            borderRadius: '50%',
                            border: `1.5px solid ${isSelected || (quizSubmitted && isCorrect) ? 'currentColor' : '#94a3b8'}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12.5,
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {!quizSubmitted ? (
                  <button
                    type="button"
                    disabled={quizSelection === null}
                    onClick={() => setQuizSubmitted(true)}
                    style={{
                      padding: '10px 22px',
                      borderRadius: 8,
                      background: quizSelection !== null ? '#0d9488' : '#94a3b8',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: 14,
                      fontWeight: 750,
                      cursor: quizSelection !== null ? 'pointer' : 'not-allowed',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    Check My Answer
                  </button>
                ) : (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: 9,
                      background: quizSelection === selectedArticle.microQuiz.correctIndex ? '#f0fdf4' : '#fffbeb',
                      border: `1px solid ${quizSelection === selectedArticle.microQuiz.correctIndex ? '#86efac' : '#fde68a'}`,
                      fontSize: 14.5,
                      lineHeight: 1.6,
                      color: '#1e293b',
                    }}
                  >
                    <span style={{ fontWeight: 800 }}>
                      {quizSelection === selectedArticle.microQuiz.correctIndex ? '✓ Correct! ' : 'Explanation: '}
                    </span>
                    {selectedArticle.microQuiz.explanation}
                  </div>
                )}
              </div>

              {/* ── PARIKSHAGPT EXCLUSIVE 3: PRELIMS TRAP WARNING (EXAMINER'S MINDSET) ───── */}
              {selectedArticle.trapWarning && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 12,
                    padding: '16px 20px',
                    marginBottom: 20,
                  }}
                >
                  <AlertTriangle style={{ width: 20, height: 20, color: '#d97706', flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#92400e', marginBottom: 4 }}>
                      Prelims Trap Warning (Examiner's Mindset):
                    </div>
                    <div style={{ fontSize: 15, color: '#78350f', lineHeight: 1.65, fontWeight: 500 }}>
                      {selectedArticle.trapWarning}
                    </div>
                  </div>
                </div>
              )}

              {/* ── HIGH-YIELD STATIC GK / SYLLABUS LINKAGE CALLOUT ───── */}
              {selectedArticle.staticGkLink && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    background: 'rgba(13, 148, 136, 0.05)',
                    border: '1.5px solid rgba(13, 148, 136, 0.35)',
                    borderRadius: 12,
                    padding: '16px 20px',
                    marginBottom: 24,
                  }}
                >
                  <BookOpen style={{ width: 20, height: 20, color: '#0d9488', flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f766e', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      ℹ️ Static GK / Syllabus Link
                    </div>
                    <div style={{ fontSize: 15, color: 'var(--text, #1e293b)', lineHeight: 1.65, fontWeight: 500 }}>
                      {selectedArticle.staticGkLink}
                    </div>
                  </div>
                </div>
              )}

              {/* ── PARIKSHAGPT EXCLUSIVE 4: MAINS PRACTICE QUESTION & ANSWER BLUEPRINT ───── */}
              <div
                style={{
                  borderRadius: 14,
                  background: 'var(--surface, #f8fafc)',
                  border: '1px solid var(--border, #cbd5e1)',
                  padding: '22px 24px',
                  marginBottom: 24,
                }}
              >
                <h3 style={{ fontSize: 16.5, fontWeight: 800, color: 'var(--text, #0f172a)', margin: '0 0 10px' }}>
                  Mains Practice Question:
                </h3>
                <p style={{ fontSize: 16, fontStyle: 'italic', color: 'var(--text, #1e293b)', margin: '0 0 16px', lineHeight: 1.7, fontWeight: 500 }}>
                  "{selectedArticle.mainsQuestion}"
                </p>

                {selectedArticle.mainsDimensions && selectedArticle.mainsDimensions.length > 0 && (
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0d9488', textTransform: 'uppercase', marginBottom: 10, letterSpacing: '0.04em' }}>
                      Answer Structure & Key Dimensions:
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                      {selectedArticle.mainsDimensions.map((dim, idx) => (
                        <div
                          key={idx}
                          style={{
                            background: 'var(--bg, #ffffff)',
                            border: '1px solid var(--border, #e2e8f0)',
                            borderRadius: 9,
                            padding: '12px 16px',
                            fontSize: 14.5,
                            color: 'var(--text, #1e293b)',
                            lineHeight: 1.6,
                          }}
                        >
                          {dim}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Syllabus Mapping footer tag */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 18px',
                  borderRadius: 10,
                  background: 'rgba(13, 148, 136, 0.05)',
                  border: '1px dashed rgba(13, 148, 136, 0.3)',
                  fontSize: 13,
                  color: '#0f766e',
                  fontWeight: 650,
                }}
              >
                <Layers style={{ width: 15, height: 15, flexShrink: 0 }} />
                <span>{selectedArticle.syllabusMapping}</span>
              </div>
            </article>
          ) : (
            /* ── FEED / LIST VIEW (TODAY'S ARTICLES) ────────────────────────── */
            <div>
              {/* Date Navigation & Actions Subheader */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                {/* Left Date selector */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setSelectedDayOfMonth(prev => Math.max(1, prev - 1))}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-sec)',
                      cursor: 'pointer',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <ChevronLeft style={{ width: 18, height: 18 }} />
                  </button>

                  <h2 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text, #0f172a)', margin: 0 }}>
                    {selectedDayOfMonth === latestDay ? `Today's High-Yield Briefing (${selectedDayOfMonth} Sep)` : `${selectedDayOfMonth} September 2026 Briefing`}
                  </h2>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayOfMonth(prev => Math.min(30, prev + 1));
                      setSelectedArticleId(null);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-sec)',
                      cursor: 'pointer',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <ChevronRight style={{ width: 18, height: 18 }} />
                  </button>
                </div>

                {/* Right Action buttons */}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    onClick={handleShare}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 14px',
                      borderRadius: 999,
                      border: '1px solid var(--border, #e2e8f0)',
                      background: 'var(--bg, #ffffff)',
                      color: 'var(--text, #0f172a)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Share2 style={{ width: 14, height: 14, color: '#0d9488' }} />
                    <span>Share Briefing</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 14px',
                      borderRadius: 999,
                      border: '1px solid var(--border, #e2e8f0)',
                      background: 'var(--bg, #ffffff)',
                      color: 'var(--text, #0f172a)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Download style={{ width: 14, height: 14, color: '#0d9488' }} />
                    <span>PDF / Print</span>
                  </button>
                </div>
              </div>

              {/* Target Exam / Commission & Regional Filter */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 10,
                  overflowX: 'auto',
                  paddingBottom: 2,
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-sec, #64748b)', whiteSpace: 'nowrap', marginRight: 4 }}>
                  🎯 Target Exam:
                </span>
                {[
                  { key: 'All', label: 'All Exams' },
                  { key: 'UPSC', label: '🇮🇳 UPSC CSE' },
                  { key: 'Regional', label: '🏛️ Regional State CA' },
                  { key: 'APPSC', label: '🏛️ APPSC (Andhra Pradesh)' },
                  { key: 'TSPSC', label: '🏛️ TSPSC (Telangana)' },
                ].map(ex => {
                  const isSelected = selectedExam === ex.key;
                  return (
                    <button
                      key={ex.key}
                      type="button"
                      onClick={() => setSelectedExam(ex.key)}
                      style={{
                        padding: '4px 12px',
                        borderRadius: 20,
                        border: isSelected ? '1.5px solid #0d9488' : '1px solid var(--border, #e2e8f0)',
                        background: isSelected ? '#0d9488' : 'var(--bg, #ffffff)',
                        color: isSelected ? '#ffffff' : 'var(--text, #0f172a)',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        boxShadow: isSelected ? '0 1px 3px rgba(13,148,136,0.3)' : 'none',
                        transition: 'all 0.12s ease',
                      }}
                    >
                      {ex.label}
                    </button>
                  );
                })}
              </div>

              {/* Syllabus Paper Filter Tabs */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 12,
                  overflowX: 'auto',
                  paddingBottom: 2,
                }}
              >
                {[
                  { key: 'All', label: 'All GS Papers' },
                  { key: 'GS 1', label: 'GS 1 (Geo/Hist)' },
                  { key: 'GS 2', label: 'GS 2 (Polity/IR)' },
                  { key: 'GS 3', label: 'GS 3 (Econ/Env)' },
                  { key: 'Editorials', label: '★ High-Yield Editorials' },
                ].map(p => {
                  const isSelected = selectedPaper === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setSelectedPaper(p.key)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: 20,
                        border: isSelected ? '1px solid #0d9488' : '1px solid var(--border, #e2e8f0)',
                        background: isSelected ? '#0d9488' : 'var(--bg, #ffffff)',
                        color: isSelected ? '#ffffff' : 'var(--text-sec, #64748b)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        transition: 'all 0.12s ease',
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {/* News Articles Cards List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {filteredArticles.length === 0 ? (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '44px 20px',
                      background: 'var(--surface, #f8fafc)',
                      borderRadius: 18,
                      border: '1.5px dashed var(--border, #cbd5e1)',
                    }}
                  >
                    <Calendar style={{ width: 34, height: 34, color: '#0d9488', margin: '0 auto 12px' }} />
                    <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text, #0f172a)', margin: '0 0 6px' }}>
                      No Articles Published for {selectedDayOfMonth} September 2026
                    </h3>
                    <p style={{ fontSize: 14, color: 'var(--text-sec, #64748b)', margin: '0 0 16px', maxWidth: 440, marginInline: 'auto', lineHeight: 1.6 }}>
                      Select a date with an active green dot in the Reading Consistency calendar to view that day's edition:
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
                      {Array.from(activeDatesInArticles).sort((a: number, b: number) => b - a).map((day: number) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setSelectedDayOfMonth(day)}
                          style={{
                            padding: '7px 14px',
                            borderRadius: 8,
                            border: '1.5px solid #0d9488',
                            background: selectedDayOfMonth === day ? '#0d9488' : 'rgba(13, 148, 136, 0.08)',
                            color: selectedDayOfMonth === day ? '#ffffff' : '#0d9488',
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: 'pointer',
                            transition: 'all 0.12s ease',
                          }}
                        >
                          September {day} Edition ({day === latestDay ? 'Latest' : `${day}th`}) →
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  filteredArticles.map(article => (
                  <div
                    key={article.id}
                    onClick={() => setSelectedArticleId(article.id)}
                    style={{
                      background: 'var(--bg, #ffffff)',
                      border: '1px solid var(--border, #e2e8f0)',
                      borderRadius: 18,
                      padding: '18px 20px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 16,
                      boxShadow: '0 2px 8px -4px rgba(15,23,42,0.06)',
                      transition: 'all 0.16s ease',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.borderColor = '#0d9488';
                      e.currentTarget.style.boxShadow = '0 6px 18px -4px rgba(13,148,136,0.12)';
                      e.currentTarget.style.transform = 'translateY(-1px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.borderColor = 'var(--border, #e2e8f0)';
                      e.currentTarget.style.boxShadow = '0 2px 8px -4px rgba(15,23,42,0.06)';
                      e.currentTarget.style.transform = 'none';
                    }}
                  >
                    {/* Thematic Icon */}
                    {renderIcon(article.iconType)}

                    {/* Article Details */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: 11, fontWeight: 750, color: 'var(--text-sec, #64748b)' }}>
                            {article.source} {article.page && `• ${article.page}`}
                          </span>

                          {article.tags.map((tag, i) => (
                            <span
                              key={i}
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: 5,
                                background: tag.bg,
                                color: tag.color,
                              }}
                            >
                              {tag.text}
                            </span>
                          ))}
                        </div>

                        {/* Bookmark quick toggle */}
                        <button
                          type="button"
                          onClick={e => toggleBookmark(article.id, e)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: bookmarkedIds.has(article.id) ? '#0d9488' : '#94a3b8',
                            cursor: 'pointer',
                            padding: 4,
                          }}
                        >
                          {bookmarkedIds.has(article.id) ? (
                            <BookmarkCheck style={{ width: 16, height: 16 }} />
                          ) : (
                            <Bookmark style={{ width: 16, height: 16 }} />
                          )}
                        </button>
                      </div>

                      <h2
                        style={{
                          fontSize: 16,
                          fontWeight: 800,
                          color: 'var(--text, #0f172a)',
                          margin: '0 0 6px',
                          letterSpacing: '-0.015em',
                          lineHeight: 1.35,
                        }}
                      >
                        {article.title}
                      </h2>

                      <p
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text-sec, #64748b)',
                          margin: '0 0 10px',
                          lineHeight: 1.5,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                        }}
                      >
                        {article.leadSummary}
                      </p>

                      {/* ParikshaGPT Exclusive: Connected PYQ preview capsule */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'rgba(13, 148, 136, 0.05)',
                          border: '1px solid rgba(13, 148, 136, 0.18)',
                          borderRadius: 8,
                          padding: '6px 10px',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#0f766e', fontWeight: 650 }}>
                          <Sparkles style={{ width: 12, height: 12, color: '#0d9488' }} />
                          <span>Connected PYQ: {article.pyqTrend.exam} {article.pyqTrend.year} ({article.pyqTrend.topic})</span>
                        </div>

                        <span style={{ fontSize: 11.5, fontWeight: 750, color: '#0d9488', display: 'flex', alignItems: 'center', gap: 2 }}>
                          Read & Solve →
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
              </div>
            </div>
          )}
        </div>

        {/* ── RIGHT STICKY SIDEBAR (ParikshaGPT Habit & Mastery Engine) ─────── */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            position: 'sticky',
            top: 20,
          }}
        >
          {/* Card 1: Daily Current Affairs Sprint (Pedagogy & Direct Practice) */}
          <div
            style={{
              borderRadius: 18,
              background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.12) 0%, rgba(20, 184, 166, 0.05) 100%)',
              padding: '20px 22px',
              border: '1.5px solid rgba(13, 148, 136, 0.3)',
              boxShadow: '0 4px 16px -6px rgba(13, 148, 136, 0.15)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Target style={{ width: 18, height: 18, color: '#0d9488' }} />
              <div style={{ fontSize: 16, fontWeight: 850, color: '#0f766e' }}>
                Today's MCQ Sprint
              </div>
            </div>

            <p style={{ fontSize: 12.5, color: '#134e4a', margin: '0 0 14px', lineHeight: 1.45 }}>
              5 high-yield multiple choice questions generated from today’s Hindu, Express, and PIB news analysis.
            </p>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 8,
                background: '#ffffff',
                border: '1px solid rgba(13, 148, 136, 0.2)',
                marginBottom: 14,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 650, color: '#334155' }}>Sprint Length</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#0d9488' }}>5 Questions • 5 Mins</span>
            </div>

            <button
              type="button"
              onClick={handleStartDailySprint}
              style={{
                width: '100%',
                padding: '11px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, #0d9488, #14b8a6)',
                color: '#ffffff',
                border: 'none',
                fontSize: 13.5,
                fontWeight: 750,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(13, 148, 136, 0.35)',
                transition: 'transform 0.15s ease',
              }}
              onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-1px)')}
              onMouseLeave={e => (e.currentTarget.style.transform = 'none')}
            >
              Start 5-Minute Sprint →
            </button>
          </div>

          {/* Card 2: Daily Progress Consistency Calendar */}
          <div
            style={{
              borderRadius: 18,
              background: 'var(--bg, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              padding: '20px 22px',
              boxShadow: '0 2px 10px -4px rgba(15,23,42,0.06)',
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #0f172a)', marginBottom: 12 }}>
              Reading & Test Consistency
            </div>

            {/* Month Navigator Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '4px 0 12px',
              }}
            >
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'var(--text-sec)', cursor: 'pointer', padding: 2 }}
              >
                <ChevronLeft style={{ width: 16, height: 16 }} />
              </button>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #0f172a)' }}>
                September 2026
              </div>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'var(--text-sec)', cursor: 'pointer', padding: 2 }}
              >
                <ChevronRight style={{ width: 16, height: 16 }} />
              </button>
            </div>

            {/* Calendar Day Labels */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                textAlign: 'center',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-tert, #94a3b8)',
                marginBottom: 8,
              }}
            >
              <span>Su</span>
              <span>M</span>
              <span>T</span>
              <span>W</span>
              <span>Th</span>
              <span>F</span>
              <span>S</span>
            </div>

            {/* Calendar Days Matrix */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: 4,
                textAlign: 'center',
              }}
            >
              {calendarDays.map((d, index) => {
                const isSelected = !d.isOtherMonth && d.num === selectedDayOfMonth;
                const isToday = !d.isOtherMonth && d.num === latestDay;

                let bg = 'transparent';
                let color = d.isOtherMonth ? 'var(--text-tert, #cbd5e1)' : 'var(--text, #334155)';
                let border = '1.5px solid transparent';

                if (isSelected) {
                  border = '1.5px solid #0d9488';
                  color = '#0d9488';
                  bg = 'rgba(13, 148, 136, 0.08)';
                } else if (isToday) {
                  border = '1.5px solid #0d9488';
                }

                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      if (!d.isOtherMonth) {
                        setSelectedDayOfMonth(d.num);
                      }
                    }}
                    style={{
                      aspectRatio: '1',
                      borderRadius: '50%',
                      border,
                      background: bg,
                      color,
                      fontSize: 12,
                      fontWeight: isSelected || isToday ? 800 : 500,
                      cursor: d.isOtherMonth ? 'default' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                      padding: 0,
                    }}
                  >
                    <span>{d.num}</span>

                    {/* Status dot */}
                    {d.status === 'completed' && (
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 2,
                          width: 3.5,
                          height: 3.5,
                          borderRadius: '50%',
                          background: '#10b981',
                        }}
                      />
                    )}
                    {d.status === 'in_progress' && (
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 2,
                          width: 3.5,
                          height: 3.5,
                          borderRadius: '50%',
                          background: '#f59e0b',
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Calendar Legend */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--border, #f1f5f9)',
                fontSize: 10.5,
                color: 'var(--text-sec, #64748b)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
                <span>Mastered</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f59e0b' }} />
                <span>In Progress</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#cbd5e1' }} />
                <span>Pending</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
