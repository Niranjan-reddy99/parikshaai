/** Shared types for ParikshaGPT Sprint (the /sprint page). */

export type Section = 'maths' | 'reasoning' | 'gk';

/** A typed-answer question (maths). Any of `accept` counts as right. */
export interface TypedItem {
  kind: 'typed';
  id: string;
  section: 'maths';
  topic: string;
  prompt: string;
  /** Shown as the correct answer. */
  answer: string;
  accept: string[];
}

/** A four-option question (reasoning and GK). */
export interface ChoiceItem {
  kind: 'choice';
  id: string;
  section: 'reasoning' | 'gk';
  topic: string;
  prompt: string;
  /** Optional second line shown large, e.g. a number series. */
  display?: string;
  options: string[];
  answerIndex: number;
  /** One-line "why", shown after answering. */
  explain?: string;
}

export type Item = TypedItem | ChoiceItem;

/** One round of a session: a timed maths round or a fixed set of choice questions. */
export type Round =
  | { type: 'timed'; label: string; seconds: number; items: TypedItem[] }
  | { type: 'set'; label: string; items: Item[] };

export type ModeKind = 'daily' | 'maths' | 'reasoning' | 'gk' | 'recall';

export interface Session {
  mode: ModeKind;
  /** Drill or topic key, e.g. 'squares', 'series', 'polity'. */
  key: string;
  title: string;
  rounds: Round[];
}

/** What happened to one question. */
export interface Outcome {
  item: Item;
  correct: boolean;
  /** Wrong tries before getting it right (typed) or 1 for a wrong choice. */
  mistakes: number;
  skipped: boolean;
  ms: number;
  points: number;
}

export interface RunResult {
  mode: ModeKind;
  key: string;
  title: string;
  date: string;
  score: number;
  outcomes: Outcome[];
  mathsCorrect: number;
  choiceCorrect: number;
  choiceTotal: number;
  accuracy: number;
  durationMs: number;
}
