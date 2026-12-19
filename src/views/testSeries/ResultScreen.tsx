import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, Check, Clock3, FileDown, MapPin, Minus, Share2, Target, Trophy, X } from 'lucide-react';
import {
  formatMarks, formatTaken, seriesLabel, testSeriesApi,
  type BoardResponse, type ResultResponse, type ReviewQuestion,
} from '../../lib/testSeries';
import { phCapture } from '../../lib/posthog';
import { shareRankCard } from './rankCard';

type Tab = 'summary' | 'review' | 'board';
type Filter = 'all' | 'wrong' | 'unattempted' | 'marked' | 'correct';

interface Props {
  slug: string;
  onBack: () => void;
}

export function ResultScreen({ slug, onBack }: Props) {
  const [data, setData] = useState<ResultResponse | null>(null);
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [boardError, setBoardError] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('summary');
  const [reload, setReload] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [reviewSubject, setReviewSubject] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    testSeriesApi.result(slug)
      .then(res => {
        if (cancelled) return;
        setData(res);
        phCapture('test_series_result_viewed', { slug, ranked: res.ranked, rank: res.result?.rank ?? null });
      })
      .catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [slug, reload]);

  useEffect(() => {
    if (tab !== 'board' || board) return;
    let cancelled = false;
    setBoardError('');
    testSeriesApi.leaderboard(slug)
      .then(res => { if (!cancelled) setBoard(res); })
      .catch(err => { if (!cancelled) setBoardError(err.message); });
    return () => { cancelled = true; };
  }, [tab, board, slug]);

  if (error) {
    return (
      <div className="ts">
        <Top onBack={onBack} />
        <div className="ts-card ts-error" role="alert">
          <p>{error}</p>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setReload(n => n + 1)}>Try again</button>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="ts">
        <Top onBack={onBack} />
        <div className="ts-card ts-skeleton ts-skeleton-tall" aria-busy="true" />
      </div>
    );
  }

  const { test, result, stats, ranked } = data;
  const maxMarks = test.question_count * test.marking.correct;

  const share = async () => {
    if (!result || result.rank == null) return;
    setSharing(true);
    phCapture('test_series_rank_shared', { slug });
    try {
      await shareRankCard({
        title: test.title,
        series: seriesLabel(test.series),
        rank: result.rank,
        students: stats.students,
        score: result.score,
        maxMarks,
        percentile: result.percentile ?? 0,
        url: `https://parikshagpt.in/test-series/${test.slug}`,
      });
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="ts">
      <Top onBack={onBack} onShare={ranked && result?.rank != null ? share : undefined} sharing={sharing} />

      <section className="ts-card ts-score ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <div className="ts-test-head">
          {test.series && <span className="ts-series-tag">{seriesLabel(test.series)}</span>}
          {!ranked && <span className="ts-chip" data-tone="wait">Practice · not ranked</span>}
        </div>
        <h1 className="ts-detail-title">{test.title}</h1>
        {result ? (
          <>
            <div className="ts-score-main">
              {ranked && result.rank != null ? (
                <div className="ts-rank">
                  <span>Your rank</span>
                  <strong>#{result.rank}</strong>
                  <small>of {stats.students.toLocaleString('en-IN')}</small>
                </div>
              ) : null}
              <div className="ts-marks">
                <span>Marks</span>
                <strong>{formatMarks(result.score)}</strong>
                <small>out of {formatMarks(maxMarks)}</small>
              </div>
              {ranked && result.percentile != null && (
                <div className="ts-marks">
                  <span>Percentile</span>
                  <strong>{Math.round(result.percentile)}</strong>
                  <small>scored more than {Math.round(result.percentile)}%</small>
                </div>
              )}
            </div>
            {ranked && result.district && (
              <p className="ts-district">
                <MapPin size={16} aria-hidden="true" />
                Rank #{result.district.rank} of {result.district.students.toLocaleString('en-IN')} in {result.district.name}
              </p>
            )}
            <div className="ts-counts">
              <span data-k="correct"><Check size={14} aria-hidden="true" />{result.correct} right</span>
              <span data-k="wrong"><X size={14} aria-hidden="true" />{result.wrong} wrong</span>
              <span data-k="skip"><Minus size={14} aria-hidden="true" />{result.unattempted} left</span>
              <span data-k="time"><Clock3 size={14} aria-hidden="true" />{formatTaken(result.time_taken_s)}</span>
            </div>
          </>
        ) : (
          <p className="ts-note">Your attempt had no answers, so there is no score. The full review is below.</p>
        )}
      </section>

      <div className="ts-tabs" role="tablist" aria-label="Result">
        {([['summary', 'Summary'], ['review', 'Review'], ['board', 'Rank list']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} data-active={tab === key || undefined} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'summary' && (
        <Summary
          data={data}
          onReview={(subject = '') => { setReviewSubject(subject); setTab('review'); }}
        />
      )}
      {tab === 'review' && <Review review={data.review} subject={reviewSubject} onClearSubject={() => setReviewSubject('')} />}
      {tab === 'board' && (
        <Board board={board} error={boardError} onRetry={() => { setBoard(null); setBoardError(''); }} />
      )}
    </div>
  );
}

function Top({ onBack, onShare, sharing }: { onBack: () => void; onShare?: () => void; sharing?: boolean }) {
  return (
    <div className="ts-top">
      <button type="button" className="ts-back" onClick={onBack} aria-label="Back to the test"><ArrowLeft size={18} /></button>
      <h1>Result</h1>
      {onShare && (
        <button type="button" className="ts-btn ts-btn-small" onClick={onShare} disabled={sharing}>
          <Share2 size={15} /> {sharing ? 'Making…' : 'Share rank'}
        </button>
      )}
    </div>
  );
}

function Summary({ data, onReview }: { data: ResultResponse; onReview: (subject?: string) => void }) {
  const { result, stats, test } = data;
  const subjects = useMemo(() => {
    const rows = Object.entries(result?.subject_scores ?? {}).map(([name, s]) => ({
      name, ...s, accuracy: s.correct + s.wrong ? s.correct / (s.correct + s.wrong) : 0,
      share: s.total ? s.correct / s.total : 0,
    }));
    return rows.sort((a, b) => b.total - a.total);
  }, [result]);
  const weakest = useMemo(() => {
    const eligible = subjects.filter(s => s.total >= 3);
    return eligible.length > 1 ? [...eligible].sort((a, b) => a.share - b.share)[0] : null;
  }, [subjects]);

  return (
    <div className="ts-list">
      {result && stats.students > 0 && (
        <section className="ts-card ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="ts-compare">
          <h2 id="ts-compare" className="ts-h2">How you compare</h2>
          <div className="ts-compare">
            <CompareBar label="You" value={result.score} max={Math.max(stats.topper_score ?? 0, result.score, 1)} tone="me" />
            {stats.topper_score != null && <CompareBar label="Topper" value={stats.topper_score} max={Math.max(stats.topper_score, result.score, 1)} tone="top" />}
            {stats.average_score != null && <CompareBar label="Average" value={stats.average_score} max={Math.max(stats.topper_score ?? 0, result.score, 1)} tone="avg" />}
          </div>
          <p className="ts-note">{stats.students.toLocaleString('en-IN')} students wrote this test.</p>
        </section>
      )}

      {subjects.length > 0 && (
        <section className="ts-card ph-rise" style={{ '--i': 2 } as CSSProperties} aria-labelledby="ts-subjects">
          <h2 id="ts-subjects" className="ts-h2">Subject-wise</h2>
          <div className="ts-subjects">
            {subjects.map(s => (
              <div key={s.name} className="ts-subject" data-weak={weakest?.name === s.name || undefined}>
                <div className="ts-subject-row">
                  <strong>{s.name}</strong>
                  <span>{s.correct}/{s.total} right · {formatMarks(s.score)} marks</span>
                </div>
                <div className="ts-subject-bar" aria-hidden="true">
                  <span data-k="correct" style={{ width: `${(s.correct / s.total) * 100}%` }} />
                  <span data-k="wrong" style={{ width: `${(s.wrong / s.total) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          {weakest && (
            <div className="ts-weak">
              <Target size={18} aria-hidden="true" />
              <div>
                <strong>Work on {weakest.name}</strong>
                <p>You got {weakest.correct} of {weakest.total} right here, your lowest share.</p>
              </div>
              <button
                type="button"
                className="ts-btn ts-btn-small"
                onClick={() => { phCapture('test_series_weak_review', { slug: test.slug, subject: weakest.name }); onReview(weakest.name); }}
              >
                Review
              </button>
            </div>
          )}
        </section>
      )}

      <section className="ts-card ph-rise" style={{ '--i': 3 } as CSSProperties}>
        <h2 className="ts-h2">Next steps</h2>
        <div className="ts-next">
          <button type="button" className="ts-btn ts-btn-ghost" onClick={() => onReview()}>Review every question</button>
          {test.pdf_url && <a className="ts-btn ts-btn-ghost" href={test.pdf_url} target="_blank" rel="noreferrer"><FileDown size={16} /> Solutions PDF</a>}
          {test.pdf_url_te && <a className="ts-btn ts-btn-ghost" href={test.pdf_url_te} target="_blank" rel="noreferrer"><FileDown size={16} /> తెలుగు PDF</a>}
        </div>
      </section>
    </div>
  );
}

function CompareBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  const pct = Math.max(0, Math.min(100, (Math.max(0, value) / max) * 100));
  return (
    <div className="ts-cmp" data-tone={tone}>
      <span>{label}</span>
      <div className="ts-cmp-track"><i style={{ width: `${pct}%` }} /></div>
      <b>{formatMarks(value)}</b>
    </div>
  );
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'wrong', label: 'Wrong' },
  { key: 'unattempted', label: 'Left' },
  { key: 'marked', label: 'Marked' },
  { key: 'correct', label: 'Right' },
];

function Review({ review: allQuestions, subject, onClearSubject }: {
  review: ReviewQuestion[]; subject: string; onClearSubject: () => void;
}) {
  const review = useMemo(
    () => (subject ? allQuestions.filter(q => q.subject === subject) : allQuestions),
    [allQuestions, subject],
  );
  const [filter, setFilter] = useState<Filter>(() => (subject ? 'wrong' : 'all'));
  const [telugu, setTelugu] = useState(false);
  const [limit, setLimit] = useState(20);
  const hasTelugu = review.some(q => q.explanation_te);
  const counts = useMemo(() => ({
    all: review.length,
    wrong: review.filter(q => q.status === 'wrong').length,
    unattempted: review.filter(q => q.status === 'unattempted').length,
    marked: review.filter(q => q.marked).length,
    correct: review.filter(q => q.status === 'correct').length,
  }), [review]);
  const shown = useMemo(
    () => review.filter(q => filter === 'all' || (filter === 'marked' ? q.marked : q.status === filter)),
    [review, filter],
  );

  return (
    <div className="ts-list">
      {subject && (
        <div className="ts-subject-filter">
          <span>Only <b>{subject}</b></span>
          <button type="button" className="ts-btn ts-btn-ghost ts-btn-small" onClick={() => { onClearSubject(); setFilter('all'); }}>Show all subjects</button>
        </div>
      )}
      <div className="ts-filters" role="tablist" aria-label="Show questions">
        {FILTERS.map(f => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} data-active={filter === f.key || undefined}
            onClick={() => { setFilter(f.key); setLimit(20); }}>
            {f.label} <small>{counts[f.key]}</small>
          </button>
        ))}
        {hasTelugu && (
          <button type="button" className="ts-lang" aria-pressed={telugu} onClick={() => setTelugu(v => !v)}>
            {telugu ? 'English' : 'తెలుగు'}
          </button>
        )}
      </div>

      {shown.slice(0, limit).map(q => (
        <article key={q.id} className="ts-card ts-rq" data-status={q.status}>
          <div className="ts-qhead">
            <span className="ts-qnum">Q{q.number}</span>
            <span className="ts-qsubject">{q.subject}{q.topic ? ` · ${q.topic}` : ''}</span>
            <span className="ts-rq-status" data-status={q.status}>
              {q.status === 'correct' ? 'Right' : q.status === 'wrong' ? 'Wrong' : 'Not answered'}
            </span>
          </div>
          {q.passage && <div className="ts-passage">{q.passage}</div>}
          {q.image_url && <img className="ts-qimg" src={q.image_url} alt="Figure for this question" loading="lazy" />}
          <p className="ts-qtext">{q.question}</p>
          <div className="ts-options">
            {Object.entries(q.options).map(([letter, text]) => {
              const isKey = letter === q.correct_answer;
              const isMine = letter === q.your_answer;
              return (
                <div key={letter} className="ts-option ts-option-static" data-key={isKey || undefined} data-wrong={(isMine && !isKey) || undefined}>
                  <span className="ts-option-letter">{letter}</span>
                  <span className="ts-option-text">{text}</span>
                  {isKey && <span className="ts-option-tag">Answer</span>}
                  {isMine && !isKey && <span className="ts-option-tag">Yours</span>}
                </div>
              );
            })}
          </div>
          {(telugu ? q.explanation_te || q.explanation : q.explanation) && (
            <div className="ts-expl">
              <strong>Explanation</strong>
              <p>{telugu ? q.explanation_te || q.explanation : q.explanation}</p>
            </div>
          )}
        </article>
      ))}
      {shown.length > limit && (
        <button type="button" className="ts-btn ts-btn-ghost ts-more" onClick={() => setLimit(n => n + 20)}>
          Show more ({shown.length - limit} left)
        </button>
      )}
      {!shown.length && <div className="ts-card ts-empty"><p>No questions here.</p></div>}
    </div>
  );
}

function Board({ board, error, onRetry }: { board: BoardResponse | null; error: string; onRetry: () => void }) {
  if (error) {
    return (
      <div className="ts-card ts-error" role="alert">
        <p>{error}</p>
        <button type="button" className="ts-btn ts-btn-ghost" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  if (!board) return <div className="ts-card ts-skeleton ts-skeleton-tall" aria-busy="true" />;
  const meInTop = board.top.some(r => r.is_me);
  return (
    <section className="ts-card ts-board" aria-label="Rank list">
      {board.me && !meInTop && (
        <div className="ts-board-row" data-me>
          <span className="ts-board-rank">#{board.me.rank}</span>
          <span className="ts-board-name">You</span>
          <span className="ts-board-score">{formatMarks(board.me.score)}</span>
        </div>
      )}
      <div className="ts-board-head">
        <span>Rank</span><span>Name</span><span>Marks</span>
      </div>
      {board.top.map(r => (
        <div key={`${r.rank}-${r.name}`} className="ts-board-row" data-me={r.is_me || undefined} data-podium={r.rank <= 3 ? r.rank : undefined}>
          <span className="ts-board-rank">{r.rank <= 3 ? <Trophy size={15} aria-hidden="true" /> : null}#{r.rank}</span>
          <span className="ts-board-name">{r.is_me ? `${r.name} (you)` : r.name}</span>
          <span className="ts-board-score">{formatMarks(r.score)}</span>
        </div>
      ))}
      {!board.top.length && <p className="ts-note">No ranked attempts in this test.</p>}
      {board.top.length >= 100 && <p className="ts-note">Top 100 shown.</p>}
    </section>
  );
}
