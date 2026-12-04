import { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar } from '../components/avatar/Avatar';
import { claimDaily, currentUser, fetchBoard, signIn, submitDaily, track, type Board, type SignedInUser } from './api';
import {
  dailySession, emojiGrid, gkSession, mathsSession, reasoningSession, recallSession, shareText, summarise,
} from './engine';
import { Home } from './Home';
import { Play } from './Play';
import { BoardCard, Result } from './Result';
import { istDate } from './rng';
import {
  countPlayed, deviceId, dueRecall, markGkSeen, nextRecallDue, readBests, readDaily, readTheme, recentlySeenGk,
  recordBest, saveDaily, saveTheme, toDailyRecord, updateRecall, type DailyRecord, type Theme,
} from './storage';
import type { Outcome, RunResult, Session } from './types';

type Screen =
  | { name: 'home' }
  | { name: 'play'; session: Session }
  | { name: 'result'; result: RunResult; previousBest: number; replay: () => Session }
  | { name: 'board' };

const SHARE_URL = 'https://parikshagpt.in/sprint';
const APP_URL = '/';
const RECALL_SESSION_SIZE = 12;

export function SprintApp() {
  const today = useMemo(() => istDate(), []);
  const device = useMemo(() => deviceId(), []);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [theme, setTheme] = useState<Theme>(() => readTheme() ?? 'light');
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [daily, setDaily] = useState<DailyRecord | null>(() => readDaily(today));
  const [board, setBoard] = useState<Board | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [bests, setBests] = useState(() => readBests());
  const [due, setDue] = useState(() => dueRecall().length);
  const [nextDue, setNextDue] = useState(() => nextRecallDue());
  const [toast, setToast] = useState('');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b1120' : '#f4f6fb');
  }, [theme]);

  const loadBoard = useCallback(async (token?: string) => {
    setBoardLoading(true);
    const b = await fetchBoard(today, device, token);
    setBoard(b);
    setBoardLoading(false);
    return b;
  }, [today, device]);

  // First load: who is signed in, and make sure today's score reached the server
  // (and carries their name if they signed in after playing as a guest).
  useEffect(() => {
    track('sprint_opened', { has_daily: Boolean(readDaily(today)) });
    let cancelled = false;
    void (async () => {
      const u = await currentUser();
      if (cancelled) return;
      setUser(u);
      const record = readDaily(today);
      if (record) {
        if (!record.submitted) {
          const ok = await submitDaily(record, device, u?.token, u?.avatarId);
          if (ok) saveDaily({ ...record, submitted: true });
        } else if (u) {
          await claimDaily(today, device, u.token, u.avatarId);
        }
      }
      if (!cancelled) await loadBoard(u?.token);
    })();
    return () => { cancelled = true; };
  }, [today, device, loadBoard]);

  // The phone's back button leaves a game or result instead of the page.
  useEffect(() => {
    const onPop = () => setScreen({ name: 'home' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = (next: Screen) => {
    if (next.name !== 'home' && screen.name === 'home') window.history.pushState({ sprint: next.name }, '');
    setScreen(next);
    window.scrollTo(0, 0);
  };

  const goHome = () => {
    if (window.history.state?.sprint) window.history.back();
    setScreen({ name: 'home' });
    setBests(readBests());
    setDue(dueRecall().length);
    setNextDue(nextRecallDue());
    window.scrollTo(0, 0);
  };

  const showToast = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(''), 2600);
  };

  const start = (make: () => Session) => {
    const session = make();
    track('sprint_started', { mode: session.mode, key: session.key });
    go({ name: 'play', session });
    // Replays build a fresh set, not the same questions again.
    return session;
  };

  const startDaily = () => {
    if (readDaily(today)) { go({ name: 'board' }); return; }
    start(() => dailySession(today));
  };

  const finish = (session: Session, outcomes: Outcome[], replay: () => Session) => {
    const durationMs = outcomes.reduce((n, o) => n + o.ms, 0);
    const result = summarise(session, outcomes, durationMs);
    updateRecall(outcomes.map((o) => ({ item: o.item, correct: o.correct })));
    const gkIds = outcomes.filter((o) => o.item.section === 'gk').map((o) => o.item.id);
    if (gkIds.length) markGkSeen(gkIds);
    const previousBest = recordBest(session.mode, session.key, result.score);
    countPlayed();
    track('sprint_completed', {
      mode: session.mode, key: session.key, score: result.score, accuracy: result.accuracy,
      maths_correct: result.mathsCorrect, choice_correct: result.choiceCorrect, signed_in: Boolean(user),
    });

    if (session.mode === 'daily') {
      const record = toDailyRecord(result, emojiGrid(outcomes));
      saveDaily(record);
      setDaily(record);
      setBoard(null);
      setBoardLoading(true);
      void submitDaily(record, device, user?.token, user?.avatarId).then(async (ok) => {
        if (ok) saveDaily({ ...record, submitted: true });
        await loadBoard(user?.token);
      });
    }
    setScreen({ name: 'result', result, previousBest, replay });
    window.scrollTo(0, 0);
  };

  const share = async (result?: RunResult) => {
    const text = result
      ? shareText(result, SHARE_URL)
      : daily
        ? shareText({
          mode: 'daily', key: today, title: "Today's Challenge", date: daily.date, score: daily.score,
          outcomes: [], mathsCorrect: daily.mathsCorrect, choiceCorrect: daily.choiceCorrect,
          choiceTotal: daily.choiceTotal, accuracy: daily.accuracy, durationMs: daily.durationMs,
        }, SHARE_URL, daily.grid)
        : `ParikshaGPT Sprint: maths, reasoning and GK in 3 minutes. ${SHARE_URL}`;
    track('sprint_shared', { mode: result?.mode ?? 'daily' });
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        // The student closed the share sheet: nothing more to do.
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const doSignIn = () => {
    track('sprint_signin_clicked', { screen: screen.name });
    void signIn().catch(() => showToast("Sign-in didn't start. Please try again."));
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  };

  return (
    <div className="sp-app">
      {screen.name !== 'play' && (
        <header className="sp-header">
          <a className="sp-logo" href={APP_URL} aria-label="ParikshaGPT home">
            <img src="/pwa-192x192.png" alt="" width="32" height="32" aria-hidden="true" />
            <span>Pariksha<b>GPT</b></span>
          </a>
          <div className="sp-header-actions">
            <button type="button" className="sp-icon-btn sp-theme-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
              <span key={theme} aria-hidden="true">{theme === 'dark' ? '☀️' : '🌙'}</span>
            </button>
            {user ? (
              <a className="sp-me pg-avatar-hello" href="/" title={`${user.name} · open ParikshaGPT`}>
                <Avatar src={user.photo} name={user.name} size={32} motion="idle" />
                <span>{user.name.split(' ')[0]}</span>
              </a>
            ) : (
              <button type="button" className="sp-signin" onClick={doSignIn}>Sign in</button>
            )}
          </div>
        </header>
      )}

      {screen.name === 'home' && (
        <Home
          today={today}
          daily={daily}
          players={board?.players ?? null}
          faces={board?.top ?? []}
          me={user ? { name: user.name, photo: user.photo } : null}
          bests={bests}
          dueCount={due}
          nextDue={nextDue}
          onDaily={startDaily}
          onBoard={() => go({ name: 'board' })}
          onShareDaily={() => void share()}
          onMaths={(d) => start(() => mathsSession(d))}
          onReasoning={(k) => start(() => reasoningSession(k))}
          onGk={(c) => start(() => gkSession(c, recentlySeenGk()))}
          onRecall={() => {
            const items = dueRecall().slice(0, RECALL_SESSION_SIZE).map((e) => e.item);
            if (items.length) start(() => recallSession(items));
          }}
        />
      )}

      {screen.name === 'play' && (
        <Play
          key={`${screen.session.mode}:${screen.session.key}:${screen.session.rounds[0]?.items[0]?.id ?? ''}`}
          session={screen.session}
          onExit={goHome}
          onFinish={(outcomes) => {
            const s = screen.session;
            const replay = s.mode === 'maths' ? () => mathsSession(s.key as never)
              : s.mode === 'reasoning' ? () => reasoningSession(s.key as never)
                : s.mode === 'gk' ? () => gkSession(s.key as never, recentlySeenGk())
                  : () => recallSession(dueRecall().slice(0, RECALL_SESSION_SIZE).map((e) => e.item));
            finish(s, outcomes, replay);
          }}
        />
      )}

      {screen.name === 'result' && (
        <Result
          result={screen.result}
          previousBest={screen.previousBest}
          board={board}
          boardLoading={boardLoading}
          signedIn={Boolean(user)}
          me={user ? { name: user.name, photo: user.photo } : null}
          onShare={() => void share(screen.result)}
          onSignIn={doSignIn}
          onPlayAgain={() => {
            const next = screen.replay();
            if (next.rounds.every((r) => r.items.length === 0)) { goHome(); return; }
            track('sprint_started', { mode: next.mode, key: next.key, replay: true });
            setScreen({ name: 'play', session: next });
          }}
          onHome={goHome}
        />
      )}

      {screen.name === 'board' && (
        <main>
          <BoardCard board={board} loading={boardLoading} signedIn={Boolean(user)} me={user ? { name: user.name, photo: user.photo } : null} />
          <div className="sp-stack" style={{ marginTop: 12 }}>
            <button type="button" className="sp-btn sp-btn-wa" onClick={() => void share()}>Share your score</button>
            {!user && <button type="button" className="sp-btn sp-btn-outline" onClick={doSignIn}>Sign in to put your name on the leaderboard</button>}
            <button type="button" className="sp-btn sp-btn-ghost" onClick={goHome}>Back to Sprint home</button>
          </div>
        </main>
      )}

      {screen.name !== 'play' && (
        <footer className="sp-footer">
          Free practice for APPSC, TSPSC, Police and UPSC aspirants.<br />
          <a href="/">Practise real previous-year questions on ParikshaGPT →</a>
        </footer>
      )}

      {toast && <div className="sp-toast" role="status">{toast}</div>}
    </div>
  );
}
