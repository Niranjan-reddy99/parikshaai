import { useCallback, useEffect, useState } from 'react';
import { type View } from '../types';
import { slugFromPath } from '../lib/testSeries';
import { TestList } from './testSeries/TestList';
import { TestDetailScreen } from './testSeries/TestDetailScreen';
import { ExamScreen } from './testSeries/ExamScreen';
import { ResultScreen } from './testSeries/ResultScreen';
import '../styles/play/test-series.css';

/* Test Series: free ranked open mocks for APPSC Group 1 and Group 2 (plan in
   docs/test-series-plan.md). Addresses: /test-series (the tabs) and
   /test-series/<slug> (one test: details, the exam itself, then the result).
   The list and test pages are open to signed-out visitors; registering,
   writing and results need sign-in. */

type Mode = 'detail' | 'exam' | 'result';

interface Props {
  signedIn: boolean;
  onSignIn: () => void;
  setView?: (view: View) => void;
}

function readSlug(): string | null {
  return typeof window === 'undefined' ? null : slugFromPath(window.location.pathname);
}

export function TestSeriesView({ signedIn, onSignIn, setView }: Props) {
  const [slug, setSlug] = useState<string | null>(readSlug);
  const [mode, setMode] = useState<Mode>('detail');

  useEffect(() => {
    const onPop = () => { setSlug(readSlug()); setMode('detail'); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [slug, mode]);

  const openTest = useCallback((next: string, nextMode: Mode = 'detail') => {
    const path = `/test-series/${next}`;
    if (window.location.pathname !== path) window.history.pushState({ view: 'test-series' }, '', path);
    setSlug(next);
    setMode(nextMode);
  }, []);

  const backToList = useCallback(() => {
    if (window.location.pathname !== '/test-series') window.history.pushState({ view: 'test-series' }, '', '/test-series');
    setSlug(null);
    setMode('detail');
  }, []);

  if (!slug) {
    return <TestList signedIn={signedIn} onOpen={openTest} onBack={setView ? () => setView('home') : undefined} />;
  }
  if (mode === 'exam' && signedIn) {
    return (
      <ExamScreen
        slug={slug}
        onExit={() => setMode('detail')}
        onSubmitted={(practice) => setMode(practice ? 'result' : 'detail')}
      />
    );
  }
  if (mode === 'result' && signedIn) {
    return (
      <ResultScreen slug={slug} onBack={() => setMode('detail')} />
    );
  }
  return (
    <TestDetailScreen
      slug={slug}
      signedIn={signedIn}
      onSignIn={onSignIn}
      onBack={backToList}
      onStart={() => setMode('exam')}
      onResult={() => setMode('result')}
    />
  );
}

export default TestSeriesView;
