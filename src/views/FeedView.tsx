import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Flame, Gift, Info, Lock, RefreshCw } from 'lucide-react';
import { type FeedExamSummary, type FeedSubjectSummary, type View } from '../types/index';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji, getTopicEmoji } from '../lib/displayMeta';
import { Chiluka } from '../components/mascot/Chiluka';
import { boardAccent } from '../components/papers/BoardPapers';
import { displayPaperName } from '../components/papers/paperUtils';
import { OTHER_SUBJECTS, subjectGroup, subjectGroupOrder } from '../lib/utils';
import { COMMISSION_INFO } from './browse/browseConfig';
import '../styles/play/bank.css';
import '../styles/play/feed.css';

/* Practise by topic ("PYQ feed") in the "Play" design, shared by phone and laptop.
   Class prefix: fd- (buttons, chips and empty state come from bank.css, prefix qb-). */

interface FeedViewProps {
  subjects: FeedSubjectSummary[];
  exams?: FeedExamSummary[];
  setView: (v: View) => void;
  startPractice?: (examName: string, year: number, subject?: string, topic?: string) => void;
  startTopicPractice?: (subject: string, topic: string) => void;
  initialSubject?: string;
  feedLoading?: boolean;
  onRetryLoad?: () => void;
  /** Free students practise only the free questions of each topic. */
  isPremium?: boolean;
  /** Free questions per topic, keyed "<subject>::<topic>" in lower case. */
  freeCounts?: Record<string, number>;
  freePerTopic?: number;
  /** A free student opened a topic that has no free questions. */
  onLockedTopic?: (subject: string, topic: string) => void;
}

/** What a free student gets in a topic: null for Premium students (everything). */
type FreeAccess = { count: number } | null;

