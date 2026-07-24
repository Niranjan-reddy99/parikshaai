import { useMemo, useState } from 'react';
import { type FeedExamSummary, type FeedSubjectSummary, type View } from '../types/index';
import { CARD_GRADIENTS, COMMISSION_COLORS } from './browse/browseConfig';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji, getTopicEmoji } from '../lib/displayMeta';
import { isMobileUI } from '../lib/platform';

interface FeedViewProps {
  subjects: FeedSubjectSummary[];
  exams?: FeedExamSummary[];
  setView: (v: View) => void;
  startPractice?: (examName: string, year: number, subject?: string, topic?: string) => void;
  startTopicPractice?: (subject: string, topic: string) => void;
  initialSubject?: string;
  feedLoading?: boolean;
  onRetryLoad?: () => void;
}

type FeedTab = 'by-topic' | 'by-exam';

interface TopicItem {
  subject: string;
  topic: string;
  yearCount: number;
  count: number;
  latestExam: string;
  latestYear: number;
}

interface ExamEntry {
  name: string;
  topicCount: number;
  questionCount: number;
  latestYear: number;
  topics: TopicItem[];
}

const SUBJECT_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  'Polity': { bg: 'rgba(37,99,235,0.12)', text: 'var(--blue)', dot: '#2563eb' },
  'History': { bg: 'rgba(217,119,6,0.12)', text: 'var(--warn)', dot: '#d97706' },
  'Geography': { bg: 'rgba(5,150,105,0.12)', text: 'var(--green)', dot: '#059669' },
  'Economy': { bg: 'rgba(124,58,237,0.12)', text: '#7c3aed', dot: '#7c3aed' },
  'Environment': { bg: 'rgba(22,163,74,0.12)', text: 'var(--green)', dot: '#16a34a' },
  'Science & Technology': { bg: 'rgba(14,165,233,0.12)', text: 'var(--blue)', dot: '#0ea5e9' },
  'Current Affairs': { bg: 'rgba(236,72,153,0.12)', text: '#ec4899', dot: '#ec4899' },
  'Logical Reasoning': { bg: 'rgba(147,51,234,0.12)', text: '#9333ea', dot: '#9333ea' },
  'Quantitative Aptitude': { bg: 'rgba(13,148,136,0.12)', text: 'var(--green)', dot: '#0d9488' },
  'English Language': { bg: 'rgba(220,38,38,0.12)', text: 'var(--red)', dot: '#dc2626' },
  'General Awareness': { bg: 'rgba(34,197,94,0.12)', text: 'var(--green)', dot: '#22c55e' },
};

const COMMISSION_META: Record<string, { label: string; desc: string; category: string }> = {
  'UPSC': { label: 'UPSC', desc: 'Union Public Service Commission', category: 'Civil Services' },
  'TSPSC': { label: 'TSPSC', desc: 'Telangana State PSC', category: 'State PSC' },
  'APPSC': { label: 'APPSC', desc: 'Andhra Pradesh PSC', category: 'State PSC' },
  'AP': { label: 'AP Courts', desc: 'AP High Court & Subordinate Courts', category: 'Judiciary' },
  'TSLPRB': { label: 'TSLPRB', desc: 'Telangana Police Recruitment', category: 'State Police' },
  'APSLPRB': { label: 'APSLPRB', desc: 'AP Police Recruitment Board', category: 'State Police' },
};

function getSubjectStyle(subject: string) {
  return SUBJECT_COLORS[subject] ?? { bg: 'rgba(148,163,184,0.1)', text: 'var(--text-sec)', dot: 'var(--text-tert)' };
}

function commissionOf(examName: string): string {
  return examName.split(' ')[0]?.toUpperCase() ?? 'OTHER';
}

function RepBadge({ yearCount }: { yearCount: number }) {
  if (yearCount >= 5)
    return <span style={{ fontSize: 10, fontWeight: 600, color: '#16a34a', background: '#dcfce7', padding: '2px 6px', borderRadius: 99 }}>High Rep</span>;
  if (yearCount >= 2)
    return <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--warn)', background: 'var(--warn-soft)', padding: '2px 6px', borderRadius: 99 }}>Med Rep</span>;
  return null;
}

function ChevronRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function ChevronLeft() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: 'none', border: '1px solid var(--border)', borderRadius: 7,
        padding: '5px 12px', cursor: 'pointer', fontSize: 12.5,
        color: 'var(--text-sec)', display: 'flex', alignItems: 'center',
        gap: 4, fontFamily: 'inherit',
      }}
    >
      <ChevronLeft /> {label}
    </button>
  );
}

// Compact row used inside a subject group (no subject badge — already shown in header)
function TopicRow({
  item, onClick, onHover,
}: { item: TopicItem; onClick: () => void; onHover?: () => void }) {
  const [hov, setHov] = useState(false);
  const { bg, text } = getSubjectStyle(item.subject);
  const topicEmoji = getTopicEmoji(item.topic, item.subject);
  return (
    <div
      className="feed-topic-row"
      onClick={onClick}
      onMouseEnter={() => { setHov(true); onHover?.(); }}
      onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 14px',
        background: hov ? 'var(--bg-alt)' : 'transparent',
        borderRadius: 8, cursor: 'pointer',
        transition: 'background 0.12s',
      }}
    >
      <span
        className="feed-topic-icon"
        aria-hidden="true"
        style={{
          width: 28,
          height: 28,
          borderRadius: 8,
          background: bg,
          color: text,
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          lineHeight: 1,
        }}
      >
        {topicEmoji}
      </span>
      <span className="feed-topic-title" style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--text)', lineHeight: 1.35 }}>
        {item.topic}
      </span>
      <div className="feed-topic-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <RepBadge yearCount={item.yearCount} />
        <span style={{ fontSize: 11.5, color: 'var(--text-tert)', fontVariantNumeric: 'tabular-nums' }}>
          {item.count} Qs
        </span>
        <span style={{ color: hov ? '#2563eb' : 'var(--text-tert)', transition: 'color 0.12s' }}>
          <ChevronRight />
        </span>
      </div>
    </div>
  );
}

