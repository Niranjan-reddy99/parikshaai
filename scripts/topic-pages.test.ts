import { describe, expect, it } from 'vitest';
import { boardsText, renderTopicPage, toTopics, topicPracticeHref, topicTitle, yearsSpan } from './generate-topic-pages';

const sample = (n: number, exam = 'TSPSC GROUP 1 PRELIMS', year = 2023) => ({
  question_number: n,
  subject: 'History',
  topic: 'Telangana Movement',
  question_text: `Which committee was set up in ${2009 + n}? <script>`,
  options: { A: 'Srikrishna', B: 'Wanchoo', C: 'Bhargava', D: 'Girglani' },
  answer: 'A',
  explanation: '📌 **Core Concept:** It was the Srikrishna Committee.',
  unofficial: false,
  exam_name: exam,
  exam_year: year,
});

const apiTopic = {
  subject: 'History',
  topic: 'Telangana Movement',
  total: 276,
  first_year: 2016,
  last_year: 2025,
  papers: [
    { exam_name: 'TSPSC GROUP 1 PRELIMS', exam_year: 2023, count: 30 },
    { exam_name: 'APPSC GROUP 2 PRELIMS', exam_year: 2024, count: 5 },
  ],
  subtopics: [{ name: '1969 Agitation', count: 49 }],
  formats: { statement: 50, howMany: 10, match: 5, assertion: 5, direct: 206 },
  samples: [sample(1), sample(2, 'APPSC GROUP 2 PRELIMS', 2024), { bad: true }],
};

describe('topic pages', () => {
  it('turns the API data into pages and drops broken samples', () => {
    const [t] = toTopics([apiTopic], slug => slug === 'tspsc-group-1-prelims-2023');
    expect(t.path).toBe('/questions/history/telangana-movement');
    expect(t.samples).toHaveLength(2);
    expect(t.boards).toEqual(['TSPSC', 'APPSC']);
    expect(t.papers[0].href).toBe('/papers/tspsc-group-1-prelims-2023');
    expect(t.papers[1].href).toBeNull();
    expect(t.statementLike).toBe(70);
  });

  it('skips topics with no usable sample, bad shapes and repeated addresses', () => {
    expect(toTopics(null, () => false)).toEqual([]);
    expect(toTopics([{ ...apiTopic, samples: [] }], () => false)).toEqual([]);
    expect(toTopics([apiTopic, apiTopic], () => false)).toHaveLength(1);
  });

  it('writes plain titles and year spans', () => {
    const [t] = toTopics([apiTopic], () => false);
    expect(topicTitle(t)).toBe('Telangana Movement MCQs with Answers: 276 Previous Year Questions (TSPSC/TGPSC and APPSC)');
    expect(yearsSpan(2016, 2025)).toBe('2016–2025');
    expect(yearsSpan(2020, 2020)).toBe('2020');
    expect(yearsSpan(null, 2020)).toBe('');
    expect(boardsText(['APPSC'])).toBe('APPSC');
  });

  it('renders an escaped page with breadcrumbs, FAQ and quiz data', () => {
    const topics = toTopics([apiTopic], () => false);
    const html = renderTopicPage(topics[0], topics);
    expect(html).toContain('<link rel="canonical" href="https://parikshagpt.in/questions/history/telangana-movement" />');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('2010? <script>');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain('"@type":"Quiz"');
    expect(html).toContain('Asked in TSPSC Group 1 Prelims 2023, Q1');
    expect(html).toContain('The 2 questions on this page are free. All 276, topic-wise with explanations, come with Premium');
    expect(html).toContain('Get all 276 questions');
    expect(html).toContain('href="/practice-topic?subject=History&amp;topic=Telangana+Movement&amp;from=%2Fquestions%2Fhistory%2Ftelangana-movement&amp;total=276&amp;free=2"');
  });

  it('links Practise to the topic inside the app', () => {
    const [t] = toTopics([apiTopic], () => false);
    expect(topicPracticeHref(t)).toBe('/practice-topic?subject=History&topic=Telangana+Movement&from=%2Fquestions%2Fhistory%2Ftelangana-movement&total=276');
    expect(topicPracticeHref(t, 20)).toBe('/practice-topic?subject=History&topic=Telangana+Movement&from=%2Fquestions%2Fhistory%2Ftelangana-movement&total=276&free=20');
  });
});
