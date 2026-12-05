import type { ComponentType } from 'react';
import { BookOpen, CircleCheck, ListOrdered, SearchX, Target } from 'lucide-react';
import { parseStructuredExplanation } from '../StructuredExplanation';
import { MathText } from '../../lib/MathText';
import './explanation-steps.css';

/* Explanation in the new design: labelled steps down a thin rail, with the
   "remember this" line as a highlighted note at the end. Reads the same
   📌 💡 🔍 🎯 format the explanation service writes; plain text falls back
   to simple paragraphs. */

type Tone = 'sky' | 'teal' | 'green' | 'amber';
interface Step {
  key: string;
  label: string;
  tone: Tone;
  Icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  body: string;
}

export function explanationSteps(text: string): { steps: Step[]; takeaway: string | null } | null {
  const sections = parseStructuredExplanation(text);
  if (!sections) return null;
  const steps: Step[] = [];
  let takeaway: string | null = null;
  sections.forEach((section, i) => {
    const body = section.body.trim();
    if (!body) return;
    const key = `${section.emoji}-${i}`;
    if (section.emoji === '🎯') {
      takeaway = takeaway ? `${takeaway}\n${body}` : body;
    } else if (section.emoji === '📌') {
      steps.push({ key, label: 'Key idea', tone: 'sky', Icon: BookOpen, body });
    } else if (section.emoji === '💡') {
      const stepByStep = /step/i.test(section.title);
      steps.push(stepByStep
        ? { key, label: 'Step by step', tone: 'teal', Icon: ListOrdered, body }
        : { key, label: 'Why this is right', tone: 'green', Icon: CircleCheck, body });
    } else if (section.emoji === '🔍') {
      steps.push({ key, label: 'Why the others are wrong', tone: 'amber', Icon: SearchX, body });
    }
  });
  if (steps.length === 0 && !takeaway) return null;
  return { steps, takeaway };
}

/** Lines starting with "-", "•" or "1." become a list; other lines are paragraphs. */
function Body({ text }: { text: string }) {
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const blocks: Array<{ kind: 'p'; text: string } | { kind: 'ul'; items: string[] }> = [];
  for (const line of lines) {
    const item = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (item) {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'ul') last.items.push(item[1]);
      else blocks.push({ kind: 'ul', items: [item[1]] });
    } else {
      blocks.push({ kind: 'p', text: line });
    }
  }
  return (
    <div className="ex-body">
      {blocks.map((block, i) => block.kind === 'p'
        ? <p key={i}><MathText text={block.text} /></p>
        : <ul key={i}>{block.items.map((item, j) => <li key={j}><MathText text={item} /></li>)}</ul>)}
    </div>
  );
}

export function ExplanationSteps({ text }: { text: string }) {
  const parsed = explanationSteps(text);
  if (!parsed) {
    return <div className="ex ex-plain"><Body text={text} /></div>;
  }
  return (
    <div className="ex">
      {parsed.steps.length > 0 && (
        <ol className="ex-steps">
          {parsed.steps.map(({ key, label, tone, Icon, body }) => (
            <li key={key} data-tone={tone}>
              <span className="ex-icon" aria-hidden="true"><Icon size={15} strokeWidth={2.4} /></span>
              <div>
                <h5>{label}</h5>
                <Body text={body} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {parsed.takeaway && (
        <div className="ex-note">
          <span className="ex-note-label"><Target size={15} strokeWidth={2.4} aria-hidden="true" /> Remember</span>
          <Body text={parsed.takeaway} />
        </div>
      )}
    </div>
  );
}
