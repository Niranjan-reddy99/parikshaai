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
  if (key.includes('agricultur')) return '🌾';
  if (key.includes('education') || key.includes('pedagogy')) return '🎓';
  if (key.includes('art') || key.includes('culture')) return '🎨';
  if (key.includes('history')) return '📜';
  if (key.includes('polity') || key.includes('governance') || key.includes('constitution')) return '🏛️';
  if (key.includes('geography')) return '🌍';
  if (key.includes('economy') || key.includes('economic') || key.includes('finance')) return '💰';
  if (key.includes('science') || key.includes('tech')) return '🔬';
  if (key.includes('computer') || key.includes('digital') || key.includes('it ')) return '💻';
  if (key.includes('biology') || key.includes('life science')) return '🧬';
  if (key.includes('physics')) return '⚛️';
  if (key.includes('chemistry')) return '🧪';
  if (key.includes('environment') || key.includes('ecology')) return '🌿';
  if (key.includes('current') || key.includes('affairs') || key.includes('news')) return '📰';
  if (key.includes('csat') || key.includes('aptitude') || key.includes('reasoning')) return '🧮';
  if (key.includes('quant') || key.includes('math')) return '🔢';
  if (key.includes('mental ability') || key.includes('intelligence')) return '🧠';
  if (key.includes('english') || key.includes('language')) return '📖';
  if (key.includes('telugu')) return '✍️';
  if (key.includes('law') || key.includes('court') || key.includes('judicial')) return '⚖️';
  if (key.includes('social') || key.includes('society')) return '🤝';
  if (key.includes('disaster')) return '🚨';
  if (key.includes('ethics') || key.includes('integrity')) return '🧭';
  if (key.includes('admin') || key.includes('public administration')) return '🏢';
  if (key.includes('awareness') || key.includes('general')) return '🧠';
  return '📚';
}

export function getTopicEmoji(topic: string, subject = ''): string {
  const key = `${subject} ${topic}`.toLowerCase();

  if (key.includes('fundamental rights') || key.includes('rights')) return '🛡️';
  if (key.includes('directive principles') || key.includes('dpsp')) return '📘';
  if (key.includes('fundamental duties') || key.includes('duties')) return '✅';
  if (key.includes('preamble')) return '📜';
  if (key.includes('parliament') || key.includes('lok sabha') || key.includes('rajya sabha')) return '🏛️';
  if (key.includes('judiciary') || key.includes('supreme court') || key.includes('high court') || key.includes('court')) return '⚖️';
  if (key.includes('election') || key.includes('commission')) return '🗳️';
  if (key.includes('governance') || key.includes('administration')) return '🏢';
  if (key.includes('local government') || key.includes('panchayat') || key.includes('municipal')) return '🏘️';

  if (key.includes('ancient') || key.includes('indus') || key.includes('harapp')) return '🏺';
  if (key.includes('vedic')) return '🔥';
  if (key.includes('buddh')) return '☸️';
  if (key.includes('jain')) return '🪷';
  if (key.includes('maurya') || key.includes('ashoka')) return '🦁';
  if (key.includes('gupta')) return '🏛️';
  if (key.includes('mughal') || key.includes('medieval')) return '🕌';
  if (key.includes('modern') || key.includes('freedom') || key.includes('national movement')) return '🇮🇳';
  if (key.includes('gandhi')) return '🕊️';
  if (key.includes('telangana movement') || key.includes('statehood')) return '✊';
  if (key.includes('agricultur')) return '🌾';
  if (key.includes('art') || key.includes('culture') || key.includes('architecture')) return '🎨';

  if (key.includes('river') || key.includes('basin') || key.includes('tributary')) return '🌊';
  if (key.includes('monsoon') || key.includes('rainfall')) return '🌧️';
  if (key.includes('climate')) return '🌦️';
  if (key.includes('soil')) return '🌱';
  if (key.includes('forest')) return '🌳';
  if (key.includes('map') || key.includes('location')) return '🗺️';
  if (key.includes('agriculture') || key.includes('crop')) return '🌾';

  if (key.includes('budget') || key.includes('fiscal')) return '🧾';
  if (key.includes('monetary') || key.includes('bank') || key.includes('rbi')) return '🏦';
  if (key.includes('inflation')) return '📈';
  if (key.includes('national income') || key.includes('gdp') || key.includes('gnp')) return '📊';
  if (key.includes('industry') || key.includes('industrial') || key.includes('manufacturing')) return '🏭';
  if (key.includes('scheme') || key.includes('welfare') || key.includes('policy')) return '📋';
  if (key.includes('trade') || key.includes('export') || key.includes('import')) return '🚢';

  if (key.includes('biodiversity') || key.includes('wildlife') || key.includes('conservation')) return '🦋';
  if (key.includes('ecology') || key.includes('ecosystem')) return '🌿';
  if (key.includes('pollution')) return '🏭';
  if (key.includes('climate change') || key.includes('global warming')) return '🌡️';
  if (key.includes('disaster')) return '🚨';

  if (key.includes('space') || key.includes('satellite')) return '🛰️';
  if (key.includes('computer') || key.includes('digital') || key.includes('cyber')) return '💻';
  if (key.includes('biology') || key.includes('health') || key.includes('disease') || key.includes('vaccine')) return '🧬';
  if (key.includes('chemistry')) return '🧪';
  if (key.includes('physics') || key.includes('energy')) return '⚛️';
  if (key.includes('technology') || key.includes('science')) return '🔬';

  if (key.includes('seating')) return '🪑';
  if (key.includes('blood relation') || key.includes('family')) return '👥';
  if (key.includes('syllogism')) return '🔎';
  if (key.includes('coding') || key.includes('decoding')) return '🔐';
  if (key.includes('series')) return '🔢';
  if (key.includes('direction')) return '🧭';
  if (key.includes('time') && key.includes('work')) return '⏱️';
  if (key.includes('time') && (key.includes('speed') || key.includes('distance'))) return '🚦';
  if (key.includes('profit') || key.includes('loss')) return '💹';
  if (key.includes('interest')) return '💵';
  if (key.includes('percentage')) return '％';
  if (key.includes('ratio') || key.includes('proportion')) return '⚖️';

  if (key.includes('english') || key.includes('grammar') || key.includes('vocabulary') || key.includes('comprehension')) return '📖';
  if (key.includes('telugu') || key.includes('language')) return '✍️';
  if (key.includes('current') || key.includes('affairs')) return '📰';
  if (key.includes('social') || key.includes('society')) return '🤝';

  return getSubjectEmoji(subject || topic);
}
