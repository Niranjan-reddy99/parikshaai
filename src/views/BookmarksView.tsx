import { useMemo, useState, type CSSProperties } from 'react';
import { Bookmark, BookmarkX, ChevronDown, ChevronLeft, ChevronRight, Play, Trash2 } from 'lucide-react';
import { type Question } from '../types';
import { MathText } from '../lib/MathText';
import { Chiluka } from '../components/mascot/Chiluka';
import { displayPaperName } from '../components/papers/paperUtils';
import { matchesSubjectFilter, subjectGroup, subjectGroupOrder } from '../lib/utils';
import '../styles/play/bank.css';
import '../styles/play/saved.css';

/* Saved questions in the "Play" design, shared by phone and laptop. Class prefix: sv-
   (buttons, chips and tags come from the Question Bank styles, prefix qb-). */

interface BookmarksViewProps {
  bookmarkMap: Record<string, Question>;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onPracticeAll: () => void;
}

const PAGE_SIZE = 20;

function SavedCard({ q, index, onRemove }: { q: Question; index: number; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const text = q.question || '';
  const opts = Object.entries(q.options || {}).filter(([, v]) => v);
  const source = [q.exam ? displayPaperName(q.exam) : '', q.year || ''].filter(Boolean).join(' · ');

  return (
    <li className="sv-card ph-rise" style={{ '--i': Math.min(index, 8) + 2 } as CSSProperties}>
      <div className="sv-card-head">
        <span className="sv-card-mark" aria-hidden="true"><Bookmark size={15} fill="currentColor" /></span>
        <span className="sv-card-tags">
          {q.subject && <span className="qb-tag" data-tone="teal">{q.subject}</span>}
          {q.topic && <span className="qb-tag" data-tone="line">{q.topic}</span>}
        </span>
        <button type="button" className="sv-remove" onClick={onRemove} aria-label="Remove from saved" title="Remove from saved">
          <BookmarkX size={17} />
        </button>
      </div>
      <div className="sv-card-text">
        <MathText text={text.length > 260 && !open ? `${text.slice(0, 260)}…` : text} />
      </div>
      {source && <p className="sv-card-source">{source}</p>}
      {opts.length > 0 && (
        <>
          {open && (
            <ul className="sv-opts">
              {opts.map(([key, val]) => (
                <li key={key}><b>{key}</b><span><MathText text={val} /></span></li>
              ))}
            </ul>
          )}
          <button type="button" className="sv-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
            {open ? 'Hide options' : 'Show options'} <ChevronDown size={15} data-open={open || undefined} />
          </button>
        </>
      )}
    </li>
  );
}

export function BookmarksView({ bookmarkMap, onRemove, onClearAll, onPracticeAll }: BookmarksViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [filterSubject, setFilterSubject] = useState('All');
  const [page, setPage] = useState(1);

  const allQuestions = useMemo(() => Object.values(bookmarkMap).filter(q => q && q.id), [bookmarkMap]);
  const subjects = useMemo(() => {
    const counts = new Map<string, number>();
    allQuestions.forEach(q => { const g = subjectGroup(q.subject); counts.set(g, (counts.get(g) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => subjectGroupOrder(a[0]) - subjectGroupOrder(b[0]));
  }, [allQuestions]);
  const filtered = useMemo(
    () => (filterSubject === 'All' ? allQuestions : allQuestions.filter(q => matchesSubjectFilter(q.subject, filterSubject))),
    [allQuestions, filterSubject],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pickSubject = (s: string) => { setFilterSubject(s); setPage(1); };
  const count = allQuestions.length;

  if (count === 0) {
    return (
      <div className="qb sv">
        <header className="qb-head ph-rise">
          <div>
            <span className="qb-kicker">Saved</span>
            <h1>Your saved questions</h1>
          </div>
        </header>
        <div className="qb-empty sv-empty ph-rise" style={{ '--i': 1 } as CSSProperties}>
          <Chiluka mood="think" size={96} />
          <h2>Nothing saved yet</h2>
          <p>While you practise, tap the bookmark on any question you want to come back to. It will wait for you here.</p>
          <div className="sv-howto" aria-hidden="true">
            <span className="sv-howto-q"><i /><i /><i /></span>
            <span className="sv-howto-mark"><Bookmark size={18} fill="currentColor" /></span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="qb sv">
      <header className="qb-head ph-rise">
        <div>
          <span className="qb-kicker">Saved</span>
          <h1>Your saved questions <span className="sv-count">{count}</span></h1>
          <p>Questions you bookmarked while practising. Practise them together whenever you like.</p>
        </div>
        <div className="sv-actions">
          <button type="button" className="qb-btn" onClick={onPracticeAll}><Play size={16} fill="currentColor" /> Practise all {count}</button>
          {!confirmClear && (
            <button type="button" className="qb-btn qb-btn-ghost" onClick={() => setConfirmClear(true)}><Trash2 size={16} /> Clear all</button>
          )}
        </div>
      </header>

      {confirmClear && (
        <div className="sv-confirm ph-rise" role="alertdialog" aria-label="Remove all saved questions">
          <p><b>Remove all {count} saved questions?</b> You can’t undo this.</p>
          <div>
            <button type="button" className="qb-btn qb-btn-ghost qb-btn-sm" onClick={() => setConfirmClear(false)}>Keep them</button>
            <button type="button" className="qb-btn qb-btn-danger qb-btn-sm" onClick={() => { onClearAll(); setConfirmClear(false); }}>Remove all</button>
          </div>
        </div>
      )}

      {subjects.length > 1 && (
        <div className="qb-chips qb-chips-scroll ph-rise" style={{ '--i': 1 } as CSSProperties} aria-label="Subjects">
          <button type="button" className="qb-chip" data-on={filterSubject === 'All' || undefined} onClick={() => pickSubject('All')}>All <i>{count}</i></button>
          {subjects.map(([subject, n]) => (
            <button key={subject} type="button" className="qb-chip" data-on={filterSubject === subject || undefined} onClick={() => pickSubject(subject)}>
              {subject} <i>{n}</i>
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="qb-empty ph-rise">
          <Chiluka mood="think" size={80} />
          <h2>No saved questions in {filterSubject}</h2>
          <button type="button" className="qb-btn qb-btn-ghost" onClick={() => pickSubject('All')}>Show all</button>
        </div>
      ) : (
        <ul className="sv-list">
          {pageItems.map((q, i) => <SavedCard key={q.id} q={q} index={i} onRemove={() => onRemove(q.id)} />)}
        </ul>
      )}

      {totalPages > 1 && (
        <nav className="sv-pages" aria-label="Pages">
          <button type="button" className="qb-btn qb-btn-ghost qb-btn-sm" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
            <ChevronLeft size={16} /> Previous
          </button>
          <span>Page {safePage} of {totalPages}</span>
          <button type="button" className="qb-btn qb-btn-ghost qb-btn-sm" disabled={safePage === totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
            Next <ChevronRight size={16} />
          </button>
        </nav>
      )}
    </div>
  );
}
