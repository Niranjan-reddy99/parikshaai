export interface StudyPlan { day: string; read: boolean; reviewed: boolean; nextTopic: string; }
export const planKey = (uid: string) => `pariksha_study_plan_v1_${uid}`;
export function readStudyPlan(uid: string, day: string): StudyPlan {
  const fallback = { day, read: false, reviewed: false, nextTopic: '' };
  try {
    const saved = JSON.parse(localStorage.getItem(planKey(uid)) || 'null');
    if (!saved || typeof saved !== 'object') return fallback;
    return { ...fallback, nextTopic: typeof saved.nextTopic === 'string' ? saved.nextTopic : '',
      read: saved.day === day && saved.read === true, reviewed: saved.day === day && saved.reviewed === true };
  } catch { return fallback; }
}
export function saveStudyPlan(uid: string, plan: StudyPlan): boolean {
  try { localStorage.setItem(planKey(uid), JSON.stringify(plan)); return true; }
  catch { return false; }
}
export function readStudyPreference(uid: string, name: string, fallback: string): string {
  try { return localStorage.getItem(`pyq_${name}_${uid}`) || fallback; } catch { return fallback; }
}
