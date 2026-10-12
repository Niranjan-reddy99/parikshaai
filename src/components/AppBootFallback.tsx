export function AppBootFallback() {
  return (
    <div
      className="initial-loader-wrapper"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="initial-loader-card">
        <div className="initial-loader-mark" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div>
          <div className="initial-text">
            Pariksha<span>GPT</span>
          </div>
          <div className="initial-subtext">Opening your practice workspace</div>
        </div>
      </div>
    </div>
  );
}
