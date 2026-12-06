import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, FileText, Lock, RefreshCw, Search, X } from 'lucide-react';
import { type CatalogCommissionSummary, type CatalogSummary, type CommissionMap, type Question, type View } from '../../types';
import { StableLoadingPanel } from '../../components/skeletons/StableLoadingPanel';
import { Chiluka } from '../../components/mascot/Chiluka';
import { boardAccent } from '../../components/papers/BoardPapers';
import { displayPaperName } from '../../components/papers/paperUtils';
import { subjectGroup, subjectGroupOrder } from '../../lib/utils';
import { getCommissionEmblemSrc, getCommissionMark } from '../../lib/displayMeta';
import {
  CATEGORY_MAP,
  CATEGORY_TABS,
  COMMISSION_INFO,
  getCommissionPaperCount,
  getCommissionQuestionCount,
  type BrowseCategoryTab,
} from './browseConfig';
import '../../styles/play/bank.css';

/* Question Bank in the "Play" design, shared by phone and laptop. Class prefix: qb-.
   With no paper chosen it lists the exam boards; with a paper it lists that paper's questions. */

export interface QuestionBankProps {
  examYearQs: Question[];
  filteredQs: Question[];
  totalCount: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadError: string | null;
  selectedExamName: string;
  selectedExamType: string;
  selectedYear: number;
  showPicker: boolean;
  setShowPicker: (value: boolean) => void;
  catalogSearchQuery: string;
  filterSubject: string;
  filterTopic: string;
  filterSubtopic: string;
  searchQuery: string;
  catalogSummary?: CatalogSummary | null;
  commissionMap: CommissionMap;
  examLoading: boolean;
  examIsLocked?: boolean;
  onLockedClick?: () => void;
  setSearchQuery: (v: string) => void;
  setFilterSubject: (v: string) => void;
  setFilterTopic: (v: string) => void;
  setFilterSubtopic: (v: string) => void;
  setSelectedQuestion: (q: Question | null) => void;
  loadMoreQuestions: () => void;
  setView: (v: View) => void;
  onPickCommission: (commission: string) => void;
}

const DIFF_TONE: Record<string, string> = { Easy: 'green', Medium: 'amber', Hard: 'coral' };

function BoardEmblem({ commission }: { commission: string }) {
  const src = getCommissionEmblemSrc(commission);
  const mark = getCommissionMark(commission);
  return (
    <span className="qb-emblem" aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" /> : <b data-long={mark.length > 4 || undefined}>{mark}</b>}
    </span>
  );
}

/* ── Exam board picker ──────────────────────────────────────────────── */

