/**
 * Exam families: papers of one exam across years, papers and shifts, grouped on
 * one hub page (/papers/<slug>). Students search for the exam ("TSPSC Group 2
 * previous year question paper"), not for one paper, so each hub lists every
 * paper of that exam with links to the paper pages.
 *
 * A paper joins a family when its exam name matches the family's pattern. A hub
 * is written only when a family has at least MIN_FAMILY_PAPERS papers; a single
 * paper is already covered by its own page. Police SI papers are not listed
 * here: /police-si-pyq is their hub.
 */

export interface PaperFamily {
  slug: string;
  /** Exam name as students write it: "TSPSC Group 2". */
  name: string;
  /** Exam board, as parseExamName returns it. */
  commission: string;
  match: RegExp;
  /** One plain sentence about the exam, shown under the heading. */
  about: string;
}

export const MIN_FAMILY_PAPERS = 2;

const hub = (s: string) => `${s}-previous-year-question-papers`;

export const PAPER_FAMILIES: PaperFamily[] = [
  { slug: hub('tspsc-group-1'), name: 'TSPSC Group 1 Prelims', commission: 'TSPSC', match: /^TSPSC GROUP[- ]?(1|I) /i,
    about: 'The Group 1 preliminary test of the Telangana State Public Service Commission (now TGPSC).' },
  { slug: hub('tspsc-group-2'), name: 'TSPSC Group 2', commission: 'TSPSC', match: /^TSPSC GROUP[- ]?(2|II) /i,
    about: 'Group 2 services exam of the Telangana State Public Service Commission (now TGPSC), written in four papers.' },
  { slug: hub('tspsc-group-3'), name: 'TSPSC Group 3', commission: 'TSPSC', match: /^TSPSC GROUP[- ]?(3|III) /i,
    about: 'Group 3 services exam of the Telangana State Public Service Commission (now TGPSC), written in three papers.' },
  { slug: hub('tspsc-group-4'), name: 'TSPSC Group 4', commission: 'TSPSC', match: /^TSPSC GROUP[- ]?(4|IV) /i,
    about: 'Group 4 services exam of the Telangana State Public Service Commission (now TGPSC).' },
  { slug: hub('tspsc-aee'), name: 'TSPSC AEE', commission: 'TSPSC', match: /^TSPSC AEE /i,
    about: 'Assistant Executive Engineer exam of the Telangana State Public Service Commission (now TGPSC).' },
  { slug: hub('tspsc-extension-officer'), name: 'TSPSC Extension Officer', commission: 'TSPSC', match: /^TSPSC EXTENSION OFFICER/i,
    about: 'Extension Officer exam of the Telangana State Public Service Commission (now TGPSC).' },
  { slug: hub('appsc-group-1'), name: 'APPSC Group 1 Prelims', commission: 'APPSC', match: /^APPSC GROUP[- ]?(1|I) /i,
    about: 'The Group 1 preliminary (screening) test of the Andhra Pradesh Public Service Commission.' },
  { slug: hub('appsc-group-2'), name: 'APPSC Group 2', commission: 'APPSC', match: /^APPSC GROUP[- ]?(2|II) /i,
    about: 'Group 2 services exam of the Andhra Pradesh Public Service Commission: prelims and mains papers.' },
  { slug: hub('appsc-group-4'), name: 'APPSC Group 4', commission: 'APPSC', match: /^APPSC GROUP[- ]?(4|IV) /i,
    about: 'Group 4 services exam of the Andhra Pradesh Public Service Commission.' },
  { slug: hub('appsc-deputy-educational-officer'), name: 'APPSC Deputy Educational Officer', commission: 'APPSC', match: /^APPSC DEPUTY EDUCATIONAL OFFICER/i,
    about: 'Deputy Educational Officer (DEO) exam of the Andhra Pradesh Public Service Commission.' },
  { slug: hub('appsc-assistant-tribal-welfare-officer'), name: 'APPSC Assistant Tribal Welfare Officer', commission: 'APPSC', match: /^APPSC ASSISTANT TRIBAL WELFARE OFFICER/i,
    about: 'Assistant Tribal Welfare Officer (ATWO) exam of the Andhra Pradesh Public Service Commission.' },
  { slug: hub('appsc-endowments-officer-grade-3'), name: 'APPSC Endowments Officer Grade 3', commission: 'APPSC', match: /^APPSC EO GRADE[- ]?(3|III)/i,
    about: 'Executive Officer Grade 3 (Endowments) exam of the Andhra Pradesh Public Service Commission.' },
  { slug: hub('appsc-ntr-university-junior-assistant'), name: 'APPSC Junior Assistant (Dr. NTR University of Health Sciences)', commission: 'APPSC', match: /^APPSC JUNIOR ASSISTANT IN DR\.? NTR/i,
    about: 'Junior Assistant exam for Dr. NTR University of Health Sciences, conducted by the Andhra Pradesh Public Service Commission.' },
  { slug: hub('ap-high-court'), name: 'AP High Court', commission: 'AP', match: /^AP HIGH COURT/i,
    about: 'Recruitment exam of the High Court of Andhra Pradesh, held in several shifts.' },
  { slug: hub('ts-police-constable'), name: 'TS Police Constable', commission: 'TSLPRB', match: /^TSLPRB CONSTABLE/i,
    about: 'Police Constable prelims and mains of the Telangana State Level Police Recruitment Board (TSLPRB).' },
  { slug: hub('upsc-cse-prelims'), name: 'UPSC Civil Services Prelims', commission: 'UPSC', match: /^UPSC (CSE GS|PRELIMS GS)/i,
    about: 'General Studies Paper 1 of the UPSC Civil Services preliminary exam.' },
  { slug: hub('upsc-capf'), name: 'UPSC CAPF', commission: 'UPSC', match: /^UPSC CAPF/i,
    about: 'Central Armed Police Forces (Assistant Commandants) exam of the Union Public Service Commission.' },
  { slug: hub('upsc-cds'), name: 'UPSC CDS', commission: 'UPSC', match: /^UPSC CDS/i,
    about: 'Combined Defence Services exam of the Union Public Service Commission.' },
];

/** Police SI papers: their hub is the /police-si-pyq page. */
export const POLICE_SI_MATCH = /^(TSLPRB|APSLPRB) SI /i;
export const POLICE_SI_HUB = '/police-si-pyq';

export function familyOf(examName: string): PaperFamily | undefined {
  const name = examName.trim().replace(/\s+/g, ' ');
  return PAPER_FAMILIES.find(f => f.match.test(name));
}

/** Families with enough papers for a hub, each with its papers in the order given. */
export function groupFamilies<T extends { examName: string }>(papers: T[]): { family: PaperFamily; papers: T[] }[] {
  const out: { family: PaperFamily; papers: T[] }[] = [];
  for (const family of PAPER_FAMILIES) {
    const list = papers.filter(p => familyOf(p.examName) === family);
    if (list.length >= MIN_FAMILY_PAPERS) out.push({ family, papers: list });
  }
  return out;
}
