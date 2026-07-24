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
