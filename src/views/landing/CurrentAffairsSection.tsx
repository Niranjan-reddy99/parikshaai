import { useEffect, useState } from 'react';
import { ArrowRight, Languages, Newspaper, Target } from 'lucide-react';
import { fetchCaEdition, peekCaEdition } from '../../lib/caCache';
import { CATEGORY, FALLBACK_CATEGORY } from '../../lib/caCategories';
import '../../styles/play/landing-ca.css';

/* Public website: today's current affairs, straight from the latest published edition.
   Every headline links to the free Current Affairs page; nothing here is invented.

   The headlines show as soon as the page opens: the website build saves the latest
   day's headlines next to the page (/ca-latest.json, see scripts/generate-ca-pages.ts),
   which the website host serves at once. The API copy is asked for at the same time
   and replaces it when it arrives, so an edition published after the build still
   shows, and the section never waits for the API server to wake up. */

interface Story {
  id: number;
  rank: number;
  category: string;
  tags: string[];
  en: { headline: string };
}

interface Edition {
  date: string | null;
  items: Story[];
  mcqs?: unknown[];
  /** Quiz size in the build's headline file, which leaves the questions out. */
  quiz?: number;
}

const SHOWN = 6;
export const LATEST_URL = '/ca-latest.json';

const plain = (text: string) => text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

function istToday(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function dayLabel(iso: string): string {
  const when = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`));
  return iso === istToday() ? `Today · ${when}` : when;
}

function readEdition(data: unknown): Edition | null {
  const e = data as Edition | null;
  return e && typeof e.date === 'string' && Array.isArray(e.items) && e.items.length ? e : null;
}

/** The newer of two editions; the first one wins a tie. */
function newer(a: Edition | null, b: Edition | null): Edition | null {
  if (!a) return b;
  if (!b) return a;
  return (b.date ?? '') > (a.date ?? '') ? b : a;
}

function fetchLatestFile(): Promise<Edition | null> {
  return fetch(LATEST_URL, { headers: { Accept: 'application/json' } })
    .then(res => (res.ok ? res.json() : null))
    .then(readEdition)
    .catch(() => null);
}

export function CurrentAffairsSection() {
  const [edition, setEdition] = useState<Edition | null>(() => readEdition(peekCaEdition(null, false)?.data));
  const [loading, setLoading] = useState(() => !edition);

  useEffect(() => {
    let cancelled = false;
    let apiShown = false;
    const cached = peekCaEdition(null, false);
    if (cached?.fresh) {
      setLoading(false);
      return () => { cancelled = true; };
    }
    // Shown at once; an edition from the API replaces it.
    void fetchLatestFile().then(file => {
      if (cancelled || apiShown || !file) return;
      setEdition(current => newer(current, file));
      setLoading(false);
    });
    fetchCaEdition(null, false)
      .then(data => {
        if (cancelled) return;
        const fresh = readEdition(data);
        if (fresh) apiShown = true;
        setEdition(current => fresh ?? newer(current, readEdition(cached?.data)));
      })
      .catch(() => { /* keep the build's headlines; the section still offers the page */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const stories = edition?.items.slice(0, SHOWN) ?? [];
  const more = edition ? edition.items.length - stories.length : 0;
  const quiz = edition ? (edition.quiz ?? edition.mcqs?.length ?? 0) : 0;
  const pageHref = edition?.date ? `/current-affairs/${edition.date}` : '/current-affairs';

  return (
    <section className="ln-section ln-section-alt" id="current-affairs" aria-labelledby="ln-ca-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">Daily current affairs</span>
          <h2 id="ln-ca-title">Today’s news, picked for your exam</h2>
          <p>Every evening at 6 PM: up to 12 stories for APPSC, TGPSC and UPSC, with key facts and a short quiz, in English and తెలుగు. Free to read.</p>
        </div>

        <div className="ln-ca" aria-busy={loading || undefined}>
          <div className="ln-ca-top">
            <div className="ln-ca-when">
              <span className="ln-ca-icon" aria-hidden="true"><Newspaper size={20} /></span>
              <div>
                <strong>{edition?.date ? dayLabel(edition.date) : 'Daily edition'}</strong>
                <span>
                  {edition
                    ? `${edition.items.length} ${edition.items.length === 1 ? 'story' : 'stories'}${quiz ? ` · ${quiz}-question quiz` : ''}`
                    : 'New every evening at 6 PM'}
                </span>
              </div>
            </div>
            <ul className="ln-ca-perks" aria-label="What each edition has">
              <li><Languages size={15} aria-hidden="true" /> English & తెలుగు</li>
              <li><Target size={15} aria-hidden="true" /> Daily quiz</li>
            </ul>
          </div>

          {loading && !edition ? (
            <div className="ln-ca-list" aria-hidden="true">
              {Array.from({ length: SHOWN }, (_, i) => <span key={i} className="ln-ca-skel" />)}
            </div>
          ) : stories.length ? (
            <ol className="ln-ca-list">
              {stories.map(story => {
                const cat = CATEGORY[story.category] ?? FALLBACK_CATEGORY;
                return (
                  <li key={story.id}>
                    <a className="ln-ca-story" data-tone={cat.tone} href={`/current-affairs/${edition?.date}#ca-${story.rank}`}>
                      <span className="ln-ca-cat-icon" aria-hidden="true"><cat.Icon size={17} /></span>
                      <span className="ln-ca-copy">
                        <span className="ln-ca-meta">
                          <span className="ln-ca-cat">{cat.en}</span>
                          {story.tags.map(tag => <span key={tag} className="ln-ca-tag">{tag}</span>)}
                        </span>
                        <span className="ln-ca-title">{plain(story.en.headline)}</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ol>
          ) : null}

          <div className="ln-ca-foot">
            <a className="ln-btn" href={pageHref}>
              {edition ? 'Read today’s current affairs' : 'Open current affairs'} <ArrowRight size={17} aria-hidden="true" />
            </a>
            <small>
              {more > 0 ? `${more} more ${more === 1 ? 'story' : 'stories'} inside. ` : ''}No sign-in needed to read.
            </small>
          </div>
        </div>
      </div>
    </section>
  );
}
