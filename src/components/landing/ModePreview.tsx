import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { CheckCircle2, Flag, Play, RotateCcw, Square } from "lucide-react";
import { StudyModeIllustration } from "../study/StudyModeIllustration";

/** A short, explicitly illustrative sequence; never starts or saves an attempt. */
export function ModePreview({ mode }: { mode: "practice" | "exam" }) {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(-1);
  const running = step === 0 || step === 1;
  const steps =
    mode === "practice"
      ? ["Read a question", "Choose your answer", "Understand the why"]
      : ["Start the timer", "Flag for review", "Submit, then review"];
  useEffect(() => {
    if (!running) return;
    const timeout = window.setTimeout(
      () => setStep((current) => current + 1),
      1200,
    );
    return () => window.clearTimeout(timeout);
  }, [running, step]);
  const Icon = running ? Square : step === 2 ? RotateCcw : Play;
  return (
    <div className="lp-mode-preview" data-step={step} data-running={running}>
      <div className="lp-mode-preview-art" aria-hidden="true">
        <StudyModeIllustration mode={mode} />
        {mode === "exam" ? (
          <div className="lp-preview-numbers">
            <span>1</span>
            <span className={step >= 1 ? "is-flagged" : ""}>
              {step >= 1 ? <Flag size={14} /> : "2"}
            </span>
            <span>{step === 2 ? <CheckCircle2 size={14} /> : "3"}</span>
          </div>
        ) : (
          <div className="lp-preview-answer" data-selected={step >= 1}>
            <span>B</span>
            {step >= 1 ? (
              <CheckCircle2 size={16} />
            ) : (
              <span className="lp-preview-answer-line" />
            )}
          </div>
        )}
      </div>
      <div className="lp-mode-preview-content">
        <span className="lp-preview-disclosure">Illustrative demo</span>
        <ol>
          {steps.map((text, index) => (
            <li key={text} data-active={step >= index}>
              <span>
                {step >= index ? <CheckCircle2 size={15} /> : `0${index + 1}`}
              </span>
              {text}
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setStep(running ? -1 : reduced ? 2 : 0)}
          aria-label={
            running
              ? `Stop ${mode} preview`
              : `${step === 2 ? "Replay" : "Play"} ${mode} preview`
          }
        >
          <Icon size={15} />
          {running
            ? "Stop preview"
            : step === 2
              ? "Replay preview"
              : "See it in action"}
        </button>
        <span className="lp-preview-announcement" role="status">
          {step >= 0 ? `${mode} preview: ${steps[step]}` : ""}
        </span>
      </div>
    </div>
  );
}