// Subject accordion group
function SubjectGroup({
  subject, topics, defaultOpen, onPractice,
}: {
  subject: string;
  topics: TopicItem[];
  defaultOpen: boolean;
  onPractice: (item: TopicItem) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { bg, text } = getSubjectStyle(subject);
  const totalQs = topics.reduce((sum, t) => sum + t.count, 0);
  const highRepCount = topics.filter(t => t.yearCount >= 5).length;

  return (
    <div className="feed-subject-group" style={{
      border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden',
      background: 'var(--bg)',
    }}>
      {/* Header */}
      <button
        className="feed-subject-group-button"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12,
          padding: '14px 18px', background: 'none', border: 'none', cursor: 'pointer',
          fontFamily: 'inherit', textAlign: 'left',
        }}
      >
        <div className="feed-subject-group-icon" style={{
          width: 32, height: 32, borderRadius: 9, flexShrink: 0,
          background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>{getSubjectEmoji(subject)}</span>
        </div>
        <div className="feed-subject-group-copy" style={{ flex: 1, minWidth: 0 }}>
          <div className="feed-subject-group-title" style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', lineHeight: 1 }}>{subject}</div>
          <div className="feed-subject-group-subtitle" style={{ fontSize: 11.5, color: 'var(--text-tert)', marginTop: 3 }}>
            {topics.length} topics · {totalQs.toLocaleString()} questions
            {highRepCount > 0 && <span style={{ color: '#16a34a', marginLeft: 8 }}>{highRepCount} high-rep</span>}
          </div>
        </div>
        <span className="feed-subject-count" style={{
          fontSize: 11, fontWeight: 700, color: text,
          background: bg, padding: '3px 9px', borderRadius: 99, flexShrink: 0,
        }}>
          {topics.length}
        </span>
        <svg
          width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="var(--text-tert)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ flexShrink: 0, transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'none' }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* Topics list */}
      {open && (
        <div className="feed-topic-list" style={{ borderTop: '1px solid var(--border)', padding: '6px 4px 8px' }}>
          {topics.map((item, i) => (
            <TopicRow
              key={`${item.topic}::${i}`}
              item={item}
              onClick={() => onPractice(item)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Legacy flat card — kept for exam-drill-down view
function TopicCard({
  item, onClick, onHover,
}: { item: TopicItem; onClick: () => void; onHover?: () => void }) {
  const [hov, setHov] = useState(false);
  const { bg, text } = getSubjectStyle(item.subject);
  const topicEmoji = getTopicEmoji(item.topic, item.subject);
  return (
    <div
      className="feed-topic-card"
      onClick={onClick}
      onMouseEnter={() => { setHov(true); onHover?.(); }}
      onMouseLeave={() => setHov(false)}
      style={{
        background: hov ? 'var(--bg-alt)' : 'var(--bg)',
        border: `1px solid ${hov ? '#2563eb50' : 'var(--border)'}`,
        borderRadius: 10, padding: '13px 16px', cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 13,
        transition: 'border-color 0.13s, background 0.13s',
      }}
    >
      <div className="feed-topic-card-icon" style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg }}>
        <span aria-hidden="true" style={{ fontSize: 17, lineHeight: 1 }}>{topicEmoji}</span>
      </div>
      <div className="feed-topic-card-copy" style={{ flex: 1, minWidth: 0 }}>
        <div className="feed-topic-card-title" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', marginBottom: 5, lineHeight: 1.3 }}>
          {item.topic}
        </div>
        <div className="feed-topic-card-meta" style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: text, background: bg, padding: '2px 7px', borderRadius: 99 }}>
            {item.subject}
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-tert)' }}>{item.count} Qs in PYQs</span>
          <RepBadge yearCount={item.yearCount} />
        </div>
      </div>
      <span style={{ color: 'var(--text-tert)', flexShrink: 0 }}><ChevronRight /></span>
    </div>
  );
}

function SubjectPills({ subjects, selected, onChange }: {
  subjects: string[]; selected: string; onChange: (s: string) => void;
}) {
  return (
    <div className="feed-subject-filter">
      <label className="feed-subject-select">
        <span>Subject</span>
        <select value={selected} onChange={(e) => onChange(e.target.value)}>
          <option value="All">All subjects</option>
          {subjects.map(subject => (
            <option key={subject} value={subject}>{subject}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function FeedSubjectDropdown({ subjects, selected, onChange }: {
  subjects: string[];
  selected: string;
  onChange: (subject: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const options = ['All', ...subjects];
  const selectedLabel = selected === 'All' ? 'All subjects' : selected;
  const selectedIcon = selected === 'All' ? 'All' : getSubjectEmoji(selected);

  return (
    <div className="feed-mobile-filter">
      <button
        type="button"
        className="feed-mobile-filter-trigger"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="feed-mobile-filter-icon" aria-hidden="true">{selectedIcon}</span>
        <span>
          <small>Subject</small>
          <strong>{selectedLabel}</strong>
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="feed-mobile-filter-menu">
          {options.map((subject) => {
            const active = subject === selected;
            return (
              <button
                type="button"
                key={subject}
                data-active={active}
                onClick={() => {
                  onChange(subject);
                  setOpen(false);
                }}
              >
                <span aria-hidden="true">{subject === 'All' ? 'All' : getSubjectEmoji(subject)}</span>
                <strong>{subject === 'All' ? 'All subjects' : subject}</strong>
                {active && (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Commission card (gradient) ─────────────────────────────────────────────
function CommissionCard({ commission, examCount, topicCount, onPick }: {
  commission: string;
  examCount: number;
  topicCount: number;
  onPick: () => void;
}) {
  const [hov, setHov] = useState(false);
  const meta = COMMISSION_META[commission];
  const label = meta?.label ?? commission;
  const desc = meta?.desc ?? commission;
  const category = meta?.category ?? 'Exam';
  const gradient = CARD_GRADIENTS[commission] || 'linear-gradient(135deg, #374151, #6b7280)';
  const accentColor = COMMISSION_COLORS[commission] || '#475569';
  const mark = getCommissionMark(commission);
  const emblemSrc = getCommissionEmblemSrc(commission);

  return (
    <div
      className="feed-commission-card"
      onClick={onPick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: gradient,
        borderRadius: 14,
        cursor: 'pointer',
        overflow: 'hidden',
        transition: 'transform 0.18s ease, box-shadow 0.18s ease',
        transform: hov ? 'translateY(-3px)' : 'none',
        boxShadow: hov ? `0 12px 32px ${accentColor}45` : '0 2px 8px rgba(0,0,0,0.12)',
        userSelect: 'none',
      }}
    >
      <div className="feed-commission-card-main" style={{ padding: '20px 20px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div className="feed-commission-category" style={{
            display: 'inline-block',
            background: 'rgba(255,255,255,0.18)',
            color: 'rgba(255,255,255,0.9)',
            fontSize: 10, fontWeight: 700,
            padding: '3px 9px', borderRadius: 99,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}>
            {category}
          </div>
          <div className="feed-commission-mark" style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: emblemSrc ? '#fff' : 'rgba(255,255,255,0.18)',
            border: '1px solid rgba(255,255,255,0.14)',
            padding: emblemSrc ? 4 : '0 5px',
            textAlign: 'center',
            color: '#fff',
            fontSize: mark.length > 5 ? 8 : mark.length > 4 ? 9 : 11,
            lineHeight: 1,
            letterSpacing: '0.03em',
            fontWeight: 900,
            flexShrink: 0,
          }}>
            {emblemSrc ? (
              <img
                src={emblemSrc}
                alt={`${commission} emblem`}
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : mark}
          </div>
        </div>
        <div className="feed-commission-title" style={{
          fontSize: 22, fontWeight: 800,
          color: 'white', lineHeight: 1.15,
          marginBottom: 5, letterSpacing: '-0.3px',
        }}>
          {label}
        </div>
        <div className="feed-commission-desc" style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.65)', lineHeight: 1.4 }}>
          {desc}
        </div>
      </div>
      <div className="feed-commission-footer" style={{
        background: 'rgba(0,0,0,0.22)',
        padding: '11px 20px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', gap: 20 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'white', lineHeight: 1 }}>{examCount}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 2, fontWeight: 500 }}>Papers</div>
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'white', lineHeight: 1 }}>{topicCount}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 2, fontWeight: 500 }}>Topics</div>
          </div>
        </div>
        <svg
          width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="rgba(255,255,255,0.75)" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round"
          style={{ transition: 'transform 0.15s', transform: hov ? 'translateX(3px)' : 'none' }}
        >
          <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
        </svg>
      </div>
    </div>
  );
}

// ─── Exam row ────────────────────────────────────────────────────────────────
function ExamRow({ exam, accentColor, onPick }: { exam: ExamEntry; accentColor: string; onPick: () => void }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      className="feed-exam-row"
      onClick={onPick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '14px 16px',
        background: hov ? 'var(--bg-alt)' : 'var(--bg)',
        border: `1px solid ${hov ? accentColor + '40' : 'var(--border)'}`,
        borderRadius: 10, cursor: 'pointer',
        transition: 'border-color 0.13s, background 0.13s, box-shadow 0.13s',
        boxShadow: hov ? `inset 3px 0 0 ${accentColor}` : `inset 3px 0 0 ${accentColor}80`,
        gap: 12,
      }}
    >
      <div className="feed-exam-copy" style={{ flex: 1, minWidth: 0 }}>
        <div className="feed-exam-title" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)', lineHeight: 1.3 }}>{exam.name}</div>
        <div className="feed-exam-meta" style={{ fontSize: 11.5, color: 'var(--text-tert)', marginTop: 3 }}>
          {exam.topicCount} topic{exam.topicCount !== 1 ? 's' : ''} · {exam.questionCount} Qs
        </div>
      </div>
      <div className="feed-exam-action" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <span style={{
          fontSize: 12, fontWeight: 700, color: accentColor,
          background: accentColor + '18', padding: '4px 10px', borderRadius: 7,
        }}>
          {exam.latestYear}
        </span>
        <span style={{ color: 'var(--text-tert)' }}><ChevronRight /></span>
      </div>
    </div>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────
export function FeedView({
  subjects,
  exams = [],
  startPractice,
  startTopicPractice,
  initialSubject,
  feedLoading = false,
  onRetryLoad,
}: FeedViewProps) {
  const [tab, setTab] = useState<FeedTab>('by-topic');
  const [filterSubject, setFilterSubject] = useState(initialSubject && initialSubject !== 'All' ? initialSubject : 'All');

  const [selectedCommission, setSelectedCommission] = useState<string | null>(null);
  const [selectedExam, setSelectedExam] = useState<string | null>(null);
  const [examSubject, setExamSubject] = useState('All');

  const allTopics: TopicItem[] = useMemo(() => {
    const items: TopicItem[] = [];
    for (const sub of subjects) {
      for (const t of sub.topics) {
        items.push({
          subject: sub.subject, topic: t.topic,
          yearCount: t.year_count, count: t.count,
          latestExam: t.latest_exam, latestYear: t.latest_year,
        });
      }
    }
    return items;
  }, [subjects]);

  const subjectNames = useMemo(() => subjects.map(s => s.subject), [subjects]);

  // Grouped by subject for accordion view
  const subjectGroups = useMemo(() => {
    const map = new Map<string, TopicItem[]>();
    for (const item of allTopics) {
      const arr = map.get(item.subject) ?? [];
      arr.push(item);
      map.set(item.subject, arr);
    }
    // Topics within each subject always sorted by question count
    for (const [, arr] of map) {
      arr.sort((a, b) => b.count - a.count || b.yearCount - a.yearCount);
    }
    const groups = Array.from(map.entries())
      .map(([subject, topics]) => ({ subject, topics, totalQs: topics.reduce((s, t) => s + t.count, 0) }))
      .filter(g => filterSubject === 'All' || g.subject === filterSubject);
    return groups.sort((a, b) => b.totalQs - a.totalQs);
  }, [allTopics, filterSubject]);


// Build exam map from real per-exam coverage. Do not infer this from topic.latest_exam;
// latest_exam only means "newest paper where this topic appeared", not "all topics in that exam".
const examMap = useMemo(() => {
  const map = new Map<string, ExamEntry>();
  for (const exam of exams) {
    const topics = (exam.topics || []).map((topic) => ({
      subject: topic.subject,
      topic: topic.topic,
      yearCount: topic.year_count,
      count: topic.count,
      latestExam: exam.name,
      latestYear: topic.latest_year || exam.latest_year,
    }));
    map.set(exam.name, {
      name: exam.name,
      topicCount: exam.topic_count || topics.length,
      questionCount: exam.question_count || topics.reduce((sum, item) => sum + item.count, 0),
      latestYear: exam.latest_year || Math.max(0, ...topics.map((item) => item.latestYear)),
      topics,
    });
  }
  return map;
}, [exams]);

// Commission list — show paper count and unique topic count
const commissions = useMemo(() => {
  const cMap = new Map<string, { examCount: number; topicCount: number }>();
  for (const [name, entry] of examMap) {
    const key = commissionOf(name);
    const c = cMap.get(key) ?? { examCount: 0, topicCount: 0 };
    c.examCount += 1;
    c.topicCount += entry.topicCount;
    cMap.set(key, c);
  }
  return Array.from(cMap.entries())
    .map(([key, data]) => ({ key, ...data }))
    .sort((a, b) => b.topicCount - a.topicCount);
}, [examMap]);

const commissionExams = useMemo(() => {
  if (!selectedCommission) return [];
  return Array.from(examMap.values())
    .filter(e => commissionOf(e.name) === selectedCommission)
    .sort((a, b) => b.latestYear - a.latestYear || b.topicCount - a.topicCount);
}, [examMap, selectedCommission]);

const examTopics = useMemo(() => {
  if (!selectedExam) return [];
  const examEntry = examMap.get(selectedExam);
  let items = examEntry?.topics || [];
  if (examSubject !== 'All') items = items.filter(i => i.subject === examSubject);
  return [...items].sort((a, b) => b.count - a.count);
}, [examMap, selectedExam, examSubject]);

const examSubjectNames = useMemo(() => {
  if (!selectedExam) return [];
  const set = new Set((examMap.get(selectedExam)?.topics || []).map(i => i.subject));
  return Array.from(set).sort();
}, [examMap, selectedExam]);

const totalQuestions = useMemo(() => allTopics.reduce((sum, item) => sum + item.count, 0), [allTopics]);
const highRepTopics = useMemo(() => allTopics.filter((item) => item.yearCount >= 5).length, [allTopics]);

const tabStyle = (active: boolean): React.CSSProperties => ({
  padding: '6px 18px', fontSize: 13,
  fontWeight: active ? 600 : 400,
  color: active ? 'var(--text)' : 'var(--text-tert)',
  background: active ? 'var(--bg)' : 'transparent',
  border: 'none',
  borderRadius: 7,
  cursor: 'pointer', fontFamily: 'inherit',
  transition: 'all 0.15s',
  whiteSpace: 'nowrap' as const,
  boxShadow: active ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
});

function renderByExam() {
  // Step 3: topics for selected exam
  if (selectedExam) {
    const accentColor = COMMISSION_COLORS[selectedCommission ?? ''] || '#2563eb';
    return (
      <>
        <div className="feed-breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <BackButton label={COMMISSION_META[selectedCommission ?? '']?.label ?? 'Back'} onClick={() => { setSelectedExam(null); setExamSubject('All'); }} />
          <span style={{ fontSize: 12, color: 'var(--text-tert)' }}>›</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selectedExam}</span>
        </div>
        {/* Context banner */}
        <div className="feed-context-banner" style={{
          background: accentColor + '0d', border: `1px solid ${accentColor}25`,
          borderRadius: 9, padding: '10px 14px', marginBottom: 18,
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span style={{ fontSize: 12, color: 'var(--text-sec)' }}>
            Showing the topics actually present in this exam's uploaded PYQs.
          </span>
        </div>
        <SubjectPills subjects={examSubjectNames} selected={examSubject} onChange={setExamSubject} />
        <div className="feed-result-note" style={{ fontSize: 12, color: 'var(--text-tert)', marginBottom: 14 }}>
          {examTopics.length} topic{examTopics.length !== 1 ? 's' : ''}{examSubject !== 'All' ? ` in ${examSubject}` : ''} from this exam
        </div>
        <div className="feed-topic-card-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {examTopics.length === 0
            ? <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-tert)', fontSize: 13 }}>No topics found.</div>
            : examTopics.map((item, i) => (
              <TopicCard
                key={`${item.subject}::${item.topic}::${i}`}
                item={item}
                onClick={() => startPractice?.(item.latestExam, item.latestYear, item.subject, item.topic)}
              />
            ))
          }
        </div>
      </>
    );
  }

  // Step 2: exam list for selected commission
  if (selectedCommission) {
    const accentColor = COMMISSION_COLORS[selectedCommission] || '#2563eb';
    const commLabel = COMMISSION_META[selectedCommission]?.label ?? selectedCommission;
    return (
      <>
        <div className="feed-breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
          <BackButton label="All Commissions" onClick={() => setSelectedCommission(null)} />
          <span style={{ fontSize: 12, color: 'var(--text-tert)' }}>›</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: accentColor }}>{commLabel}</span>
        </div>
        <div className="feed-result-note" style={{ fontSize: 13, color: 'var(--text-sec)', marginBottom: 16 }}>
          {commissionExams.length} paper{commissionExams.length !== 1 ? 's' : ''} — select one to see which topics it covers
        </div>
        <div className="feed-exam-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {commissionExams.map(exam => (
            <ExamRow
              key={exam.name}
              exam={exam}
              accentColor={accentColor}
              onPick={() => { setSelectedExam(exam.name); setExamSubject('All'); }}
            />
          ))}
        </div>
      </>
    );
  }

  // Step 1: commission grid
  return (
    <>
      <div className="feed-result-note" style={{ fontSize: 13, color: 'var(--text-sec)', marginBottom: 20 }}>
        Pick a commission to explore its exam papers and topic patterns.
      </div>
      <div className="feed-commission-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 16 }}>
        {commissions.map(c => (
          <CommissionCard
            key={c.key}
            commission={c.key}
            examCount={c.examCount}
            topicCount={c.topicCount}
            onPick={() => setSelectedCommission(c.key)}
          />
        ))}
      </div>
    </>
  );
}

return (
  <div className={`feed-shell${isMobileUI ? ' android-feed-shell' : ''}`} style={{ fontFamily: "var(--font-sans)" }}>
    {isMobileUI ? (
      <section className="feed-control-panel">
        <div className="feed-page-heading" style={{ marginBottom: 20 }}>
          <div className="feed-heading-kicker">Previous Year Intelligence</div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 2px', color: 'var(--text)', letterSpacing: '-0.2px' }}>
            PYQ Feed
          </h1>
          <p style={{ fontSize: 12.5, color: 'var(--text-tert)', margin: 0 }}>
            Browse topics and patterns from previous year questions.
          </p>
        </div>

        <div className="feed-stats-strip">
          <div>
            <strong>{subjects.length}</strong>
            <span>Subjects</span>
          </div>
          <div>
            <strong>{totalQuestions.toLocaleString()}</strong>
            <span>Questions</span>
          </div>
          <div>
            <strong>{highRepTopics}</strong>
            <span>High-rep</span>
          </div>
        </div>

        <div className="feed-tabs feed-mode-switch" style={{ display: 'flex', marginBottom: 24 }}>
          <div className="feed-tabs-inner" style={{
            display: 'inline-flex', background: 'var(--bg-alt)', borderRadius: 10,
            padding: 3, gap: 2, border: '1px solid var(--border)',
          }}>
            <button data-active={tab === 'by-topic'} style={tabStyle(tab === 'by-topic')} onClick={() => { setTab('by-topic'); setFilterSubject('All'); }}>
              By Topic
            </button>
            <button data-active={tab === 'by-exam'} style={tabStyle(tab === 'by-exam')} onClick={() => { setTab('by-exam'); setSelectedCommission(null); setSelectedExam(null); setExamSubject('All'); }}>
              By Exam
            </button>
          </div>
        </div>

        {tab === 'by-topic' && subjects.length > 0 && (
          <div className="feed-toolbar feed-results-toolbar" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
            <FeedSubjectDropdown subjects={subjectNames} selected={filterSubject} onChange={setFilterSubject} />
          </div>
        )}
      </section>
    ) : (
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 2px', color: 'var(--text)', letterSpacing: '-0.2px' }}>
          PYQ Feed
        </h1>
        <p style={{ fontSize: 12.5, color: 'var(--text-tert)', margin: 0 }}>
          Browse topics and patterns from previous year questions.
        </p>

        <div className="feed-tabs" style={{ display: 'flex', marginTop: 20, marginBottom: 24 }}>
          <div style={{
            display: 'inline-flex', background: 'var(--bg-alt)', borderRadius: 10,
            padding: 3, gap: 2, border: '1px solid var(--border)',
          }}>
            <button style={tabStyle(tab === 'by-topic')} onClick={() => { setTab('by-topic'); setFilterSubject('All'); }}>
              By Topic
            </button>
            <button style={tabStyle(tab === 'by-exam')} onClick={() => { setTab('by-exam'); setSelectedCommission(null); setSelectedExam(null); setExamSubject('All'); }}>
              By Exam
            </button>
          </div>
        </div>

        {tab === 'by-topic' && subjects.length > 0 && (
          <div className="feed-toolbar" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
            <SubjectPills subjects={subjectNames} selected={filterSubject} onChange={setFilterSubject} />
          </div>
        )}
      </div>
    )}

    {subjects.length === 0 ? (
      <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '52px 32px', textAlign: 'center', color: 'var(--text-sec)', fontSize: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
          {feedLoading ? 'Loading PYQ feed...' : 'PYQ feed is preparing'}
        </div>
        <div style={{ maxWidth: 420, margin: '0 auto 18px', lineHeight: 1.6 }}>
          {feedLoading
            ? 'We are loading the topic map for your premium feed.'
            : 'The question data is available, but the feed snapshot is still warming. Retry in a moment.'}
        </div>
        {!feedLoading && onRetryLoad && (
          <button
            onClick={onRetryLoad}
            style={{
              border: '1px solid var(--border)',
              background: 'var(--text)',
              color: 'var(--bg)',
              borderRadius: 10,
              padding: '9px 16px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Retry feed
          </button>
        )}
      </div>
    ) : tab === 'by-topic' ? (
      <>
        {/* Subject accordion groups */}
        {subjectGroups.length === 0
          ? <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-tert)', fontSize: 13 }}>No topics found.</div>
          : (
            <div className="feed-subject-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {subjectGroups.map((group) => (
                <SubjectGroup
                  key={group.subject}
                  subject={group.subject}
                  topics={group.topics}
                  defaultOpen={false}
                  onPractice={(item) => {
                    if (startTopicPractice) startTopicPractice(item.subject, item.topic);
                    else startPractice?.(item.latestExam, item.latestYear, item.subject, item.topic);
                  }}
                />
              ))}
            </div>
          )
        }
      </>
    ) : renderByExam()}
  </div>
);
}
