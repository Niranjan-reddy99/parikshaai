import { useState } from "react";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import type { CurrentAffairsItem } from "../types";

export function hasCurrentAffairsQuiz(item: CurrentAffairsItem) {
  const quiz = item.micro_quiz;
  return !!(
    typeof quiz?.question === "string" &&
    quiz.question.trim() &&
    Array.isArray(quiz.options) &&
    quiz.options.length >= 2 &&
    quiz.options.every(
      (option) => typeof option === "string" && option.trim(),
    ) &&
    Number.isInteger(quiz.correctIndex) &&
    quiz.correctIndex >= 0 &&
    quiz.correctIndex < quiz.options.length
  );
}

export function CurrentAffairsPractice({
  items,
  onAttempt,
  onOpen,
}: {
  items: CurrentAffairsItem[];
  onAttempt: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const item = items[index];
  if (!item)
    return (
      <div className="ca-state">
        <h2>No MCQs in this selection</h2>
        <p>Choose another edition or source to find published questions.</p>
      </div>
    );
  const quiz = item.micro_quiz!;
  const submitted = answers[item.id] !== undefined;
  const correct = items.filter(
    (i) => answers[i.id] === i.micro_quiz!.correctIndex,
  ).length;
  if (finished)
    return (
      <section className="ca-desk-quiz" aria-label="Practice results">
        <CheckCircle2 size={30} />
        <h2>Edition practice complete</h2>
        <p>
          {correct} of {items.length} correct in this session.
        </p>
        <p>This revision check does not change your exam results.</p>
        <button
          className="ca-primary"
          onClick={() => {
            setIndex(0);
            setChoice(null);
            setAnswers({});
            setFinished(false);
          }}
        >
          <RotateCcw size={16} /> Try again
        </button>
      </section>
    );
  return (
    <section className="ca-desk-quiz" aria-label="Edition practice">
      <div className="ca-desk-quiz-header">
        <span>
          Question {index + 1} of {items.length}
        </span>
        <span>{item.source}</span>
      </div>
      <progress
        value={index}
        max={items.length}
        aria-label="Practice progress"
      />
      <div className="ca-news-badges">
        <span>{item.subject || "Current affairs"}</span>
        {item.gs_paper?.map((p) => (
          <span key={p}>{p}</span>
        ))}
      </div>
      <h2>{quiz.question}</h2>
      <div className="ca-quiz-options">
        {quiz.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={submitted}
            aria-label={`${String.fromCharCode(65 + i)}. ${option}`}
            aria-pressed={choice === i}
            data-result={
              submitted
                ? i === quiz.correctIndex
                  ? "correct"
                  : i === choice
                    ? "incorrect"
                    : undefined
                : undefined
            }
            onClick={() => setChoice(i)}
          >
            <span>{String.fromCharCode(65 + i)}</span>
            {option}
            {submitted && i === quiz.correctIndex && <CheckCircle2 size={18} />}
          </button>
        ))}
      </div>
      {submitted ? (
        <>
          <div className="ca-quiz-feedback" role="status">
            <strong>
              {choice === quiz.correctIndex
                ? "Correct answer."
                : `The correct answer is ${String.fromCharCode(65 + quiz.correctIndex)}.`}
            </strong>
            <p>{quiz.explanation}</p>
          </div>
          <div className="ca-desk-quiz-actions">
            <button className="ca-text-action" onClick={() => onOpen(item.id)}>
              Read the briefing
            </button>
            <button
              className="ca-primary"
              onClick={() => {
                if (index === items.length - 1) setFinished(true);
                else {
                  setIndex(index + 1);
                  setChoice(null);
                }
              }}
            >
              {index === items.length - 1 ? "See results" : "Next question"}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <button
          className="ca-primary"
          disabled={choice === null}
          onClick={() => {
            if (choice === null) return;
            setAnswers({ ...answers, [item.id]: choice });
            onAttempt(item.id);
          }}
        >
          Check answer
          <ArrowRight size={16} />
        </button>
      )}
      <p className="ca-device-note">
        Source-based revision MCQs · separate from exam scores.
      </p>
    </section>
  );
}
