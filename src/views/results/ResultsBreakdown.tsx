import { ChevronDown } from 'lucide-react';
import { type CSSProperties } from 'react';
import { type SubjectRow } from './resultsTypes';
import '../../styles/play/results.css';

const COLORS = ['#f59e0b', '#7c3aed', '#0284c7', '#16a34a', '#f43f5e', '#ea580c', '#0d9488', '#8b5cf6', '#e11d48', '#059669'];

function pct(correct: number, total: number) {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}
function level(value: number) {
  return value >= 60 ? 'good' : value >= 40 ? 'mid' : 'low';
}

interface ResultsBreakdownProps {
  subjects: SubjectRow[];
  expandedSubjects: Set<string>;
  onToggleSubject: (subject: string) => void;
}

function MixBar({ correct, wrong, total }: { correct: number; wrong: number; total: number }) {
  const share = (n: number) => (total > 0 ? `${(n / total) * 100}%` : '0%');
  return (
    <span className="rs-mix" aria-hidden="true">
      <i data-kind="correct" style={{ width: share(correct) }} />
      <i data-kind="wrong" style={{ width: share(wrong) }} />
    </span>
  );
}

export function ResultsBreakdown({ subjects, expandedSubjects, onToggleSubject }: ResultsBreakdownProps) {
  return (
    <section className="rs-card ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="rs-breakdown-title">
      <div className="rs-card-head">
        <div>
          <h2 id="rs-breakdown-title">How you did by subject</h2>
          <p>Tap a subject to see its topics.</p>
        </div>
        <ul className="rs-key" aria-label="Colour key">
          <li><i data-kind="correct" /> Correct</li>
          <li><i data-kind="wrong" /> Wrong</li>
          <li><i data-kind="skipped" /> Skipped</li>
        </ul>
      </div>

      <ul className="rs-subjects">
        {subjects.map((subject, index) => {
          const isExpanded = expandedSubjects.has(subject.subject);
          const accuracy = pct(subject.correct, subject.total);
          const topics = [...subject.topics].sort((a, b) => b.total - a.total);
          const panelId = `rs-topics-${index}`;
          return (
            <li key={subject.subject} data-open={isExpanded || undefined} style={{ '--dot': COLORS[index % COLORS.length] } as CSSProperties}>
              <button
                type="button"
                className="rs-subject"
                aria-expanded={isExpanded}
                aria-controls={panelId}
                onClick={() => onToggleSubject(subject.subject)}
              >
                <span className="rs-dot" aria-hidden="true" />
                <span className="rs-subject-name">
                  <b>{subject.subject}</b>
                  <small>{subject.correct} of {subject.total} right{subject.skipped > 0 ? ` · ${subject.skipped} skipped` : ''}</small>
                </span>
                <MixBar correct={subject.correct} wrong={subject.wrong} total={subject.total} />
                <span className="rs-acc" data-level={level(accuracy)}>{accuracy}%</span>
                <ChevronDown size={17} className="rs-chev" aria-hidden="true" />
              </button>

              {isExpanded && (
                <ul className="rs-topics" id={panelId}>
                  {topics.map(topic => {
                    const topicAcc = pct(topic.correct, topic.total);
                    return (
                      <li key={topic.topic}>
                        <span className="rs-topic-name">
                          <b>{topic.topic}</b>
                          <small>{topic.correct} of {topic.total} right{topic.skipped > 0 ? ` · ${topic.skipped} skipped` : ''}</small>
                        </span>
                        <MixBar correct={topic.correct} wrong={topic.wrong} total={topic.total} />
                        <span className="rs-acc rs-acc-sm" data-level={level(topicAcc)}>{topicAcc}%</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
