import React, { useState, useEffect, useRef } from "react";
import {
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  Sparkles,
} from "lucide-react";

export interface TourStep {
  targetId: string;
  badge?: string;
  title: string;
  description: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  hint?: string;
}

interface FeatureTourPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  steps: TourStep[];
  onStepChange?: (index: number) => void;
  onComplete?: () => void;
}

export function FeatureTourPopover({
  isOpen,
  onClose,
  steps,
  onStepChange,
  onComplete,
}: FeatureTourPopoverProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    placement: "top" | "bottom";
  } | null>(null);

  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
    }
  }, [isOpen]);

  // Measure and align popover directly above/below target element
  const updatePosition = () => {
    if (!isOpen || !steps[currentStep]) return;
    const targetEl = document.getElementById(steps[currentStep].targetId);
    if (!targetEl) return;

    const rect = targetEl.getBoundingClientRect();
    const spaceAbove = rect.top;
    const placement = spaceAbove > 240 ? "top" : "bottom";

    setCoords({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      placement,
    });

    // Ensure target element is smoothly scrolled into view if needed
    targetEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleResize = () => updatePosition();
    const handleScroll = () => updatePosition();

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });

    const timer = setTimeout(updatePosition, 100);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll);
      clearTimeout(timer);
    };
  }, [isOpen, currentStep]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleFinish();
      if (e.key === "ArrowRight" && currentStep < steps.length - 1) handleNext();
      if (e.key === "ArrowLeft" && currentStep > 0) handlePrev();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, currentStep]);

  if (!isOpen || !steps.length) return null;

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      const next = currentStep + 1;
      setCurrentStep(next);
      onStepChange?.(next);
    } else {
      handleFinish();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      const prev = currentStep - 1;
      setCurrentStep(prev);
      onStepChange?.(prev);
    }
  };

  const handleFinish = () => {
    try {
      localStorage.setItem("pariksha_ai_tour_seen", "true");
      localStorage.setItem("pariksha_ai_feature_tour_seen", "true");
    } catch {}
    onComplete?.();
    onClose();
  };

  const step = steps[currentStep];
  const StepIcon = step?.icon || Sparkles;

  return (
    <div
      className="pat-tour-overlay"
      aria-label="Feature Tour"
      onClick={(e) => {
        // If clicking outside the popover card onto the backdrop, dismiss permanently
        if (e.target === e.currentTarget) {
          handleFinish();
        }
      }}
    >
      {/* Spotlight highlight ring on target element */}
      {coords && (
        <div
          className="pat-tour-spotlight-box"
          style={{
            top: `${coords.top - 6}px`,
            left: `${coords.left - 6}px`,
            width: `${coords.width + 12}px`,
            height: `${coords.height + 12}px`,
          }}
        >
          <span className="pat-tour-pulse-beacon" />
        </div>
      )}

      {/* Floating Tour Popover Box */}
      {coords && (
        <div
          ref={popoverRef}
          className={`pat-tour-popover ${coords.placement === "top" ? "is-placement-top" : "is-placement-bottom"}`}
          style={{
            left: `${Math.max(16, Math.min(window.innerWidth - 350, coords.left + coords.width / 2 - 170))}px`,
            top:
              coords.placement === "top"
                ? `${coords.top - 14}px`
                : `${coords.top + coords.height + 14}px`,
            transform: coords.placement === "top" ? "translateY(-100%)" : "translateY(0)",
          }}
          role="dialog"
          aria-modal="true"
        >
          {/* Pointing pointer arrow */}
          <div className={`pat-tour-arrow ${coords.placement === "top" ? "arrow-down" : "arrow-up"}`} />

          {/* Top header with step counter & skip */}
          <div className="pat-tour-header">
            <div className="pat-tour-badge">
              <StepIcon size={13} className="pat-tour-badge-icon" />
              <span>{step.badge || `Step ${currentStep + 1} of ${steps.length}`}</span>
            </div>

            <button
              type="button"
              onClick={handleFinish}
              className="pat-tour-skip-btn"
              title="Skip Tour"
              aria-label="Skip Tour"
            >
              <span>Skip</span>
              <X size={13} />
            </button>
          </div>

          {/* Title & Description */}
          <div className="pat-tour-body">
            <h4 className="pat-tour-title">{step.title}</h4>
            <p className="pat-tour-desc">{step.description}</p>
            {step.hint && (
              <div className="pat-tour-hint">
                💡 <em>{step.hint}</em>
              </div>
            )}
          </div>

          {/* Footer with Step Dots and Navigation Buttons */}
          <div className="pat-tour-footer">
            <div className="pat-tour-dots">
              {steps.map((_, i) => (
                <span
                  key={i}
                  className={`pat-tour-dot ${currentStep === i ? "is-active" : ""}`}
                />
              ))}
            </div>

            <div className="pat-tour-actions">
              {currentStep > 0 && (
                <button
                  type="button"
                  onClick={handlePrev}
                  className="pat-tour-btn-back"
                  title="Previous Step"
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="pat-tour-btn-next"
                title={currentStep === steps.length - 1 ? "Finish Tour" : "Next Step"}
              >
                <span>{currentStep === steps.length - 1 ? "Got It!" : "Next"}</span>
                {currentStep === steps.length - 1 ? (
                  <Check size={13} strokeWidth={2.8} />
                ) : (
                  <ArrowRight size={13} />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
