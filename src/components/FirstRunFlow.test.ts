import { describe, it, expect } from 'vitest';
import { buildBoardOptions } from './FirstRunFlow';

describe('buildBoardOptions', () => {
  it('puts AP and Telangana boards first, uses friendly names and skips empty boards', () => {
    const boards = buildBoardOptions([
      { commission: 'UPSC', full_name: 'Civil Services', questions: 948, years: 4, papers: 7, logo: '/u.png' },
      { commission: 'AP', full_name: 'AP Govt', questions: 1021, years: 1, papers: 13, logo: null },
      { commission: 'TSLPRB', full_name: 'TS Police', questions: 2568, years: 4, papers: 6, logo: '/t.png' },
      { commission: 'APPSC', full_name: 'Andhra Pradesh', questions: 3476, years: 5, papers: 22, logo: '/a.png' },
      { commission: 'SSC', full_name: 'Staff Selection', questions: 0, years: 0, papers: 0, logo: null },
      { commission: 'XYZ', full_name: 'Some Board', questions: 10, years: 1, papers: 1, logo: null },
    ], []);
    expect(boards.map((b) => b.commission)).toEqual(['APPSC', 'TSLPRB', 'UPSC', 'AP', 'XYZ']);
    expect(boards[1]).toMatchObject({ title: 'Telangana Police', questions: 2568 });
    expect(boards[4]).toMatchObject({ title: 'XYZ', detail: 'Some Board' });
  });

  it('falls back to the commission list while the catalog is still loading', () => {
    expect(buildBoardOptions(null, ['UPSC', 'TSPSC']).map((b) => b.title)).toEqual(['TSPSC / TGPSC', 'UPSC']);
  });
});
