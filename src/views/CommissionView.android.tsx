import { type CSSProperties } from 'react';
import { ArrowLeft, ChevronRight, FileText, Lock } from 'lucide-react';
import { COMMISSION_FULL_NAMES } from '../lib/examUtils';
import { getCommissionEmblemSrc } from '../lib/displayMeta';
import { type CommissionMap, type View } from '../types';

interface CommissionViewProps {
  selectedCommission: string;
  commissionMap: CommissionMap;
  searchQuery: string;
  setView: (view: View) => void;
  openExam: (examName: string, commission: string, examType: string) => void;
  startPractice: (examName: string, year: number) => void;
  startMockExam: (examName: string, year: number) => void;
  setSelectedExamName: (value: string) => void;
  setSelectedExamType: (value: string) => void;
  setSelectedYear: (value: number) => void;
  isLocked: (examName: string, year: number, commission?: string) => boolean;
  onLockedClick: () => void;
  isLoading?: boolean;
  onRetryLoad?: () => void;
}

const ACCENTS: Record<string, string> = {
  UPSC: '#2563eb', APPSC: '#059669', TSPSC: '#7c3aed', TSLPRB: '#0891b2',
  APSLPRB: '#0369a1', APHC: '#3949ab', TSHC: '#7b1fa2', SSC: '#d97706',
  IBPS: '#3b82f6', RRB: '#dc2626',
};

export function CommissionView({
  selectedCommission,
  commissionMap,
  searchQuery,
  setView,
  openExam,
  isLocked,
  onLockedClick,
}: CommissionViewProps) {
  const exams = commissionMap[selectedCommission] || {};
  const query = searchQuery.trim().toLowerCase();
  const accent = ACCENTS[selectedCommission] || '#0f766e';
  const emblem = getCommissionEmblemSrc(selectedCommission);

  const papers = Object.entries(exams)
    .filter(([examType, info]) => !query || [examType, info.fullName, ...(info.years || []).map(String)].join(' ').toLowerCase().includes(query))
    .sort(([aType, a], [bType, b]) => {
      const aLatest = a.years[0] || 0;
      const bLatest = b.years[0] || 0;
      const aLocked = isLocked(a.fullName, aLatest, selectedCommission);
      const bLocked = isLocked(b.fullName, bLatest, selectedCommission);
      if (aLocked !== bLocked) return aLocked ? 1 : -1;
      return aType.localeCompare(bType, undefined, { numeric: true, sensitivity: 'base' });
    });

  const totalQuestions = papers.reduce((sum, [, info]) => sum + info.count, 0);
  const yearCount = new Set(papers.flatMap(([, info]) => info.years)).size;

  return (
    <main className="commission-clean-shell" style={{ '--commission-accent': accent } as CSSProperties}>
      <header className="commission-clean-header">
        <button type="button" onClick={() => setView('home')} aria-label="Back to papers"><ArrowLeft size={17} /></button>
        <span className="commission-clean-emblem">
          {emblem ? <img src={emblem} alt="" /> : selectedCommission.slice(0, 2)}
        </span>
        <div>
          <span>EXAM BOARD</span>
          <h1>{selectedCommission}</h1>
          <p>{COMMISSION_FULL_NAMES[selectedCommission] || selectedCommission}</p>
        </div>
        <div className="commission-clean-summary">
          <span><strong>{papers.length}</strong> papers</span>
          <i />
          <span><strong>{totalQuestions.toLocaleString('en-IN')}</strong> questions</span>
          <i />
          <span><strong>{yearCount}</strong> years</span>
        </div>
      </header>

      <div className="commission-list-heading">
        <div><h2>Available papers</h2><p>Select a paper to choose its year and attempt mode.</p></div>
        <span>{papers.length} result{papers.length === 1 ? '' : 's'}</span>
      </div>

      {papers.length === 0 ? (
        <div className="commission-clean-empty"><FileText size={23} /><strong>No papers found</strong><p>{query ? `Nothing matches “${searchQuery}”.` : `No papers are currently available for ${selectedCommission}.`}</p></div>
      ) : (
        <section className="commission-paper-list">
          {papers.map(([examType, info]) => {
            const latestYear = info.years[0];
            const locked = isLocked(info.fullName, latestYear, selectedCommission);
            const abbreviation = examType.split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase();
            const open = () => locked ? onLockedClick() : openExam(info.fullName, selectedCommission, examType);

            return (
              <article className="commission-paper-card" key={examType} data-locked={locked} onClick={open}>
                <span className="commission-paper-mark">{abbreviation}</span>
                <div className="commission-paper-main">
                  <div className="commission-paper-title">
                    <h3>{info.fullName || examType}</h3>
                    {locked && <span><Lock size={10} /> Premium</span>}
                  </div>
                  <p>{info.count.toLocaleString('en-IN')} questions · {info.years.length} {info.years.length === 1 ? 'year' : 'years'}</p>
                  <div className="commission-paper-years">
                    {info.years.slice(0, 4).map(year => <span key={year}>{year}</span>)}
                    {info.years.length > 4 && <span>+{info.years.length - 4}</span>}
                  </div>
                </div>
                <button type="button" onClick={event => { event.stopPropagation(); open(); }}>
                  {locked ? <Lock size={14} /> : null}
                  <span>{locked ? 'Unlock' : 'Open paper'}</span>
                  <ChevronRight size={16} />
                </button>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
