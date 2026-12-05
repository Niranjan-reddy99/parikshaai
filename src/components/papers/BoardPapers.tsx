import { type CSSProperties } from 'react';
import { ArrowLeft, ChevronRight, Crown, FileText, Lock, Play, RefreshCw, Timer } from 'lucide-react';
import { COMMISSION_FULL_NAMES } from '../../lib/examUtils';
import { getCommissionEmblemSrc } from '../../lib/displayMeta';
import { type CommissionMap, type ExamInfo, type View } from '../../types';
import { difficultyShares, displayPaperName, paperBadge } from './paperUtils';
import './papers.css';

/* Exam list for one board (APPSC, TSPSC, ...). Used on phone and laptop.
   Free papers come first with Practice / Exam buttons; Premium papers follow
   in their own section with one "Unlock" action. */

export const BOARD_ACCENTS: Record<string, string> = {
  UPSC: '#2563eb', APPSC: '#059669', TSPSC: '#7c3aed', TGPSC: '#7c3aed', TSLPRB: '#0891b2',
  APSLPRB: '#0369a1', APHC: '#3949ab', TSHC: '#7b1fa2', SSC: '#d97706', IBPS: '#3b82f6', RRB: '#dc2626',
};
export const boardAccent = (commission: string) => BOARD_ACCENTS[commission] || '#0b7f7e';

