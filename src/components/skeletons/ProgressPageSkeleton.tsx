import { SkeletonPulse } from "./SkeletonPulse";
import "../../views/progress-page.css";

export function ProgressPageSkeleton() {
  return (
    <div className="pg-page" aria-hidden="true">
      <div className="pg-header">
        <div>
          <SkeletonPulse w="180px" h="30px" r="8px" />
          <SkeletonPulse
            w="min(280px, 65vw)"
            h="14px"
            r="5px"
            style={{ marginTop: 10 }}
          />
        </div>
      </div>
      <div className="pg-card">
        <SkeletonPulse
          w="min(360px, 65vw)"
          h="28px"
          r="8px"
          style={{ marginBottom: 30 }}
        />
        <div className="pg-metrics">
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <SkeletonPulse w="80%" h="14px" r="5px" />
              <SkeletonPulse
                w="55px"
                h="32px"
                r="8px"
                style={{ marginTop: 12 }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="pg-main-grid">
        {[0, 1].map((i) => (
          <div className="pg-card" key={i}>
            <SkeletonPulse
              w="65%"
              h="22px"
              r="6px"
              style={{ marginBottom: 24 }}
            />
            <SkeletonPulse h="220px" r="12px" />
          </div>
        ))}
      </div>
    </div>
  );
}
