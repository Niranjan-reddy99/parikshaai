import { isAcceptedAnswer, isDeletedQuestion } from '../../lib/questionAnswers';
import { type Question } from '../../types';

export type TopicRow = {
  topic: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
};

export type SubjectRow = {
  subject: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  topics: TopicRow[];
};

export type ReviewFilter = 'all' | 'wrong' | 'skipped' | 'correct';
export type ReviewOutcome = 'correct' | 'wrong' | 'skipped' | 'deleted';

/** How one answered question ended up. Shared by the filter chips and the cards. */
export function reviewOutcome(question: Question, selected: string | undefined): ReviewOutcome {
  if (isDeletedQuestion(question)) return 'deleted';
  if (!selected) return 'skipped';
  return isAcceptedAnswer(question, selected) ? 'correct' : 'wrong';
}