export interface BoardPapersProps {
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

type Paper = { examType: string; info: ExamInfo; locked: boolean; latestYear: number };

export function BoardPapers({
  selectedCommission, commissionMap, searchQuery, setView, openExam, startPractice, startMockExam,
  setSelectedExamName, setSelectedExamType, setSelectedYear, isLocked, onLockedClick,
  isLoading = false, onRetryLoad,
}: BoardPapersProps) {
  const exams = commissionMap[selectedCommission] || {};
  const query = searchQuery.trim().toLowerCase();
  const accent = boardAccent(selectedCommission);
  const emblem = getCommissionEmblemSrc(selectedCommission);

  const all: Paper[] = Object.entries(exams).map(([examType, info]) => {
    const latestYear = info.years[0] ?? 0;
    return { examType, info, latestYear, locked: isLocked(info.fullName, latestYear, selectedCommission) };
  });
  const papers = all
    .filter(({ examType, info }) => !query || [examType, info.fullName, selectedCommission, ...(info.years || []).map(String)]
      .join(' ').toLowerCase().includes(query))
    .sort((a, b) => a.examType.localeCompare(b.examType, undefined, { numeric: true, sensitivity: 'base' }));
  const free = papers.filter(p => !p.locked);
  const premium = papers.filter(p => p.locked);

  const totalQuestions = all.reduce((sum, p) => sum + p.info.count, 0);
  const yearCount = new Set(all.flatMap(p => p.info.years)).size;

  const choose = (paper: Paper, year: number) => {
    setSelectedExamName(paper.info.fullName);
    setSelectedExamType(paper.examType);
    setSelectedYear(year);
  };
  const open = (paper: Paper) => (paper.locked ? onLockedClick() : openExam(paper.info.fullName, selectedCommission, paper.examType));
  const openYear = (paper: Paper, year: number) => {
    if (isLocked(paper.info.fullName, year, selectedCommission)) { onLockedClick(); return; }
    choose(paper, year);
    setView('exam-detail');
  };
  const practise = (paper: Paper) => { choose(paper, paper.latestYear); startPractice(paper.info.fullName, paper.latestYear); };
  const exam = (paper: Paper) => { choose(paper, paper.latestYear); startMockExam(paper.info.fullName, paper.latestYear); };

  const renderCard = (paper: Paper, index: number) => {
    const { examType, info, locked } = paper;
    const mix = difficultyShares(info.difficulty, info.count);
    const name = displayPaperName(info.fullName || examType);
    return (
      <article
        key={examType}
        className="pp-card ph-rise"
        style={{ '--i': Math.min(index, 8) } as CSSProperties}
        data-locked={locked || undefined}
        onClick={() => open(paper)}
      >
        <div className="pp-card-info">
        <div className="pp-card-top">
          <span className="pp-badge" aria-hidden="true">{paperBadge(examType, selectedCommission)}</span>
          <div className="pp-card-title">
            <h3>{name}</h3>
            <p>
              {info.count.toLocaleString('en-IN')} questions · {info.years.length} {info.years.length === 1 ? 'year' : 'years'}
            </p>
          </div>
          {locked
            ? <span className="pp-lock-tag"><Lock size={11} /> Premium</span>
            : <ChevronRight size={18} className="pp-card-chev" aria-hidden="true" />}
        </div>

        <div className="pp-years" onClick={event => event.stopPropagation()}>
          {info.years.slice(0, 6).map(year => (
            <button type="button" key={year} onClick={() => openYear(paper, year)} aria-label={`Open ${name} ${year}`}>
              {year}
            </button>
          ))}
          {info.years.length > 6 && <span>+{info.years.length - 6} more</span>}
        </div>

        {mix && !locked && (
          <div className="pp-mix" aria-label={`Easy ${mix.easy}%, medium ${mix.medium}%, hard ${mix.hard}%`}>
            <div className="pp-mix-bar" aria-hidden="true">
              <i data-level="easy" style={{ width: `${mix.easy}%` }} />
              <i data-level="medium" style={{ width: `${mix.medium}%` }} />
              <i data-level="hard" style={{ width: `${mix.hard}%` }} />
            </div>
            <small><b data-level="easy">Easy {mix.easy}%</b><b data-level="medium">Medium {mix.medium}%</b><b data-level="hard">Hard {mix.hard}%</b></small>
          </div>
        )}
        </div>

        <div className="pp-card-actions" onClick={event => event.stopPropagation()}>
          {locked ? (
            <button type="button" className="pp-btn pp-btn-soft-unlock" onClick={onLockedClick}>
              <Crown size={15} /> Unlock with Premium
            </button>
          ) : (
            <>
              <button type="button" className="pp-btn" onClick={() => practise(paper)}>
                <Play size={14} fill="currentColor" /> Practice
              </button>
              <button type="button" className="pp-btn pp-btn-ghost" onClick={() => exam(paper)}>
                <Timer size={15} /> Exam mode
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="pp" style={{ '--accent': accent } as CSSProperties}>
      <header className="pp-hero ph-rise">
        <button type="button" className="pp-back" onClick={() => setView('home')} aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <span className="pp-emblem" aria-hidden="true">
          {emblem ? <img src={emblem} alt="" /> : selectedCommission.slice(0, 2)}
        </span>
        <div className="pp-hero-copy">
          <small>Exam board</small>
          <h1>{selectedCommission}</h1>
          <p>{COMMISSION_FULL_NAMES[selectedCommission] || selectedCommission}</p>
        </div>
        <ul className="pp-stats" aria-label="Board summary">
          <li><b>{all.length}</b><span>papers</span></li>
          <li><b>{totalQuestions >= 1000 ? `${(totalQuestions / 1000).toFixed(1)}k` : totalQuestions}</b><span>questions</span></li>
          <li><b>{yearCount}</b><span>{yearCount === 1 ? 'year' : 'years'}</span></li>
        </ul>
      </header>

      {papers.length === 0 ? (
        isLoading ? (
          <div className="pp-grid" aria-busy="true" aria-label="Loading papers">
            {[0, 1, 2].map(i => <div key={i} className="pp-card pp-skeleton"><span /><span /><span /></div>)}
          </div>
        ) : (
          <div className="pp-empty ph-rise">
            <FileText size={26} />
            <strong>{query ? 'No matching papers' : `Could not load ${selectedCommission} papers`}</strong>
            <p>{query ? `No ${selectedCommission} paper matches “${searchQuery}”.` : 'The paper list did not arrive in time.'}</p>
            {!query && onRetryLoad && (
              <button type="button" className="pp-btn" onClick={onRetryLoad}><RefreshCw size={15} /> Try again</button>
            )}
          </div>
        )
      ) : (
        <>
          {free.length > 0 && (
            <section className="pp-section">
              <div className="pp-section-head">
                <h2>{premium.length > 0 ? 'Free to practise' : 'All papers'}</h2>
                <span>{free.length} {free.length === 1 ? 'paper' : 'papers'}</span>
              </div>
              <div className="pp-grid" data-featured={free.length === 1 || undefined}>{free.map(renderCard)}</div>
            </section>
          )}
          {premium.length > 0 && (
            <section className="pp-section">
              <div className="pp-section-head">
                <h2><Crown size={17} className="pp-crown" aria-hidden="true" /> Premium papers</h2>
                <button type="button" className="pp-link" onClick={onLockedClick}>
                  Unlock all {premium.length} <ChevronRight size={15} />
                </button>
              </div>
              <div className="pp-grid">{premium.map((paper, i) => renderCard(paper, i + free.length))}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
