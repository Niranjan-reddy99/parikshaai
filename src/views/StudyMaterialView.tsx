import { useState } from 'react';
import { Download, Lock, CheckCircle2, BookOpen, Sparkles, Eye, FileText, ArrowRight, X, ChevronLeft, ChevronRight, Layers, ShieldCheck, Zap } from 'lucide-react';
import { type AppUser, type View } from '../types';
import { phCapture } from '../lib/posthog';

interface StudyMaterialViewProps {
  user: AppUser | null;
  setView: (view: View) => void;
  onOpenAuth: () => void;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface MaterialItem {
  id: string;
  title: string;
  category: 'biology' | 'physics' | 'chemistry' | 'history' | 'polity';
  categoryLabel: string;
  pages: number;
  fileSize: string;
  pdfUrl: string;
  coverImage: string;
  examTags: string[];
  description: string;
  status: 'available' | 'coming_soon';
  chapters: string[];
  features: string[];
  previewImages: { label: string; src: string }[];
}

const STUDY_MATERIALS: MaterialItem[] = [
  {
    id: 'biology-master-notes',
    title: 'Biology — Complete Master Revision Notes',
    category: 'biology',
    categoryLabel: 'Biology & Life Sciences',
    pages: 22,
    fileSize: '7.2 MB',
    pdfUrl: '/study-material/Biology_Complete_Master_Revision_Notes_ParikshaGPT.pdf',
    coverImage: '/study-material/biology_cover.png',
    examTags: ['SSC CGL / CHSL', 'RRB NTPC', 'APPSC Group 1 & 2', 'TSPSC Group 1, 2, 3', 'Police SI & Constable', 'UPSC Prelims'],
    description: 'Comprehensive, color-coded visual revision handbook crafted specifically for competitive exams. Combines high-yield tables, comparative "Don\'t Confuse" callouts, and rapid-fire one-liners.',
    status: 'available',
    chapters: [
      '1. Cell Biology — Unit of Life (Organelles, Mitosis vs Meiosis)',
      '2. Genetics & Heredity (Mendel\'s Laws, DNA/RNA, Genetic Disorders)',
      '3. Human Physiology — Part I (Digestive & Circulatory Systems)',
      '4. Human Physiology — Part II (Respiratory & Excretory Systems)',
      '5. Human Physiology — Part III (Nervous, Endocrine & Skeletal)',
      '6. Sense Organs & Human Reproduction (Eye defects, Ear, Embryology)',
      '7. Plant Science (5 Kingdoms, Tissues, Monocot vs Dicot)',
      '8. Plant Physiology & Economic Botany (Photosynthesis, Hormones)',
      '9. Animal Kingdom & Zoology (Invertebrates, Chordates, Snakes, Human Evolution)',
      '10. Biomolecules & Nutrition (Carbs, Proteins, Fats, Enzymes)',
      '11. Vitamins & Minerals High-Yield Tables (Deficiency Diseases & Sources)',
      '12. Health, Diseases & Static GK (Pathogens, Vaccines, 40 Golden One-Liners)',
    ],
    features: [
      '🎨 4-Color taxonomy: Core Facts (Yellow), Organs/Examples (Green), Diseases (Pink), Data (Blue)',
      '⚠️ "Don\'t Confuse" comparative trap boxes for trick options',
      '💡 High-retention mnemonics (D-T-K, P-F-A-N, "In(sulin) sinks sugar")',
      '⚡ 30-Second Rapid-Revision checkpoints at end of key chapters',
      '🎯 40 Golden Master One-Liners covering the highest-yield exam questions',
    ],
    previewImages: [
      { label: 'Cover & Index', src: '/study-material/preview/p1_cover.png' },
      { label: 'Cell Biology', src: '/study-material/preview/p2_cell.png' },
      { label: 'Human Physiology', src: '/study-material/preview/p4_physiology.png' },
      { label: 'Biomolecules & Nutrition', src: '/study-material/preview/p14_nutrition.png' },
      { label: 'Rapid Revision One-Liners', src: '/study-material/preview/p22_oneliners.png' },
    ],
  },
  {
    id: 'physics-master-notes',
    title: 'Physics — Formulae & Conceptual Master Compendium',
    category: 'physics',
    categoryLabel: 'Physics & Applied Sciences',
    pages: 20,
    fileSize: '6.5 MB',
    pdfUrl: '#',
    coverImage: '',
    examTags: ['SSC CGL', 'RRB ALP & Tech', 'State PSCs', 'Police SI', 'UPSC Prelims'],
    description: 'Master summaries covering Mechanics, Ray & Wave Optics, Electricity, Magnetism, Thermodynamics, Sound waves, and Modern Physics with official PYQ trap analysis.',
    status: 'coming_soon',
    chapters: [
      'Units, Dimensions & Error Analysis',
      'Kinematics, Laws of Motion & Gravitation',
      'Work, Energy & Power',
      'Thermodynamics, Heat Transfer & Kinetic Theory',
      'Wave Motion, Sound & Doppler Effect',
      'Geometrical & Physical Optics (Lenses, Mirrors, Phenomena)',
      'Current Electricity & Magnetic Effects',
      'Modern Physics, Nuclear Energy & Semiconductors',
    ],
    features: [
      'All high-yield formulae with SI units and dimensions',
      'Real exam traps on concave/convex lenses & mirrors',
      'Electricity circuit numerical shortcuts',
    ],
    previewImages: [],
  },
  {
    id: 'chemistry-master-notes',
    title: 'Chemistry — Core Concepts & Reaction Guide',
    category: 'chemistry',
    categoryLabel: 'Chemistry & Materials',
    pages: 18,
    fileSize: '5.8 MB',
    pdfUrl: '#',
    examTags: ['SSC CGL', 'RRB', 'State PSC', 'Police SI', 'UPSC Prelims'],
    description: 'Concise visual guide covering Acids, Bases & Salts, Periodic Table trends, Polymers, Everyday Environmental Chemistry, and Metallurgy.',
    status: 'coming_soon',
    chapters: [
      'Atomic Structure & Periodic Classification Trends',
      'Chemical Bonding & Redox Reactions',
      'Acids, Bases, Salts & pH Scale',
      'Metals, Non-metals & Extraction Metallurgy',
      'Organic Chemistry Basics & Functional Groups',
      'Polymers, Fibres, Soaps & Detergents',
      'Environmental Chemistry & Greenhouse Gases',
    ],
    features: [
      'Quick pH comparison of common household & biological fluids',
      'Alloys and their composition master chart',
      'Important ores and commercial extraction methods',
    ],
    previewImages: [],
  },
  {
    id: 'telangana-movement-notes',
    title: 'Telangana Movement & State Formation Matrix (1948–2014)',
    category: 'history',
    categoryLabel: 'State Specific / Telangana',
    pages: 35,
    fileSize: '8.4 MB',
    pdfUrl: '#',
    examTags: ['TSPSC Group 1, 2, 3, 4', 'TSLPRB SI & Constable', 'Telangana Exams'],
    description: 'Complete chronological blueprint from Hyderabad State accession (1948), Gentlemen\'s Agreement (1956), 1969 Agitation, GO 36, Committees (Wanchoo, Bhargava, Kumarayya), to the 2014 AP Reorganisation Act.',
    status: 'coming_soon',
    chapters: [
      'Phase I: Idea of Telangana (1948–1970)',
      'Hyderabad State & Operation Polo (1948)',
      '1952 Mulki Agitation & Fazal Ali SRC Report',
      'Gentlemen\'s Agreement (1956) & Andhra Pradesh Formation',
      '1969 Telangana Agitation — Chronology, GO 36 & Leaders',
      'Key Committees: Wanchoo, Vashishta Bhargava & Kumarayya',
      'Eight-Point & Five-Point Formulae, 32nd Constitutional Amendment',
      'Phase II: Mobilisational Phase (1971–1990) & Mass Organisations',
      'Phase III: Towards Statehood (1991–2014) & AP Reorganisation Act 2014',
    ],
    features: [
      'Exact committee members, appointment dates, and recommendation matrices',
      'Trade unions, student bodies, and literary movement poets catalog',
      'High-yield PYQ patterns from TSPSC Group 2 Paper IV',
    ],
    previewImages: [],
  },
];

export function StudyMaterialView({ user, setView: _setView, onOpenAuth, onShowToast }: StudyMaterialViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [downloading, setDownloading] = useState(false);

  const filteredMaterials = STUDY_MATERIALS.filter(m => {
    if (selectedCategory === 'all') return true;
    return m.category === selectedCategory;
  });

  const handleDownload = (material: MaterialItem) => {
    if (!user) {
      onOpenAuth();
      return;
    }

    if (material.status === 'coming_soon') {
      onShowToast?.('This study material is currently being prepared and will be released soon!', 'info');
      return;
    }

    setDownloading(true);
    phCapture('study_material_download', {
      material_id: material.id,
      title: material.title,
      user_id: user.uid,
    });

    // Create a temporary anchor to trigger native download
    const link = document.createElement('a');
    link.href = material.pdfUrl;
    link.download = `${material.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_ParikshaGPT.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      setDownloading(false);
      onShowToast?.('Download started! Check your downloads folder.', 'success');
    }, 800);
  };

  const handleOpenPreview = (material: MaterialItem) => {
    setPreviewItem(material);
    setPreviewPageIndex(0);
    phCapture('study_material_preview_opened', {
      material_id: material.id,
      title: material.title,
    });
  };

  return (
    <div className="study-material-shell" style={{ maxWidth: 1080, margin: '0 auto', padding: '16px 16px 60px', fontFamily: 'var(--font-sans)' }}>
      
      {/* Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(20, 184, 166, 0.1) 100%)',
        border: '1px solid var(--border)',
        borderRadius: 20,
        padding: '28px 24px',
        marginBottom: 24,
        position: 'relative',
        overflow: 'hidden',
      }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: 'rgba(16, 185, 129, 0.12)', color: '#059669', borderRadius: 99, fontSize: 11.5, fontWeight: 700, marginBottom: 12 }}>
          <Sparkles size={14} />
          FREE REVISION RESOURCE LIBRARY
        </div>
        <h1 style={{ fontSize: 'clamp(22px, 3.5vw, 30px)', fontWeight: 850, margin: '0 0 8px 0', color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
          Study Material & Master Revision Notes
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-sec)', maxWidth: 740, lineHeight: 1.6 }}>
          Hand-crafted visual revision handbooks, high-yield comparative cheat sheets, and examiner trap matrices.
          Free to download for registered <strong style={{ color: 'var(--text)' }}>ParikshaGPT</strong> aspirants.
        </p>

        {!user && (
          <div style={{
            marginTop: 18,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 16px',
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
          }}>
            <Lock size={16} style={{ color: '#f59e0b', flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: 'var(--text-sec)' }}>
              Sign in with your Google account to unlock instant PDF downloads.
            </span>
            <button
              onClick={onOpenAuth}
              style={{
                background: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '6px 14px',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'background 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#1d4ed8')}
              onMouseLeave={(e) => (e.currentTarget.style.background = '#2563eb')}
            >
              Sign In Free
            </button>
          </div>
        )}
      </div>

      {/* Category Filter Pills */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 12, marginBottom: 20, scrollbarWidth: 'none' }}>
        {[
          { id: 'all', label: 'All Resources' },
          { id: 'biology', label: '🧬 Biology' },
          { id: 'physics', label: '⚡ Physics' },
          { id: 'chemistry', label: '🧪 Chemistry' },
          { id: 'history', label: '🏛️ Telangana & History' },
        ].map(cat => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                border: active ? '1px solid #2563eb' : '1px solid var(--border)',
                background: active ? '#2563eb' : 'var(--bg-alt)',
                color: active ? '#ffffff' : 'var(--text-sec)',
                padding: '7px 14px',
                borderRadius: 99,
                fontSize: 13,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Primary Available Material: Featured Card */}
      {filteredMaterials.map((mat) => {
        const isAvailable = mat.status === 'available';

        return (
          <div
            key={mat.id}
            style={{
              background: 'var(--bg)',
              border: isAvailable ? '1.5px solid rgba(37, 99, 235, 0.25)' : '1px solid var(--border)',
              borderRadius: 20,
              padding: 'clamp(18px, 3vw, 28px)',
              marginBottom: 28,
              boxShadow: isAvailable ? '0 10px 30px -10px rgba(37, 99, 235, 0.12)' : 'none',
              opacity: isAvailable ? 1 : 0.88,
              transition: 'transform 0.2s ease, box-shadow 0.2s ease',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24, alignItems: 'start' }}>
              
              {/* Left Column: Visual Cover & Preview Trigger */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div 
                  onClick={() => isAvailable && handleOpenPreview(mat)}
                  style={{
                    position: 'relative',
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: '1px solid var(--border)',
                    boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)',
                    cursor: isAvailable ? 'pointer' : 'default',
                    background: '#f8fafc',
                    maxHeight: 420,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                  title={isAvailable ? 'Click to preview pages' : undefined}
                >
                  {mat.coverImage ? (
                    <img 
                      src={mat.coverImage} 
                      alt={mat.title}
                      style={{ width: '100%', height: 'auto', display: 'block', objectFit: 'contain' }}
                      loading="lazy"
                    />
                  ) : (
                    <div style={{ padding: '60px 20px', textAlign: 'center' }}>
                      <BookOpen size={48} style={{ color: 'var(--text-tert)', marginBottom: 12 }} />
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-sec)' }}>Handbook In Production</div>
                    </div>
                  )}

                  {isAvailable && (
                    <div style={{
                      position: 'absolute',
                      bottom: 12,
                      right: 12,
                      background: 'rgba(15, 23, 42, 0.85)',
                      backdropFilter: 'blur(6px)',
                      color: '#ffffff',
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: '5px 10px',
                      borderRadius: 99,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}>
                      <Eye size={13} />
                      Preview Pages
                    </div>
                  )}

                  <div style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    background: isAvailable ? '#10b981' : '#64748b',
                    color: '#ffffff',
                    fontSize: 10.5,
                    fontWeight: 800,
                    padding: '3px 9px',
                    borderRadius: 6,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}>
                    {isAvailable ? `${mat.pages} Pages PDF` : 'Coming Soon'}
                  </div>
                </div>

                {isAvailable && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => handleOpenPreview(mat)}
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '10px 14px',
                        background: 'var(--bg-alt)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 650,
                        color: 'var(--text)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#2563eb')}
                      onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
                    >
                      <Eye size={15} />
                      View Sample Pages
                    </button>

                    <a
                      href={mat.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '10px 14px',
                        background: 'var(--bg-alt)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 650,
                        color: 'var(--text-sec)',
                        textDecoration: 'none',
                        transition: 'all 0.15s ease',
                      }}
                      title="Open PDF directly in browser"
                    >
                      <FileText size={15} />
                      Direct Link
                    </a>
                  </div>
                )}
              </div>

              {/* Right Column: Details, Chapters, Traps & Download Action */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 750, color: '#2563eb', background: 'rgba(37, 99, 235, 0.1)', padding: '2px 8px', borderRadius: 5 }}>
                    {mat.categoryLabel}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-tert)' }}>•</span>
                  <span style={{ fontSize: 12, color: 'var(--text-sec)' }}>{mat.fileSize}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-tert)' }}>•</span>
                  <span style={{ fontSize: 12, color: '#10b981', fontWeight: 700 }}>100% Free</span>
                </div>

                <h2 style={{ fontSize: 'clamp(18px, 2.4vw, 22px)', fontWeight: 800, color: 'var(--text)', margin: '0 0 10px 0', lineHeight: 1.3 }}>
                  {mat.title}
                </h2>

                <p style={{ fontSize: 13.5, color: 'var(--text-sec)', margin: '0 0 16px 0', lineHeight: 1.6 }}>
                  {mat.description}
                </p>

                {/* Exam Tags */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                    Targeted Exams:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {mat.examTags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          fontSize: 11.5,
                          padding: '3px 8px',
                          background: 'var(--bg-alt)',
                          border: '1px solid var(--border)',
                          borderRadius: 6,
                          color: 'var(--text-sec)',
                          fontWeight: 500,
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Key Features / Pedagogy */}
                <div style={{
                  background: 'var(--bg-alt)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 18,
                }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Zap size={13} style={{ color: '#f59e0b' }} />
                    High-Yield Visual Pedagogy
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {mat.features.map((feat, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text-sec)', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <span style={{ flexShrink: 0, marginTop: 1 }}>•</span>
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Table of Contents Accordion / List */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                    Chapters Included ({mat.chapters.length}):
                  </div>
                  <div style={{
                    maxHeight: 140,
                    overflowY: 'auto',
                    padding: '8px 10px',
                    background: 'var(--bg-alt)',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    fontSize: 12,
                    color: 'var(--text-sec)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}>
                    {mat.chapters.map((ch, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={12} style={{ color: '#10b981', flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action Button: Download / Sign In */}
                <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                  {isAvailable ? (
                    user ? (
                      <button
                        onClick={() => handleDownload(mat)}
                        disabled={downloading}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 10,
                          padding: '13px 20px',
                          background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 12,
                          fontSize: 14,
                          fontWeight: 750,
                          cursor: downloading ? 'wait' : 'pointer',
                          boxShadow: '0 8px 20px -4px rgba(37, 99, 235, 0.4)',
                          transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
                        onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
                      >
                        <Download size={17} />
                        {downloading ? 'Preparing Download...' : `Download Free PDF (${mat.fileSize})`}
                      </button>
                    ) : (
                      <div>
                        <button
                          onClick={onOpenAuth}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 10,
                            padding: '13px 20px',
                            background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 12,
                            fontSize: 14,
                            fontWeight: 750,
                            cursor: 'pointer',
                            boxShadow: '0 8px 20px -4px rgba(37, 99, 235, 0.4)',
                            transition: 'transform 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
                          onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
                        >
                          <Lock size={16} />
                          Sign In to Download Free PDF ({mat.fileSize})
                        </button>
                        <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--text-tert)', marginTop: 8 }}>
                          Free lifetime download for registered users. No credit card required.
                        </div>
                      </div>
                    )
                  ) : (
                    <button
                      disabled
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '12px 20px',
                        background: 'var(--bg-alt)',
                        color: 'var(--text-tert)',
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        fontSize: 13,
                        fontWeight: 650,
                        cursor: 'not-allowed',
                      }}
                    >
                      <Layers size={15} />
                      Curating Official PYQs & Visual Notes (Releasing Soon)
                    </button>
                  )}
                </div>

              </div>

            </div>
          </div>
        );
      })}

      {/* Revision Strategy Guide Card */}
      <div style={{
        marginTop: 20,
        background: 'var(--bg-alt)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: '22px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} style={{ color: '#10b981' }} />
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>
            How to Use These Master Notes for 30-Minute Revisions
          </h3>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-sec)', lineHeight: 1.6 }}>
          1. <strong>First Pass:</strong> Read each chapter once to absorb the 4-color coded relationships (Yellow for Core Facts, Pink for Diseases/Defects, Blue for Critical Data).<br />
          2. <strong>Trap Avoidance:</strong> Pay strict attention to the ⚠️ <em>"Don't Confuse"</em> callout boxes before answering any questions in Mock or Practice sessions.<br />
          3. <strong>Pre-Exam Night:</strong> Review the <strong>Section 12: 40 Golden Master One-Liners</strong> and 30-second flash summaries right before your exam day.
        </p>
      </div>

      {/* Interactive In-App Preview Modal */}
      {previewItem && (
        <div
          onClick={() => setPreviewItem(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(860px, 100%)',
              maxHeight: '92vh',
              background: 'var(--bg)',
              borderRadius: 20,
              border: '1px solid var(--border)',
              boxShadow: '0 25px 70px rgba(0,0,0,0.4)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg-alt)',
            }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>
                  {previewItem.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-sec)' }}>
                  Sample Page {previewPageIndex + 1} of {previewItem.previewImages.length}: {previewItem.previewImages[previewPageIndex]?.label}
                </div>
              </div>
              <button
                onClick={() => setPreviewItem(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-tert)',
                  cursor: 'pointer',
                  padding: 6,
                  borderRadius: 8,
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body: Active Preview Page Image */}
            <div style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              padding: 16,
              background: 'rgba(0,0,0,0.03)',
            }}>
              {previewItem.previewImages[previewPageIndex] && (
                <img
                  src={previewItem.previewImages[previewPageIndex].src}
                  alt={previewItem.previewImages[previewPageIndex].label}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '68vh',
                    borderRadius: 8,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.15)',
                    objectFit: 'contain',
                  }}
                />
              )}
            </div>

            {/* Modal Footer: Page Navigation & Download CTA */}
            <div style={{
              padding: '14px 20px',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}>
              {/* Pagination controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  disabled={previewPageIndex === 0}
                  onClick={() => setPreviewPageIndex((p) => Math.max(0, p - 1))}
                  style={{
                    background: 'var(--bg-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '6px 12px',
                    cursor: previewPageIndex === 0 ? 'not-allowed' : 'pointer',
                    opacity: previewPageIndex === 0 ? 0.4 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12.5,
                    color: 'var(--text)',
                  }}
                >
                  <ChevronLeft size={16} /> Previous
                </button>

                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sec)' }}>
                  {previewPageIndex + 1} / {previewItem.previewImages.length}
                </span>

                <button
                  disabled={previewPageIndex === previewItem.previewImages.length - 1}
                  onClick={() => setPreviewPageIndex((p) => Math.min(previewItem.previewImages.length - 1, p + 1))}
                  style={{
                    background: 'var(--bg-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '6px 12px',
                    cursor: previewPageIndex === previewItem.previewImages.length - 1 ? 'not-allowed' : 'pointer',
                    opacity: previewPageIndex === previewItem.previewImages.length - 1 ? 0.4 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12.5,
                    color: 'var(--text)',
                  }}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>

              {/* Download / Sign in button */}
              <div>
                {user ? (
                  <button
                    onClick={() => {
                      setPreviewItem(null);
                      handleDownload(previewItem);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 18px',
                      background: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Download size={15} />
                    Download Full 22-Page PDF ({previewItem.fileSize})
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setPreviewItem(null);
                      onOpenAuth();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 18px',
                      background: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Lock size={15} />
                    Sign In to Download Full PDF
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
