import { useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft, BookOpen, Calendar, ChevronDown, ChevronRight, Clock, Crown, History, Lock, Play, RefreshCw, Search, Timer, X,
} from 'lucide-react';
import { COLORS } from '../../lib/examUtils';
import { getCommissionEmblemSrc } from '../../lib/displayMeta';
import { type CommissionMap, type ExamPaperManifest, type ExamSession, type View, type WeightageItem } from '../../types';
import {
  getAvailablePapers, getAvailableYears, getExamInfo, getPaperDisplayLabel, getSelectedPaperLabel,
} from '../../views/exam-detail/examDetailUtils';
import { boardAccent } from './BoardPapers';
import { displayPaperName, durationLabel } from './paperUtils';
import { attemptSeconds, useExamAttempts } from './useExamAttempts';
import './papers.css';

/* One exam paper: pick the year (and shift), then Practice or Exam mode.
   Below: the subjects it covers and the student's past Exam-mode attempts.
   Used on phone and laptop. */

const SECONDS_PER_QUESTION = 72; // same exam timer rule as before

import { ExamMockCard } from '../testSeries/TestSeriesPromo';
import { openTestPage, seriesForExam } from '../../lib/testSeries';

export interface PaperPageProps {
  selectedCommission: string;
  selectedExamType: string;
  selectedExamName: string;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  commissionMap: CommissionMap;
  examPaperManifest: ExamPaperManifest | null;
  examPaperLoading: boolean;
  selectedPaperId: string | null;
  selectedShiftLabel: string | null;
  setSelectedPaperId: (value: string | null) => void;
  setSelectedShiftLabel: (value: string | null) => void;
  weightage: WeightageItem[];
  examQuestionCount: number;
  examLoading: boolean;
  subjectBreakdownLoading: boolean;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startMockExam: (examName: string, year: number) => void;
  browseWithFilters: (subject?: string, topic?: string, subtopic?: string) => void;
  setView: (view: View) => void;
  isLocked: (examName: string, year: number, commission?: string) => boolean;
  onLockedClick: () => void;
  setExamSession: (session: ExamSession | null) => void;
  setExamTimer: (seconds: number) => void;
}

