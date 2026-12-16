// Exam pages linked from the footer of the landing pages, so Google reaches them from
// the pages it visits most. Each address is an exam hub written by
// scripts/generate-paper-pages.ts (families in scripts/paper-families.ts); a hub
// exists only while its exam has two or more papers. scripts/paper-families.test.ts
// checks each one is a known family.
export const FOOTER_HUBS: { label: string; href: string }[] = [
  { label: 'TS SI & AP SI', href: '/police-si-pyq' },
  { label: 'TSPSC Group 1', href: '/papers/tspsc-group-1-previous-year-question-papers' },
  { label: 'TSPSC Group 2', href: '/papers/tspsc-group-2-previous-year-question-papers' },
  { label: 'TSPSC Group 3', href: '/papers/tspsc-group-3-previous-year-question-papers' },
  { label: 'APPSC Group 1', href: '/papers/appsc-group-1-previous-year-question-papers' },
  { label: 'APPSC Group 2', href: '/papers/appsc-group-2-previous-year-question-papers' },
  { label: 'AP High Court', href: '/papers/ap-high-court-previous-year-question-papers' },
  { label: 'TS Constable', href: '/papers/ts-police-constable-previous-year-question-papers' },
];