function freeKey(subject: string, topic: string): string {
  return `${subject.trim().toLowerCase()}::${topic.trim().toLowerCase()}`;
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

/** A topic counts as "often asked" when it has come up in five or more different years. */
const OFTEN_ASKED_YEARS = 5;
const PREVIEW_TOPICS = 5;

const SUBJECT_TONES: Record<string, string> = {
  History: 'amber', Polity: 'sky', 'Logical Reasoning': 'violet', 'Current Affairs': 'coral', Economy: 'violet',
  Geography: 'green', 'Quantitative Aptitude': 'teal', 'Science & Technology': 'sky', 'Science & Tech': 'sky',
  'English Language': 'coral', Environment: 'green', 'Social Issues': 'amber', 'General Knowledge': 'teal',
  'General Awareness': 'teal', 'Education & Pedagogy': 'violet', 'Computer Knowledge': 'sky', Agriculture: 'green',
  Law: 'sky', 'Professional Skill': 'teal', 'Public Administration': 'violet', Forestry: 'green',
  'Accountancy & Auditing': 'amber', Others: 'teal',
};
const TONE_ORDER = ['teal', 'violet', 'amber', 'sky', 'green', 'coral'];
function subjectTone(subject: string): string {
  if (SUBJECT_TONES[subject]) return SUBJECT_TONES[subject];
  let hash = 0;
  for (const ch of subject) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TONE_ORDER[hash % TONE_ORDER.length];
}

function commissionOf(examName: string): string {
  return examName.split(' ')[0]?.toUpperCase() ?? 'OTHER';
}

function YearsBadge({ years }: { years: number }) {
  if (years >= OFTEN_ASKED_YEARS) return <span className="fd-often"><Flame size={12} /> Often asked</span>;
  if (years >= 2) return <span className="fd-years">{years} years</span>;
  return null;
}

function FreeBadge({ access }: { access: FreeAccess }) {
  if (!access) return null;
  if (access.count > 0) return <span className="fd-free">{access.count} free</span>;
  return <span className="fd-lock"><Lock size={11} aria-hidden="true" /> Premium</span>;
}

function TopicRow({ item, showSubject, nested, rank, access = null, onClick }: { item: TopicItem; showSubject?: boolean; nested?: boolean; rank?: number; access?: FreeAccess; onClick: () => void }) {
  const often = item.yearCount >= OFTEN_ASKED_YEARS;
  return (
    <li>
      <button type="button" className="fd-topic" data-nested={nested || undefined} onClick={onClick}>
        {!nested && <span className="fd-topic-icon" data-tone={subjectTone(item.subject)} aria-hidden="true">{getTopicEmoji(item.topic, item.subject)}</span>}
        {nested && rank !== undefined && <span className="fd-topic-num" aria-hidden="true">{rank}</span>}
        <span className="fd-topic-copy">
          <b>{item.topic}</b>
          <small>
            {showSubject && <>{item.subject} · </>}
            {item.count} {item.count === 1 ? 'question' : 'questions'}
            {nested && item.yearCount >= 1 && <span className="fd-years-inline">· {item.yearCount} {item.yearCount === 1 ? 'year' : 'years'}</span>}
            {nested && often && <span className="fd-often-inline"><Flame size={11} /> Often asked</span>}
          </small>
        </span>
        {access ? <FreeBadge access={access} /> : !nested && <YearsBadge years={item.yearCount} />}
        <span className="fd-topic-go" aria-hidden="true"><ArrowRight size={16} /></span>
      </button>
    </li>
  );
}

function SubjectCard({
  subject, topics, expanded, index, onPractice, accessOf,
}: { subject: string; topics: TopicItem[]; expanded: boolean; index: number; onPractice: (item: TopicItem) => void; accessOf: (item: TopicItem) => FreeAccess }) {
  const mixed = subject === OTHER_SUBJECTS;
  const [showAll, setShowAll] = useState(expanded);
  const total = topics.reduce((sum, t) => sum + t.count, 0);
  const often = topics.filter(t => t.yearCount >= OFTEN_ASKED_YEARS).length;
  const shown = showAll ? topics : topics.slice(0, PREVIEW_TOPICS);
  return (
    <section className="fd-subject ph-rise" data-tone={subjectTone(subject)} data-open={(showAll && topics.length > PREVIEW_TOPICS) || undefined} style={{ '--i': Math.min(index, 6) + 3 } as CSSProperties}>
      <header className="fd-subject-head">
        <span className="fd-subject-icon" aria-hidden="true">{getSubjectEmoji(subject)}</span>
        <span className="fd-subject-copy">
          <span className="fd-subject-kicker">Subject</span>
          <h2>{subject}</h2>
          <small>
            {topics.length} {topics.length === 1 ? 'topic' : 'topics'} · {total.toLocaleString('en-IN')} questions
            {often > 0 && <span className="fd-often-inline"><Flame size={12} /> {often} often asked</span>}
          </small>
        </span>
      </header>
      <ul className="fd-topics fd-topics-list" aria-label={`${subject} topics`}>
        {shown.map((item, i) => <TopicRow key={`${item.subject}::${item.topic}::${i}`} item={item} nested showSubject={mixed} rank={i + 1} access={accessOf(item)} onClick={() => onPractice(item)} />)}
      </ul>
      <footer className="fd-subject-foot">
        {topics.length > PREVIEW_TOPICS ? (
          <button type="button" className="fd-more" aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
            {showAll ? 'Show fewer topics' : `Show all ${topics.length} topics`} <ChevronDown size={15} data-open={showAll || undefined} />
          </button>
        ) : (
          <span className="fd-subject-foot-note">All {topics.length} {topics.length === 1 ? 'topic' : 'topics'} shown</span>
        )}
      </footer>
    </section>
  );
}

function Crumbs({ items }: { items: { label: string; onClick?: () => void }[] }) {
  const back = [...items].reverse().find(item => item.onClick);
  return (
    <nav className="fd-crumbs" aria-label="Where you are">
      {back && <button type="button" className="qb-back" onClick={back.onClick} aria-label={`Back to ${back.label}`}><ArrowLeft size={18} /></button>}
      <ol>
        {items.map((item, i) => (
          <li key={item.label + i}>
            {item.onClick ? <button type="button" onClick={item.onClick}>{item.label}</button> : <span aria-current="page">{item.label}</span>}
            {i < items.length - 1 && <ChevronRight size={14} aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function FeedView({
  subjects,
  exams = [],
  startPractice,
  startTopicPractice,
  initialSubject,
  feedLoading = false,
  onRetryLoad,
  isPremium = true,
  freeCounts,
  freePerTopic = 5,
  onLockedTopic,
}: FeedViewProps) {
  const [tab, setTab] = useState<FeedTab>('by-topic');
  const [filterSubject, setFilterSubject] = useState(initialSubject && initialSubject !== 'All' ? subjectGroup(initialSubject) : 'All');
  const [selectedCommission, setSelectedCommission] = useState<string | null>(null);
  const [selectedExam, setSelectedExam] = useState<string | null>(null);
  const [examSubject, setExamSubject] = useState('All');

  const allTopics: TopicItem[] = useMemo(() => {
    const items: TopicItem[] = [];
    for (const sub of subjects) {
      for (const t of sub.topics || []) {
        items.push({
          subject: sub.subject, topic: t.topic,
          yearCount: t.year_count, count: t.count,
          latestExam: t.latest_exam, latestYear: t.latest_year,
        });
      }
    }
    return items;
  }, [subjects]);

  const subjectNames = useMemo(
    () => Array.from(new Set(subjects.map(s => subjectGroup(s.subject)))).sort((a, b) => subjectGroupOrder(a) - subjectGroupOrder(b)),
    [subjects],
  );

  const subjectGroups = useMemo(() => {
    const map = new Map<string, TopicItem[]>();
    for (const item of allTopics) {
      const group = subjectGroup(item.subject);
      const arr = map.get(group) ?? [];
      arr.push(item);
      map.set(group, arr);
    }
    for (const [, arr] of map) arr.sort((a, b) => b.count - a.count || b.yearCount - a.yearCount);
    return Array.from(map.entries())
      .map(([subject, topics]) => ({ subject, topics, totalQs: topics.reduce((s, t) => s + t.count, 0) }))
      .filter(g => filterSubject === 'All' || g.subject === filterSubject)
      .sort((a, b) => subjectGroupOrder(a.subject) - subjectGroupOrder(b.subject));
  }, [allTopics, filterSubject]);

  // Built from real per-exam coverage. topic.latest_exam only means "newest paper where
  // this topic appeared", not "all topics in that exam", so it is not used here.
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

  const commissions = useMemo(() => {
    const cMap = new Map<string, { examCount: number; topicCount: number; questionCount: number }>();
    for (const [name, entry] of examMap) {
      const key = commissionOf(name);
      const c = cMap.get(key) ?? { examCount: 0, topicCount: 0, questionCount: 0 };
      c.examCount += 1;
      c.topicCount += entry.topicCount;
      c.questionCount += entry.questionCount;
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
    let items = examMap.get(selectedExam)?.topics || [];
    if (examSubject !== 'All') items = items.filter(i => subjectGroup(i.subject) === examSubject);
    return [...items].sort((a, b) => b.count - a.count);
  }, [examMap, selectedExam, examSubject]);

  const examSubjectNames = useMemo(() => {
    if (!selectedExam) return [];
    return Array.from(new Set((examMap.get(selectedExam)?.topics || []).map(i => subjectGroup(i.subject)))).sort((a, b) => subjectGroupOrder(a) - subjectGroupOrder(b));
  }, [examMap, selectedExam]);

  const totalQuestions = useMemo(() => allTopics.reduce((sum, item) => sum + item.count, 0), [allTopics]);
  const oftenAsked = useMemo(() => allTopics.filter(item => item.yearCount >= OFTEN_ASKED_YEARS).length, [allTopics]);

  // Without the free list (an older saved copy of the topics) show no badge and let
  // the server decide: it answers a free student with that topic's free questions.
  const accessOf = (item: TopicItem): FreeAccess =>
    isPremium || !freeCounts ? null : { count: freeCounts[freeKey(item.subject, item.topic)] ?? 0 };

  const practiseTopic = (item: TopicItem) => {
    const access = accessOf(item);
    if (access && access.count === 0) {
      onLockedTopic?.(item.subject, item.topic);
      return;
    }
    if (startTopicPractice) startTopicPractice(item.subject, item.topic);
    else startPractice?.(item.latestExam, item.latestYear, item.subject, item.topic);
  };
  const switchTab = (next: FeedTab) => {
    setTab(next);
    setFilterSubject('All');
    setSelectedCommission(null);
    setSelectedExam(null);
    setExamSubject('All');
  };
  const boardLabel = (key: string) => COMMISSION_INFO[key]?.name ?? key;

  const renderByExam = () => {
    if (exams.length === 0) {
      return (
        <div className="qb-empty ph-rise">
          <Chiluka mood="think" size={84} />
          <h2>Exam view is on its way</h2>
          <p>The topic list for each paper is still being prepared. Practise by subject in the meantime.</p>
          <button type="button" className="qb-btn qb-btn-ghost" onClick={() => switchTab('by-topic')}>Practise by subject</button>
        </div>
      );
    }

    if (selectedExam && selectedCommission) {
      const examEntry = examMap.get(selectedExam);
      return (
        <div className="fd-stack">
          <Crumbs items={[
            { label: 'All boards', onClick: () => { setSelectedCommission(null); setSelectedExam(null); setExamSubject('All'); } },
            { label: boardLabel(selectedCommission), onClick: () => { setSelectedExam(null); setExamSubject('All'); } },
            { label: displayPaperName(selectedExam) },
          ]} />
          <div className="fd-note ph-rise">
            <Info size={17} aria-hidden="true" />
            <span>These are the topics that actually appear in this paper{examEntry ? ` (${examEntry.questionCount} questions, latest ${examEntry.latestYear})` : ''}. Pick one to practise it.</span>
          </div>
          {examSubjectNames.length > 1 && (
            <div className="qb-chips qb-chips-scroll" aria-label="Subjects">
              <button type="button" className="qb-chip" data-on={examSubject === 'All' || undefined} onClick={() => setExamSubject('All')}>All subjects</button>
              {examSubjectNames.map(s => (
                <button key={s} type="button" className="qb-chip" data-on={examSubject === s || undefined} onClick={() => setExamSubject(s)}>{s}</button>
              ))}
            </div>
          )}
          {examTopics.length === 0 ? (
            <p className="fd-muted">No topics found for this paper.</p>
          ) : (
            <ul className="fd-topics fd-topics-card">
              {examTopics.map((item, i) => (
                <TopicRow key={`${item.subject}::${item.topic}::${i}`} item={item} showSubject access={accessOf(item)}
                  onClick={() => (isPremium
                    ? startPractice?.(item.latestExam, item.latestYear, item.subject, item.topic)
                    : practiseTopic(item))} />
              ))}
            </ul>
          )}
        </div>
      );
    }

    if (selectedCommission) {
      return (
        <div className="fd-stack">
          <Crumbs items={[
            { label: 'All boards', onClick: () => setSelectedCommission(null) },
            { label: boardLabel(selectedCommission) },
          ]} />
          <p className="fd-muted">{commissionExams.length} {commissionExams.length === 1 ? 'paper' : 'papers'}. Pick one to see which topics it covers.</p>
          <ul className="fd-papers">
            {commissionExams.map((exam, i) => (
              <li key={exam.name} className="ph-rise" style={{ '--i': Math.min(i, 8) } as CSSProperties}>
                <button type="button" className="fd-paper" style={{ '--accent': boardAccent(selectedCommission) } as CSSProperties}
                  onClick={() => { setSelectedExam(exam.name); setExamSubject('All'); }}>
                  <span className="fd-paper-year">{exam.latestYear || '—'}</span>
                  <span className="fd-paper-copy">
                    <b>{displayPaperName(exam.name)}</b>
                    <small>{exam.topicCount} {exam.topicCount === 1 ? 'topic' : 'topics'} · {exam.questionCount.toLocaleString('en-IN')} questions</small>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      );
    }

    return (
      <div className="fd-stack">
        <p className="fd-muted">Pick an exam board, then a paper, to see the topics it asks about.</p>
        <div className="qb-boards">
          {commissions.map((c, i) => {
            const src = getCommissionEmblemSrc(c.key);
            const mark = getCommissionMark(c.key);
            const info = COMMISSION_INFO[c.key];
            return (
              <button key={c.key} type="button" className="qb-board ph-rise" onClick={() => setSelectedCommission(c.key)}
                style={{ '--i': i, '--accent': boardAccent(c.key) } as CSSProperties}>
                <span className="qb-board-top">
                  <span className="qb-emblem" aria-hidden="true">{src ? <img src={src} alt="" loading="lazy" /> : <b data-long={mark.length > 4 || undefined}>{mark}</b>}</span>
                  <span className="qb-board-name">
                    <small>{info?.category ?? 'Exams'}</small>
                    <b>{info?.name ?? c.key}</b>
                    <em>{info?.desc ?? c.key}</em>
                  </span>
                </span>
                <span className="qb-board-stats">
                  <span>{c.examCount} {c.examCount === 1 ? 'paper' : 'papers'}</span>
                  <span>{c.topicCount} topics</span>
                </span>
                <span className="qb-board-cta">See papers <ArrowRight size={16} /></span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="qb fd">
      <header className="qb-head ph-rise">
        <div>
          <span className="qb-kicker">Topic practice</span>
          <h1>Practise by topic</h1>
          <p>{isPremium
            ? 'Every topic from previous papers, with how often it has been asked. Pick one and start.'
            : `Every topic from previous papers. Try ${freePerTopic} real questions free in each one, with answers and explanations.`}</p>
        </div>
        {subjects.length > 0 && (
          <ul className="qb-head-stats" aria-label="Summary">
            <li><b>{subjectNames.length}</b><small>subjects</small></li>
            <li><b>{totalQuestions.toLocaleString('en-IN')}</b><small>questions</small></li>
            <li><b>{oftenAsked}</b><small>often asked</small></li>
          </ul>
        )}
      </header>

      {!isPremium && subjects.length > 0 && Object.keys(freeCounts ?? {}).length > 0 && (
        <div className="fd-free-note ph-rise" style={{ '--i': 1 } as CSSProperties}>
          <Gift size={18} aria-hidden="true" />
          <span>{freePerTopic} free questions in every topic, picked from real papers: complete, no repeats, each with an explanation. Premium unlocks all of them.</span>
        </div>
      )}

      {subjects.length > 0 && (
        <div className="fd-tabs ph-rise" style={{ '--i': 1 } as CSSProperties} role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={tab === 'by-topic'} data-on={tab === 'by-topic' || undefined} onClick={() => switchTab('by-topic')}>By subject</button>
          <button type="button" role="tab" aria-selected={tab === 'by-exam'} data-on={tab === 'by-exam' || undefined} onClick={() => switchTab('by-exam')}>By exam paper</button>
        </div>
      )}

      {subjects.length === 0 ? (
        <div className="qb-empty ph-rise">
          <Chiluka mood="think" size={88} />
          <h2>{feedLoading ? 'Gathering your topics…' : 'Topics are almost ready'}</h2>
          <p>{feedLoading
            ? 'Loading every topic from the previous papers.'
            : 'The questions are in, but the topic list is still being put together. Try again in a moment.'}</p>
          {!feedLoading && onRetryLoad && (
            <button type="button" className="qb-btn" onClick={onRetryLoad}><RefreshCw size={16} /> Try again</button>
          )}
        </div>
      ) : tab === 'by-topic' ? (
        <>
          <div className="qb-chips qb-chips-scroll ph-rise" style={{ '--i': 2 } as CSSProperties} aria-label="Subjects">
            <button type="button" className="qb-chip" data-on={filterSubject === 'All' || undefined} onClick={() => setFilterSubject('All')}>All subjects</button>
            {subjectNames.map(s => (
              <button key={s} type="button" className="qb-chip" data-on={filterSubject === s || undefined} onClick={() => setFilterSubject(s)}>
                <span aria-hidden="true">{getSubjectEmoji(s)}</span> {s}
              </button>
            ))}
          </div>
          {subjectGroups.length === 0 ? (
            <p className="fd-muted">No topics found.</p>
          ) : (
            <div className="fd-subjects" data-single={filterSubject !== 'All' || undefined}>
              {subjectGroups.map((group, i) => (
                <SubjectCard
                  key={`${group.subject}-${filterSubject}`}
                  subject={group.subject}
                  topics={group.topics}
                  expanded={filterSubject !== 'All'}
                  index={i}
                  onPractice={practiseTopic}
                  accessOf={accessOf}
                />
              ))}
            </div>
          )}
        </>
      ) : renderByExam()}
    </div>
  );
}
