import { useId, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  RotateCcw,
  Timer,
} from "lucide-react";

const OPTIONS = [
  "An increase in the price of one product",
  "A sustained rise in the general price level",
  "An increase in the supply of goods",
  "A fall in the cost of living",
];

/** Original, explicitly labelled sample. No learner activity or official PYQ is invented. */
export function PublicPracticePreview() {
  const id = useId();
  const [mode, setMode] = useState<"practice" | "exam">("practice");
  const [answer, setAnswer] = useState<number | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const reset = () => {
    setAnswer(null);
    setReviewed(false);
  };
  return (
    <div className="pw-paper-preview">
      <div className="pw-preview-chrome">
        <span>
          <i />
          <i />
          <i />
        </span>
        <span>YOUR PRACTICE SPACE</span>
        <BookOpen size={16} aria-hidden="true" />
      </div>
      <div
        className="pw-preview-modes"
        role="group"
        aria-label="Preview study mode"
      >
        <button
          type="button"
          aria-pressed={mode === "practice"}
          onClick={() => {
            setMode("practice");
            reset();
          }}
        >
          <BookOpen size={15} />
          Practice mode
        </button>
        <button
          type="button"
          aria-pressed={mode === "exam"}
          onClick={() => {
            setMode("exam");
            reset();
          }}
        >
          <Timer size={15} />
          Exam mode
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (answer !== null) setReviewed(true);
        }}
      >
        <div className="pw-sample-meta">
          <span>ECONOMY · CONCEPT CHECK</span>
          <span>Illustrative sample</span>
        </div>
        <fieldset>
          <legend>Which statement best describes inflation?</legend>
          <div className="pw-sample-options">
            {OPTIONS.map((option, index) => (
              <label
                key={option}
                data-result={
                  reviewed
                    ? index === 1
                      ? "correct"
                      : answer === index
                        ? "incorrect"
                        : undefined
                    : undefined
                }
              >
                <input
                  type="radio"
                  name={`${id}-answer`}
                  checked={answer === index}
                  disabled={reviewed}
                  onChange={() => setAnswer(index)}
                />
                <span className="pw-option-letter" aria-hidden="true">
                  {String.fromCharCode(65 + index)}
                </span>
                <span>{option}</span>
                {reviewed && index === 1 && (
                  <Check size={17} aria-hidden="true" />
                )}
              </label>
            ))}
          </div>
        </fieldset>
        {reviewed ? (
          <div className="pw-sample-explanation" role="status">
            <strong>
              {answer === 1 ? (
                <CheckCircle2 size={17} />
              ) : (
                <BookOpen size={17} />
              )}
              {answer === 1
                ? "That’s right. Now, the reasoning."
                : "The answer is B. Here’s why."}
            </strong>
            <p>
              Inflation measures a sustained rise in prices across the economy.
              One product becoming more expensive does not, by itself, establish
              general inflation.
            </p>
            <button type="button" onClick={reset}>
              <RotateCcw size={13} />
              Try the sample again
            </button>
          </div>
        ) : (
          <>
            <p className="pw-sample-hint">
              {mode === "practice"
                ? "Choose an answer to see how explanation-led practice works."
                : "In a full timed paper, review your answers after submission. Try the sample review below."}
            </p>
            <button
              className="pw-sample-submit"
              type="submit"
              disabled={answer === null}
            >
              {mode === "practice" ? "Check answer" : "Reveal sample review"}
              <ArrowRight size={15} />
            </button>
          </>
        )}
      </form>
      <div className="pw-preview-footer">
        <span className="pw-status-dot" />
        {mode === "practice"
          ? "Understand the answer. Remember the concept."
          : "Practise with a timer. Review with a purpose."}
      </div>
    </div>
  );
}
