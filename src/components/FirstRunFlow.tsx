import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, Eye, FileCheck2 } from 'lucide-react';
import type { CatalogCommissionSummary } from '../types';
import { Chiluka } from './mascot/Chiluka';
import './first-run.css';

/**
 * First screen for a brand-new student: pick the exam board in one tap, then
 * start a 10-question quick test from that board's real papers. Replaces the old
 * marketing slides, which never asked what the student was preparing for.
 */

export const QUICK_TEST_SIZE = 10;

const BOARD_ORDER = ['APPSC', 'TSPSC', 'TSLPRB', 'APSLPRB', 'UPSC', 'AP'];

const BOARD_COPY: Record<string, { title: string; detail: string }> = {
  APPSC: { title: 'APPSC', detail: 'Andhra Pradesh PSC · Group 1, Group 2, FSO and more' },
  TSPSC: { title: 'TSPSC / TGPSC', detail: 'Telangana PSC · Group 1, Group 2, AEE and more' },
  TSLPRB: { title: 'Telangana Police', detail: 'TSLPRB · SI and Constable' },
  APSLPRB: { title: 'AP Police', detail: 'APSLPRB · SI and Constable' },
  UPSC: { title: 'UPSC', detail: 'Civil Services Prelims and more' },
  AP: { title: 'Other AP Govt exams', detail: 'Department and university recruitment papers' },
};

export interface FirstRunBoard {
  commission: string;
  title: string;
  detail: string;
  questions: number | null;
  logo: string | null;
}

/** Board options in a fixed, audience-first order (AP/TS first), with friendly names. */
export function buildBoardOptions(
  catalog: CatalogCommissionSummary[] | null | undefined,
  fallbackCommissions: string[],
): FirstRunBoard[] {
  const source: { commission: string; full_name?: string; questions?: number; logo?: string | null }[] =
    catalog && catalog.length > 0
      ? catalog
      : fallbackCommissions.map((commission) => ({ commission }));
  const rank = (c: string) => {
    const i = BOARD_ORDER.indexOf(c.toUpperCase());
    return i === -1 ? BOARD_ORDER.length : i;
  };
  return source
    .filter((entry) => entry.commission && (entry.questions === undefined || entry.questions > 0))
    .map((entry) => {
      const key = entry.commission.toUpperCase();
      const copy = BOARD_COPY[key];
      return {
        commission: entry.commission,
        title: copy?.title ?? entry.commission,
        detail: copy?.detail ?? entry.full_name ?? '',
        questions: typeof entry.questions === 'number' ? entry.questions : null,
        logo: entry.logo ?? null,
      };
    })
    .sort((a, b) => rank(a.commission) - rank(b.commission) || a.commission.localeCompare(b.commission));
}

interface FirstRunFlowProps {
  firstName: string;
  catalog: CatalogCommissionSummary[] | null | undefined;
  fallbackCommissions: string[];
  initialCommission?: string | null;
  onChooseBoard: (commission: string) => void;
  onStartQuickTest: (commission: string) => void;
  onExplore: () => void;
}

export function FirstRunFlow({
  firstName,
  catalog,
  fallbackCommissions,
  initialCommission,
  onChooseBoard,
  onStartQuickTest,
  onExplore,
}: FirstRunFlowProps) {
  const boards = useMemo(() => buildBoardOptions(catalog, fallbackCommissions), [catalog, fallbackCommissions]);
  const [chosen, setChosen] = useState<string | null>(initialCommission ?? null);
  const [step, setStep] = useState<'board' | 'intro'>('board');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const chosenBoard = boards.find((b) => b.commission === chosen) ?? null;

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  // Stop the page behind from scrolling while this full-screen step is open.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  const pickBoard = (commission: string) => {
    setChosen(commission);
    onChooseBoard(commission);
    setStep('intro');
  };

  return (
    <div className="first-run" role="dialog" aria-modal="true" aria-labelledby="first-run-title">
      <div className="first-run-inner">
        <header className="first-run-header">
          <div className="first-run-brand">
            <img src="/pwa-192x192.png" alt="" width={32} height={32} />
            <span>Pariksha<b>GPT</b></span>
          </div>
          <button type="button" className="first-run-skip" onClick={onExplore}>
            Skip
          </button>
        </header>

        {step === 'board' ? (
          <main className="first-run-main">
            <div className="first-run-hello">
              <Chiluka mood="wave" size={76} />
              <div>
                <p className="first-run-step">Step 1 of 2</p>
                <p className="first-run-eyebrow">Welcome, {firstName}!</p>
              </div>
            </div>
            <h1 id="first-run-title" ref={headingRef} tabIndex={-1}>
              Which exam are you preparing for?
            </h1>
            <p className="first-run-lead">
              We'll set up your practice around its real previous-year papers. You can change this any time.
            </p>

            {boards.length === 0 ? (
              <div className="first-run-loading" role="status">Loading exams…</div>
            ) : (
              <div className="first-run-boards" role="list">
                {boards.map((board) => {
                  const isChosen = board.commission === chosen;
                  return (
                    <button
                      key={board.commission}
                      type="button"
                      role="listitem"
                      className={`first-run-board${isChosen ? ' is-chosen' : ''}`}
                      aria-pressed={isChosen}
                      onClick={() => pickBoard(board.commission)}
                    >
                      <span className="first-run-board-logo" aria-hidden="true">
                        {board.logo
                          ? <img src={board.logo} alt="" width={40} height={40} loading="lazy" />
                          : <span>{board.commission.slice(0, 2)}</span>}
                      </span>
                      <span className="first-run-board-text">
                        <strong>{board.title}</strong>
                        <span>{board.detail}</span>
                        {board.questions !== null && (
                          <span className="first-run-board-count">
                            {board.questions.toLocaleString('en-IN')} official questions
                          </span>
                        )}
                      </span>
                      {isChosen
                        ? <Check className="first-run-board-arrow" size={20} aria-hidden="true" />
                        : <ArrowRight className="first-run-board-arrow" size={20} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </main>
        ) : (
          <main className="first-run-main">
            <button type="button" className="first-run-back" onClick={() => setStep('board')}>
              <ArrowLeft size={16} aria-hidden="true" /> Change exam
            </button>
            <div className="first-run-hello">
              <Chiluka mood="cheer" size={76} />
              <div>
                <p className="first-run-step">Step 2 of 2</p>
                <p className="first-run-eyebrow">{chosenBoard?.title ?? chosen}</p>
              </div>
            </div>
            <h1 id="first-run-title" ref={headingRef} tabIndex={-1}>
              Let's find your starting point
            </h1>
            <p className="first-run-lead">
              Try {QUICK_TEST_SIZE} real questions from official {chosenBoard?.title ?? chosen} papers. At the end
              you'll see which subjects you're strong in and where to focus first.
            </p>

            <ul className="first-run-facts">
              <li><FileCheck2 size={18} aria-hidden="true" /> {QUICK_TEST_SIZE} questions from Polity, History, Economy and more</li>
              <li><Clock size={18} aria-hidden="true" /> About 8 minutes, no timer</li>
              <li><Eye size={18} aria-hidden="true" /> See the right answer after each one</li>
            </ul>

            <div className="first-run-actions">
              <button
                type="button"
                className="first-run-primary"
                onClick={() => chosen && onStartQuickTest(chosen)}
                disabled={!chosen}
              >
                Start quick test <ArrowRight size={18} aria-hidden="true" />
              </button>
              <button type="button" className="first-run-secondary" onClick={onExplore}>
                I'll explore first
              </button>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
