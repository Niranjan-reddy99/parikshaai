export function getCommissionEmblemSrc(commission: string): string | null {
  const key = (commission || '').toUpperCase();
  if (key.includes('UPSC')) return '/assets/commission-emblems/upsc.png';
  if (key.includes('APPSC')) return '/assets/commission-emblems/appsc.png';
  if (key.includes('TSPSC')) return '/assets/commission-emblems/tspsc.jpg';
  if (key.includes('TSLPRB')) return '/assets/commission-emblems/tslprb.png';
  if (key.includes('APSLPRB')) return '/assets/commission-emblems/apslprb.png';
  return null;
}

export function getCommissionMark(commission: string): string {
  const key = (commission || '').toUpperCase();
  if (key.includes('UPSC')) return 'UPSC';
  if (key.includes('APPSC')) return 'APPSC';
  if (key.includes('TSPSC')) return 'TSPSC';
  if (key.includes('TSLPRB')) return 'TSLPRB';
  if (key.includes('APSLPRB')) return 'APSLPRB';
  if (key.includes('APHC')) return 'APHC';
  if (key.includes('TSHC')) return 'TSHC';
  if (key.includes('SSC')) return 'SSC';
  if (key.includes('IBPS')) return 'IBPS';
  if (key.includes('RRB')) return 'RRB';
  if (key === 'AP') return 'AP';
  if (key === 'TS') return 'TS';
  return key.slice(0, 6) || 'EXAM';
}

export function getSubjectEmoji(subject: string): string {
  const key = (subject || '').toLowerCase();
  if (key.includes('art') || key.includes('culture')) return '🎨';
  if (key.includes('history')) return '📜';
  if (key.includes('polity') || key.includes('governance') || key.includes('constitution')) return '🏛️';
  if (key.includes('geography')) return '🌍';
  if (key.includes('economy') || key.includes('economic') || key.includes('finance')) return '💰';
  if (key.includes('science') || key.includes('tech')) return '🔬';
  if (key.includes('environment') || key.includes('ecology')) return '🌿';
  if (key.includes('current') || key.includes('affairs') || key.includes('news')) return '📰';
  if (key.includes('csat') || key.includes('aptitude') || key.includes('reasoning')) return '🧮';
  if (key.includes('english') || key.includes('language')) return '📖';
  if (key.includes('awareness') || key.includes('general')) return '🧠';
  return '📚';
}
