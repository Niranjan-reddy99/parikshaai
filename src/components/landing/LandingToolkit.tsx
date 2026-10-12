import { BookOpenCheck, Check, History, Sparkles, Timer } from 'lucide-react';
import { StudyModeIllustration } from '../study/StudyModeIllustration';

const modes = [
  { mode:'practice' as const, label:'PRACTICE MODE', title:'Understand at your own pace.', detail:'Take your time with a question. Check the answer, read the explanation and make the connection.', points:['Answers and explanations as you practise','Focus on a subject, topic or subtopic','Build understanding before a timed attempt'], icon:BookOpenCheck },
  { mode:'exam' as const, label:'EXAM MODE', title:'Get into the exam rhythm.', detail:'Work through an official paper with a countdown timer. Submit, see your score and review your mistakes.', points:['Timed papers with a question navigator','Mark questions for review before submission','Review answers and explanations afterward'], icon:Timer },
];
export function LandingToolkit() {
  return <section className="lp2-section lp-toolkit-section" id="features">
    <div className="lp2-section-inner">
      <div className="lp2-section-head"><div className="lp2-eyebrow">YOUR PREPARATION WORKSPACE</div><h2 className="lp2-h2">Learn at your pace.<br/>Practise for the real thing.</h2><p className="lp2-section-p">Two modes for two different moments in your preparation.</p></div>
      <div className="lp-mode-grid">{modes.map(({mode,label,title,detail,points,icon:Icon})=><article className="lp-mode-card" data-mode={mode} key={mode}>
        <div className="lp-mode-heading"><span className="lp-mode-label"><Icon size={16}/>{label}</span><StudyModeIllustration mode={mode}/></div>
        <h3>{title}</h3><p>{detail}</p><ul>{points.map(point=><li key={point}><Check size={15}/>{point}</li>)}</ul>
      </article>)}</div>
      <div className="lp-toolkit-extras">
        <article><span><Sparkles size={21}/></span><div><h3>A study partner for the difficult bits.</h3><p>Ask Pariksha AI about a syllabus concept or question. Use its explanations alongside your study material.</p></div></article>
        <article><span><History size={21}/></span><div><h3>Your revision trail, kept together.</h3><p>Revisit saved attempts and bookmarked questions. Use subject and topic results to decide what needs another look.</p></div></article>
      </div>
    </div>
  </section>;
}
