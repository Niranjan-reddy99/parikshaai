// The ring represents measured answer accuracy, never an estimated readiness score.
export function AccuracyRing({ value }: { value: number | null }) {
  const bounded = Math.min(100, Math.max(0, value ?? 0));
  return (
    <div className={`pg-accuracy-ring${value === null ? " is-unknown" : ""}`}>
      <svg viewBox="0 0 180 180" aria-hidden="true" focusable="false">
        <circle className="pg-ring-track" cx="90" cy="90" r="73" />
        {value !== null && (
          <circle
            className="pg-ring-value"
            cx="90"
            cy="90"
            r="73"
            pathLength="100"
            strokeDasharray={`${bounded} 100`}
            transform="rotate(-90 90 90)"
          />
        )}
      </svg>
      <div>
        <strong>{value === null ? "—" : `${value}%`}</strong>
        <span>Overall accuracy</span>
      </div>
    </div>
  );
}
