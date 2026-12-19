import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPaperIntent, paperTitle, parseExamDetailPath, peekPaperIntent,
  rememberPaperIntent, safeFromPath, takePaperIntent,
} from './paperIntent';

const PATH = '/exam-detail/TSLPRB/TSLPRB%20Constable%20Prelims/2022/Constable%20Prelims';

describe('paperIntent', () => {
  beforeEach(() => { localStorage.clear(); });

  it('reads a full exam-detail address and its way back', () => {
    expect(parseExamDetailPath(PATH, '?from=/papers/tslprb-constable-prelims-2022')).toEqual({
      commission: 'TSLPRB', examName: 'TSLPRB Constable Prelims', year: 2022,
      examType: 'Constable Prelims', from: '/papers/tslprb-constable-prelims-2022',
    });
  });

  it('rejects addresses that are not a paper', () => {
    expect(parseExamDetailPath('/commission/TSLPRB')).toBeNull();
    expect(parseExamDetailPath('/exam-detail/TSLPRB')).toBeNull();
    expect(parseExamDetailPath('/exam-detail/TSLPRB/X/notayear/Y')).toBeNull();
  });

  it('accepts only our own public pages as the way back', () => {
    expect(safeFromPath('/papers/appsc-group-2-prelims-2023')).toBe('/papers/appsc-group-2-prelims-2023');
    expect(safeFromPath('/police-si-pyq')).toBe('/police-si-pyq');
    expect(safeFromPath('https://evil.example/papers/x')).toBeNull();
    expect(safeFromPath('//evil.example')).toBeNull();
    expect(safeFromPath('/papers/../admin')).toBeNull();
  });

  it('keeps the paper until it is taken, then forgets it', () => {
    const intent = parseExamDetailPath(PATH, '')!;
    rememberPaperIntent(intent, 1_000);
    expect(peekPaperIntent(2_000)?.examName).toBe('TSLPRB Constable Prelims');
    expect(takePaperIntent(2_000)?.year).toBe(2022);
    expect(peekPaperIntent(2_000)).toBeNull();
  });

  it('drops an old or broken wish', () => {
    rememberPaperIntent(parseExamDetailPath(PATH, '')!, 0);
    expect(peekPaperIntent(31 * 60 * 1000)).toBeNull();
    localStorage.setItem('pg_paper_intent_v1', '{bad json');
    expect(peekPaperIntent()).toBeNull();
    clearPaperIntent();
  });

  it('writes a readable paper title', () => {
    expect(paperTitle({ examName: 'TSLPRB Constable Prelims', year: 2022 })).toBe('TSLPRB Constable Prelims 2022');
    expect(paperTitle({ examName: 'TSPSC GROUP 1 PRELIMS', year: 2025 })).toBe('TSPSC Group 1 Prelims 2025');
  });
});

describe('topic intent', () => {
  beforeEach(() => localStorage.clear());

  it('reads a /practice-topic address and keeps only our own topic pages as a way back', async () => {
    const { parseTopicPath } = await import('./paperIntent');
    expect(parseTopicPath('/practice-topic', '?subject=History&topic=Telangana%20Movement&from=%2Fquestions%2Fhistory%2Ftelangana-movement'))
      .toEqual({ subject: 'History', topic: 'Telangana Movement', from: '/questions/history/telangana-movement', total: null, free: null });
    expect(parseTopicPath('/practice-topic', '?subject=History&topic=X&total=276&free=20'))
      .toMatchObject({ total: 276, free: 20 });
    expect(parseTopicPath('/practice-topic', '?subject=History&topic=X&total=-3&free=abc'))
      .toMatchObject({ total: null, free: null });
    expect(parseTopicPath('/practice-topic', '?subject=History&topic=X&from=https://evil.example')?.from).toBeNull();
    expect(parseTopicPath('/practice-topic', '?subject=History')).toBeNull();
    expect(parseTopicPath('/practice', '?subject=History&topic=X')).toBeNull();
  });

  it('remembers a topic for half an hour and forgets it once taken', async () => {
    const { rememberTopicIntent, peekTopicIntent, takeTopicIntent } = await import('./paperIntent');
    rememberTopicIntent({ subject: 'Polity', topic: 'Judiciary', from: null }, 1_000);
    expect(peekTopicIntent(2_000)?.topic).toBe('Judiciary');
    expect(takeTopicIntent(2_000)?.subject).toBe('Polity');
    expect(peekTopicIntent(2_000)).toBeNull();
    rememberTopicIntent({ subject: 'Polity', topic: 'Judiciary', from: null }, 1_000);
    expect(peekTopicIntent(1_000 + 31 * 60 * 1000)).toBeNull();
    rememberTopicIntent({ subject: 'History', topic: 'Telangana Movement', from: null, total: 276, free: 20 }, 1_000);
    expect(takeTopicIntent(2_000)).toMatchObject({ total: 276, free: 20 });
  });
});
