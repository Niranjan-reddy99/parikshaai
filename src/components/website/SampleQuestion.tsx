import { useState } from "react";
import { ArrowRight, Check, Lightbulb, RotateCcw } from "lucide-react";
const options = ["Article 14", "Article 19", "Article 21", "Article 32"];
export function SampleQuestion({ onStart }: { onStart: () => void }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <div className="web-question-card">
      <div className="web-question-top">
        <span>
          <i /> A LITTLE PRACTICE
        </span>
        <span>Polity</span>
      </div>
      <span className="web-sample-label">
        Illustrative sample · not an official PYQ
      </span>
      <h2>Which Article protects life and personal liberty?</h2>
      <div
        className="web-question-options"
        role="group"
        aria-label="Sample question answers"
      >
        {options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-label={`${String.fromCharCode(65 + i)} ${option}`}
            disabled={selected !== null}
            aria-pressed={selected === i}
            data-correct={selected !== null && i === 2}
            data-wrong={selected === i && i !== 2}
            onClick={() => setSelected(i)}
          >
            <span>{String.fromCharCode(65 + i)}</span>
            {option}
            {selected !== null && i === 2 && (
              <Check size={18} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
      <div className="web-question-result" aria-live="polite">
        {selected === null ? (
          <p key="hint">Choose an answer. Discover the reasoning.</p>
        ) : (
          <div key="answer" className="web-feedback-enter">
            <strong>
              <Lightbulb size={17} />
              {selected === 2
                ? "Exactly. Now connect the idea."
                : "A useful distinction to remember."}
            </strong>
            <p>
              <b>Article 21</b> protects life and personal liberty. Article 14
              concerns equality before the law.
            </p>
            <button type="button" onClick={() => setSelected(null)}>
              <RotateCcw size={14} />
              Try again
            </button>
          </div>
        )}
      </div>
      <button type="button" className="web-question-start" onClick={onStart}>
        Try an official paper <ArrowRight size={17} />
      </button>
    </div>
  );
}
