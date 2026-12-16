import { ArrowRight } from 'lucide-react';
import {
  POLICE_CONSTABLE_PAPERS, POLICE_SI_PAPER_COUNT, POLICE_SI_PAPER_GROUPS, POLICE_SI_TELUGU_LINE, POLICE_SI_TOPICS,
  paperHref, type PolicePaper,
} from '../../lib/policeSiPapers';

function PaperTable({ papers }: { papers: PolicePaper[] }) {
  return (
    <div className="ln-papers-table-wrap">
      <table className="ln-papers-table">
        <thead>
          <tr><th scope="col">Paper</th><th scope="col">Questions</th><th scope="col">Answers</th><th scope="col"><span className="ln-sr">Open</span></th></tr>
        </thead>
        <tbody>
          {papers.map(p => (
            <tr key={`${p.examName}-${p.year}`}>
              <th scope="row"><a href={paperHref(p)}>{p.label}</a></th>
              <td>{p.questions}<span className="ln-papers-q"> questions</span></td>
              <td>{p.officialKey ? 'Official final key' : 'Our key (unofficial)'}</td>
              <td><a href={paperHref(p)} className="ln-papers-open" aria-label={`Open ${p.label}`}>Open <ArrowRight size={14} /></a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The paper list shown on /police-si-pyq. The prerendered copy is in scripts/generate-seo-pages.ts. */
export function PoliceSiPapers() {
  const top = POLICE_SI_TOPICS[0]?.questions || 1;
  return (
    <section className="ln-section ln-papers" id="si-papers" aria-labelledby="ln-papers-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">{POLICE_SI_PAPER_COUNT} SI papers</span>
          <h2 id="ln-papers-title">TS SI &amp; AP SI previous papers: full list</h2>
          <p lang="te" className="ln-papers-te">{POLICE_SI_TELUGU_LINE}</p>
        </div>

        {POLICE_SI_PAPER_GROUPS.map(group => (
          <div key={group.id} className="ln-papers-group">
            <h3>{group.title}</h3>
            <p>{group.note}</p>
            <PaperTable papers={group.papers} />
          </div>
        ))}

        <div className="ln-papers-group">
          <h3>TS Constable papers</h3>
          <p>Writing the constable exam too? These papers share many Arithmetic, Reasoning and GS topics.</p>
          <PaperTable papers={POLICE_CONSTABLE_PAPERS} />
        </div>

        <div className="ln-papers-group">
          <h3>Most-asked subjects in Police SI papers</h3>
          <p>Questions per subject across the {POLICE_SI_PAPER_COUNT} SI papers above.</p>
          <ul className="ln-papers-topics">
            {POLICE_SI_TOPICS.map(t => (
              <li key={t.subject}>
                <span>{t.subject}</span>
                <span className="ln-papers-bar" aria-hidden="true"><i style={{ width: `${Math.round((t.questions / top) * 100)}%` }} /></span>
                <b>{t.questions}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