function formatWhen(iso?: string) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTaken(seconds: number | null) {
  if (seconds === null) return '';
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return `${seconds}s`;
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function PaperPage(props: PaperPageProps) {
  const mockSeries = seriesForExam(props.selectedExamName);
  const {
    selectedCommission, selectedExamType, selectedExamName, selectedYear, setSelectedYear, commissionMap,
    examPaperManifest, examPaperLoading, selectedPaperId, selectedShiftLabel, setSelectedPaperId, setSelectedShiftLabel,
    weightage, examQuestionCount, examLoading, subjectBreakdownLoading, startPractice, startMockExam,
    browseWithFilters, setView, isLocked, onLockedClick, setExamSession, setExamTimer,
  } = props;

  const [openSubject, setOpenSubject] = useState<string | null>(null);
  // keep the last real count so the header never flashes "0 questions" while switching years
  const stableCount = useRef(examQuestionCount);
  if (examQuestionCount > 0) stableCount.current = examQuestionCount;
  const count = stableCount.current || examQuestionCount;

  const examInfo = getExamInfo(commissionMap, selectedCommission, selectedExamType);
  const years = getAvailableYears(selectedYear, examInfo?.years);
  const papers = getAvailablePapers(examPaperManifest);
  const paperLabel = getSelectedPaperLabel(papers, selectedShiftLabel, selectedPaperId);
  const locked = isLocked(selectedExamName, selectedYear, selectedCommission);
  const examTime = durationLabel(count * SECONDS_PER_QUESTION);
  const accent = boardAccent(selectedCommission);
  const emblem = getCommissionEmblemSrc(selectedCommission);
  const name = displayPaperName(selectedExamName || selectedExamType);

  const history = useExamAttempts({
    examName: selectedExamName, year: selectedYear, paperId: selectedPaperId, shiftLabel: selectedShiftLabel,
    setExamSession, setExamTimer, setView,
  });

  const practise = (subject?: string, topic?: string) => (locked ? onLockedClick() : startPractice(selectedExamName, selectedYear, subject, topic));
  const exam = () => (locked ? onLockedClick() : startMockExam(selectedExamName, selectedYear));

  return (
    <div className="pp pp-paper" style={{ '--accent': accent } as CSSProperties}>
      {/* ── Header ── */}
      <header className="pp-hero pp-hero-paper ph-rise">
        <button type="button" className="pp-back" onClick={() => setView('commission')} aria-label={`Back to ${selectedCommission} papers`}>
          <ArrowLeft size={18} />
        </button>
        <span className="pp-emblem" aria-hidden="true">
          {emblem ? <img src={emblem} alt="" /> : selectedCommission.slice(0, 2)}
        </span>
        <div className="pp-hero-copy">
          <small>{selectedCommission} · {selectedYear}</small>
          <h1>{name}</h1>
          <div className="pp-hero-chips">
            <span>{examLoading && !count ? 'Loading…' : `${count.toLocaleString('en-IN')} questions`}</span>
            {papers.length > 0 && <span>{paperLabel}</span>}
            {examTime && <span><Clock size={12} /> {examTime} exam</span>}
          </div>
        </div>
      </header>

      {mockSeries && (
        <ExamMockCard series={mockSeries} signedIn onOpen={(slug) => openTestPage(slug, props.setView)} />
      )}

      {/* ── Year and paper ── */}
      <section className="pp-card pp-pick ph-rise" style={{ '--i': 1 } as CSSProperties} aria-label="Choose the year">
        <div className="pp-pick-row">
          <h2><Calendar size={16} aria-hidden="true" /> Year</h2>
          <div className="pp-chips" role="radiogroup" aria-label="Year">
            {years.map(year => {
              const yearLocked = isLocked(selectedExamName, year, selectedCommission);
              const active = year === selectedYear;
              const yearCount = active ? count : examInfo?.yearCounts?.[String(year)];
              return (
                <button
                  type="button"
                  key={year}
                  role="radio"
                  aria-checked={active}
                  data-active={active || undefined}
                  data-locked={yearLocked || undefined}
                  onClick={() => (yearLocked ? onLockedClick() : setSelectedYear(year))}
                >
                  {yearLocked && <Lock size={12} />}
                  <b>{year}</b>
                  {!yearLocked && yearCount ? <small>{yearCount} Qs</small> : null}
                </button>
              );
            })}
          </div>
        </div>
        {papers.length > 1 && (
          <div className="pp-pick-row">
            <h2><BookOpen size={16} aria-hidden="true" /> Paper</h2>
            <div className="pp-chips" role="radiogroup" aria-label="Paper">
              {papers.map((paper, index) => {
                const active = (paper.paper_id || null) === selectedPaperId && (paper.shift_label || null) === selectedShiftLabel;
                return (
                  <button
                    type="button"
                    key={`${paper.paper_id || 'paper'}::${paper.shift_label || index}`}
                    role="radio"
                    aria-checked={active}
                    data-active={active || undefined}
                    disabled={examPaperLoading}
                    onClick={() => { setSelectedPaperId(paper.paper_id || null); setSelectedShiftLabel(paper.shift_label || null); }}
                  >
                    <b>{getPaperDisplayLabel(paper, index)}</b>
                    <small>{paper.question_count} Qs</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ── Modes ── */}
      {locked && (
        <div className="pp-locked-note ph-rise" style={{ '--i': 2 } as CSSProperties}>
          <Crown size={18} aria-hidden="true" />
          <p><b>{selectedYear} is a Premium paper.</b> Unlock Premium to practise it, or pick a free year above.</p>
          <button type="button" className="pp-btn pp-btn-unlock" onClick={onLockedClick}>Unlock</button>
        </div>
      )}
      <div className="pp-modes">
        <button type="button" className="pp-mode ph-rise" data-mode="practice" style={{ '--i': 2 } as CSSProperties} onClick={() => practise()}>
          <span className="pp-mode-icon" aria-hidden="true"><BookOpen size={22} /></span>
          <span className="pp-mode-copy">
            <strong>Practice</strong>
            <span>See the right answer and the explanation after every question. No timer.</span>
          </span>
          <span className="pp-mode-meta">{count ? `${count} questions` : '—'} · at your pace</span>
          <span className="pp-btn pp-mode-go">
            {locked ? <Lock size={15} /> : <Play size={15} fill="currentColor" />} {locked ? 'Unlock' : 'Start practice'}
          </span>
        </button>
        <button type="button" className="pp-mode ph-rise" data-mode="exam" style={{ '--i': 3 } as CSSProperties} onClick={exam}>
          <span className="pp-mode-icon" aria-hidden="true"><Timer size={22} /></span>
          <span className="pp-mode-copy">
            <strong>Exam mode</strong>
            <span>Timed like the real exam. Your score and the explanations come after you submit.</span>
          </span>
          <span className="pp-mode-meta">{count ? `${count} questions` : '—'}{examTime ? ` · ${examTime}` : ''}</span>
          <span className="pp-btn pp-mode-go">
            {locked ? <Lock size={15} /> : <Play size={15} fill="currentColor" />} {locked ? 'Unlock' : 'Start exam'}
          </span>
        </button>
      </div>

      <div className="pp-lower">
        {/* ── Subjects ── */}
        <section className="pp-card pp-subjects ph-rise" style={{ '--i': 4 } as CSSProperties} aria-labelledby="pp-subjects-title">
          <div className="pp-card-head">
            <div>
              <h2 id="pp-subjects-title">What this paper covers</h2>
              <p>{weightage.length ? `${weightage.length} subjects · tap one to see its topics` : `${selectedYear} paper`}</p>
            </div>
            <button type="button" className="pp-link" onClick={() => browseWithFilters()}>
              <Search size={14} /> All questions
            </button>
          </div>

          {weightage.length === 0 ? (
            subjectBreakdownLoading ? (
              <div className="pp-rows-loading" aria-busy="true" aria-label="Loading subjects">
                {[0, 1, 2, 3, 4].map(i => <span key={i} />)}
              </div>
            ) : (
              <p className="pp-muted">No subject details for this paper yet.</p>
            )
          ) : (
            <ul className="pp-subject-list">
              {weightage.map((subject, index) => {
                const color = COLORS[index % COLORS.length];
                const open = openSubject === subject.subject;
                return (
                  <li key={subject.subject} data-open={open || undefined} style={{ '--tone': color } as CSSProperties}>
                    <div className="pp-subject-row">
                      <button
                        type="button"
                        className="pp-subject-toggle"
                        aria-expanded={open}
                        onClick={() => setOpenSubject(open ? null : subject.subject)}
                      >
                        <span className="pp-subject-name">
                          <i aria-hidden="true" />
                          <b>{subject.subject}</b>
                          <small>{subject.count} Qs · {subject.pct}%</small>
                        </span>
                        <span className="pp-subject-bar" aria-hidden="true"><i style={{ width: `${Math.max(subject.pct, 2)}%` }} /></span>
                        <ChevronDown size={16} className="pp-chev" aria-hidden="true" />
                      </button>
                      <button type="button" className="pp-mini" onClick={() => practise(subject.subject)} aria-label={`Practise ${subject.subject}`}>
                        {locked ? <Lock size={12} /> : <Play size={12} fill="currentColor" />} <span>Practice</span>
                      </button>
                    </div>
                    {open && (
                      <ul className="pp-topics">
                        {subject.topics.map(topic => (
                          <li key={topic.topic}>
                            <span className="pp-topic-name">{topic.topic}</span>
                            <small>{topic.count} Qs</small>
                            <button type="button" className="pp-mini pp-mini-ghost" onClick={() => practise(subject.subject, topic.topic)} aria-label={`Practise ${topic.topic}`}>
                              Practice
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Past attempts ── */}
        <section className="pp-card pp-attempts ph-rise" style={{ '--i': 5 } as CSSProperties} aria-labelledby="pp-attempts-title">
          <div className="pp-card-head">
            <div>
              <h2 id="pp-attempts-title">Your exam attempts</h2>
              <p>Exam mode results for {selectedYear}</p>
            </div>
            <button type="button" className="pp-icon-btn" onClick={() => { void history.reload(); }} disabled={history.loading} aria-label="Refresh attempts">
              <RefreshCw size={15} className={history.loading ? 'pp-spin' : undefined} />
            </button>
          </div>

          {history.openError && (
            <div className="pp-error" role="alert">
              <span>{history.openError}</span>
              <button type="button" onClick={history.clearOpenError} aria-label="Dismiss"><X size={14} /></button>
            </div>
          )}

          {history.loading && history.attempts.length === 0 ? (
            <div className="pp-rows-loading" aria-busy="true" aria-label="Loading attempts">
              {[0, 1].map(i => <span key={i} />)}
            </div>
          ) : history.error ? (
            <div className="pp-error" role="alert"><span>{history.error}</span></div>
          ) : history.attempts.length === 0 ? (
            <div className="pp-attempts-empty">
              <span aria-hidden="true"><History size={20} /></span>
              <b>No exam attempts yet</b>
              <p>Finish this paper in Exam mode and your score will show here.</p>
            </div>
          ) : (
            <ul className="pp-attempt-list">
              {history.attempts.map(attempt => {
                const total = attempt.totalCount || 0;
                const score = attempt.score || 0;
                const accuracy = total > 0 ? Math.round((score / total) * 100) : 0;
                const tone = accuracy >= 75 ? 'good' : accuracy >= 50 ? 'ok' : 'low';
                const taken = formatTaken(attemptSeconds(attempt.startTime, attempt.submittedAt));
                const opening = history.openingId === attempt.id;
                return (
                  <li key={attempt.id}>
                    <span className="pp-score" data-tone={tone} style={{ '--pct': accuracy } as CSSProperties}>
                      <b>{accuracy}%</b>
                    </span>
                    <span className="pp-attempt-copy">
                      <b>{score} of {total} right</b>
                      <small>{formatWhen(attempt.submittedAt)}{taken ? ` · ${taken}` : ''}</small>
                    </span>
                    <button
                      type="button"
                      className="pp-mini pp-mini-ghost"
                      onClick={() => { void history.openAttempt(attempt.id); }}
                      disabled={Boolean(history.openingId)}
                    >
                      {opening ? 'Opening…' : <>Review <ChevronRight size={14} /></>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