function BoardPicker({
  catalogSummary, commissionMap, searchQuery, onPickCommission,
}: {
  catalogSummary?: CatalogSummary | null;
  commissionMap: CommissionMap;
  searchQuery: string;
  onPickCommission: (commission: string) => void;
}) {
  const [tab, setTab] = useState<BrowseCategoryTab>('all');
  const summaries = useMemo(
    () => new Map<string, CatalogCommissionSummary>((catalogSummary?.commissions || []).map(s => [s.commission, s])),
    [catalogSummary],
  );
  const boards = useMemo(() => {
    const keys = catalogSummary?.commissions?.length
      ? catalogSummary.commissions.map(s => s.commission)
      : Object.keys(commissionMap);
    return keys
      .map((commission) => {
        const summary = summaries.get(commission);
        return {
          commission,
          info: COMMISSION_INFO[commission] || { name: commission, desc: summary?.full_name || commission, category: 'Exams' },
          questions: summary?.questions ?? getCommissionQuestionCount(commissionMap, commission),
          papers: summary?.papers ?? getCommissionPaperCount(commissionMap, commission),
          category: CATEGORY_MAP[commission] || 'other',
          fullName: summary?.full_name || '',
        };
      })
      .sort((a, b) => b.questions - a.questions);
  }, [catalogSummary, commissionMap, summaries]);

  // Only offer the categories that have at least one board.
  const tabs = CATEGORY_TABS.filter(t => t.id === 'all' || boards.some(b => b.category === t.id));
  const needle = searchQuery.trim().toLowerCase();
  const visible = boards.filter((board) => {
    if (tab !== 'all' && board.category !== tab) return false;
    if (!needle) return true;
    const exams = Object.entries(commissionMap[board.commission] || {})
      .flatMap(([type, info]) => [type, info.fullName, ...(info.years || []).map(String)]);
    return [board.commission, board.info.name, board.info.desc, board.info.category, board.fullName, ...exams]
      .join(' ').toLowerCase().includes(needle);
  });
  const totalQuestions = boards.reduce((sum, b) => sum + b.questions, 0);
  const totalPapers = boards.reduce((sum, b) => sum + b.papers, 0);

  return (
    <div className="qb">
      <header className="qb-head ph-rise">
        <div>
          <span className="qb-kicker">Papers</span>
          <h1>Choose your exam board</h1>
          <p>Every question here comes from an official previous-year paper.</p>
        </div>
        <ul className="qb-head-stats" aria-label="Catalogue">
          <li><b>{boards.length}</b><small>boards</small></li>
          <li><b>{totalPapers}</b><small>papers</small></li>
          <li><b>{totalQuestions.toLocaleString('en-IN')}</b><small>questions</small></li>
        </ul>
      </header>

      {tabs.length > 2 && (
        <div className="qb-chips ph-rise" style={{ '--i': 1 } as CSSProperties} role="tablist" aria-label="Exam type">
          {tabs.map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="qb-chip" data-on={tab === t.id || undefined} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="qb-empty ph-rise">
          <Chiluka mood="think" size={84} />
          <h2>{needle ? 'No board matches that search' : 'Nothing here yet'}</h2>
          <p>{needle ? `Nothing matches “${searchQuery}”. Try a board name like APPSC or a year like 2023.` : 'Papers for this kind of exam are on the way.'}</p>
          {tab !== 'all' && <button type="button" className="qb-btn qb-btn-ghost" onClick={() => setTab('all')}>Show all boards</button>}
        </div>
      ) : (
        <div className="qb-boards">
          {visible.map((board, i) => (
            <button
              key={board.commission}
              type="button"
              className="qb-board ph-rise"
              style={{ '--i': i + 2, '--accent': boardAccent(board.commission) } as CSSProperties}
              onClick={() => onPickCommission(board.commission)}
            >
              <span className="qb-board-top">
                <BoardEmblem commission={board.commission} />
                <span className="qb-board-name">
                  <small>{board.info.category}</small>
                  <b>{board.info.name}</b>
                  <em>{board.info.desc}</em>
                </span>
              </span>
              <span className="qb-board-stats">
                <span><FileText size={15} /> {board.papers} {board.papers === 1 ? 'paper' : 'papers'}</span>
                <span><BookOpen size={15} /> {board.questions.toLocaleString('en-IN')} questions</span>
              </span>
              <span className="qb-board-cta">Open papers <ArrowRight size={16} /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Questions in one paper ─────────────────────────────────────────── */

function PaperHeader({ title, year, sub, onBack, onChange }: { title: string; year: number; sub: string; onBack: () => void; onChange?: () => void }) {
  return (
    <header className="qb-paper ph-rise">
      <button type="button" className="qb-back" onClick={onBack} aria-label="Back to exam"><ArrowLeft size={19} /></button>
      <div className="qb-paper-copy">
        <span className="qb-kicker">Question bank · {year}</span>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {onChange && <button type="button" className="qb-btn qb-btn-ghost qb-change" onClick={onChange}>Change paper <ChevronRight size={16} /></button>}
    </header>
  );
}

function QuestionList(props: QuestionBankProps) {
  const {
    examYearQs, filteredQs, totalCount, hasMore, loadingMore, loadError,
    selectedExamName, selectedExamType, selectedYear,
    filterSubject, filterTopic, filterSubtopic, searchQuery,
    setSearchQuery, setFilterSubject, setFilterTopic, setFilterSubtopic,
    setSelectedQuestion, loadMoreQuestions, setView, setShowPicker,
  } = props;
  const subjects = useMemo(() => {
    const counts = new Map<string, number>();
    examYearQs.forEach(q => { const g = subjectGroup(q.subject); counts.set(g, (counts.get(g) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => subjectGroupOrder(a[0]) - subjectGroupOrder(b[0]));
  }, [examYearQs]);
  const title = displayPaperName(selectedExamName || selectedExamType);
  const shown = filteredQs.length;
  const clearFilters = () => { setFilterSubject('All'); setFilterTopic('All'); setFilterSubtopic('All'); setSearchQuery(''); };
  const pickSubject = (subject: string) => { setFilterSubject(subject); setFilterTopic('All'); setFilterSubtopic('All'); };

  return (
    <div className="qb">
      <PaperHeader
        title={title}
        year={selectedYear}
        sub={`${examYearQs.length} of ${totalCount} questions loaded. Tap a question to see the answer and explanation.`}
        onBack={() => setView('exam-detail')}
        onChange={() => setShowPicker(true)}
      />

      <div className="qb-tools ph-rise" style={{ '--i': 1 } as CSSProperties}>
        <label className="qb-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" placeholder="Search questions or topics" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} aria-label="Search questions" />
          {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search"><X size={15} /></button>}
        </label>
        {subjects.length > 1 && (
          <div className="qb-chips qb-chips-scroll" aria-label="Subjects">
            <button type="button" className="qb-chip" data-on={filterSubject === 'All' || undefined} onClick={() => pickSubject('All')}>
              All <i>{examYearQs.length}</i>
            </button>
            {subjects.map(([subject, count]) => (
              <button key={subject} type="button" className="qb-chip" data-on={filterSubject === subject || undefined} onClick={() => pickSubject(subject)}>
                {subject} <i>{count}</i>
              </button>
            ))}
          </div>
        )}
        {(filterTopic !== 'All' || filterSubtopic !== 'All') && (
          <div className="qb-active">
            <span>Showing</span>
            {filterTopic !== 'All' && (
              <button type="button" className="qb-pill" onClick={() => { setFilterTopic('All'); setFilterSubtopic('All'); }}>
                {filterTopic} <X size={13} />
              </button>
            )}
            {filterSubtopic !== 'All' && (
              <button type="button" className="qb-pill" data-tone="violet" onClick={() => setFilterSubtopic('All')}>
                {filterSubtopic} <X size={13} />
              </button>
            )}
            <button type="button" className="qb-text-btn" onClick={clearFilters}>Clear all</button>
          </div>
        )}
      </div>

      {shown === 0 ? (
        <div className="qb-empty ph-rise">
          <Chiluka mood="think" size={84} />
          <h2>No questions match</h2>
          <p>Try another word, or clear the filters to see every loaded question.</p>
          <button type="button" className="qb-btn qb-btn-ghost" onClick={clearFilters}>Clear filters</button>
        </div>
      ) : (
        <ol className="qb-list">
          {filteredQs.map((q, index) => (
            <li key={`${q.id || 'q'}-${q.question_number ?? index}-${index}`} className="qb-q ph-rise" style={{ '--i': Math.min(index, 8) + 2 } as CSSProperties}>
              <button type="button" onClick={() => setSelectedQuestion(q)}>
                <span className="qb-q-no">Q{q.question_number ?? index + 1}</span>
                <span className="qb-q-body">
                  <span className="qb-q-tags">
                    {q.subject && <span className="qb-tag" data-tone="teal">{q.subject}</span>}
                    {q.difficulty && <span className="qb-tag" data-tone={DIFF_TONE[q.difficulty] || 'line'}>{q.difficulty}</span>}
                    {q.subtopic && <span className="qb-tag" data-tone="line">{q.subtopic}</span>}
                  </span>
                  {q.passage && <span className="qb-q-passage"><b>Passage</b> {q.passage}</span>}
                  <span className="qb-q-text">{q.question}</span>
                  {q.topic && <span className="qb-q-topic">{q.topic}</span>}
                </span>
                <ChevronRight size={18} className="qb-q-chev" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      )}

      {loadingMore && (
        <div className="qb-status" aria-live="polite">
          <span className="app-loader-mark app-loader-mark-sm" aria-hidden="true"><span /></span>
          Loading the next questions
        </div>
      )}
      {loadError && (
        <div className="qb-status qb-status-warn" role="alert">
          <span>Could not load more questions.</span>
          <button type="button" className="qb-btn qb-btn-ghost qb-btn-sm" onClick={loadMoreQuestions}><RefreshCw size={14} /> Try again</button>
        </div>
      )}
      {hasMore && !loadingMore && !loadError && (
        <div className="qb-more">
          <button type="button" className="qb-btn qb-btn-ghost" onClick={loadMoreQuestions}>Load 20 more questions</button>
        </div>
      )}
    </div>
  );
}

/* ── Entry ──────────────────────────────────────────────────────────── */

export function QuestionBank(props: QuestionBankProps) {
  const {
    examYearQs, examLoading, selectedYear, showPicker, examIsLocked, onLockedClick,
    selectedExamName, selectedExamType, catalogSummary, commissionMap, catalogSearchQuery, onPickCommission, setView,
  } = props;

  if (examLoading && examYearQs.length === 0 && selectedYear && !showPicker) {
    return (
      <div className="qb">
        <StableLoadingPanel title="Loading questions" subtitle="Fetching the first questions of this paper." rows={5} minHeight={360} />
      </div>
    );
  }

  if (!selectedYear || showPicker) {
    return (
      <BoardPicker
        catalogSummary={catalogSummary}
        commissionMap={commissionMap}
        searchQuery={catalogSearchQuery}
        onPickCommission={onPickCommission}
      />
    );
  }

  if (examIsLocked) {
    return (
      <div className="qb">
        <PaperHeader
          title={displayPaperName(selectedExamName || selectedExamType)}
          year={selectedYear}
          sub="This paper is part of Premium."
          onBack={() => setView('exam-detail')}
        />
        <div className="qb-locked ph-rise" style={{ '--i': 1 } as CSSProperties}>
          <span className="qb-locked-badge"><Lock size={20} /></span>
          <Chiluka mood="wave" size={92} />
          <h2>Unlock every question in this paper</h2>
          <p>Premium opens every paper on ParikshaGPT, with explanations and a review of every attempt you make.</p>
          <div className="qb-locked-actions">
            <button type="button" className="qb-btn" onClick={onLockedClick}>See Premium plans</button>
            <button type="button" className="qb-btn qb-btn-ghost" onClick={() => setView('exam-detail')}>Back to exam</button>
          </div>
        </div>
      </div>
    );
  }

  return <QuestionList {...props} />;
}
