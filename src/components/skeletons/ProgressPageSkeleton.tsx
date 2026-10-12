import { SkeletonPulse } from "./SkeletonPulse";
import "../../views/progress-page.css";
export function ProgressPageSkeleton() {
  return (
    <div className="pg-page" aria-hidden="true">
      <div className="pg-header">
        <div>
          <SkeletonPulse w="180px" h="30px" r="8px" />
          <SkeletonPulse
            w="min(280px,65vw)"
            h="14px"
            r="5px"
            style={{ marginTop: 10 }}
          />
        </div>
      </div>
      <div className="pg-stat-grid">
        {[0, 1, 2, 3].map((i) => (
          <div className="pg-stat" key={i}>
            <SkeletonPulse w="90%" h="14px" r="5px" />
            <SkeletonPulse
              w="55px"
              h="32px"
              r="7px"
              style={{ marginTop: 20, marginBottom: 12 }}
            />
          </div>
        ))}
      </div>
      <div className="pg-tabs">
        <SkeletonPulse w="180px" h="40px" r="6px" />
      </div>
      <div className="pg-top-grid">
        {[0, 1].map((i) => (
          <div className="pg-panel" key={i}>
            <SkeletonPulse
              w="70%"
              h="20px"
              r="6px"
              style={{ marginBottom: 25 }}
            />
            <SkeletonPulse h="220px" r="10px" />
          </div>
        ))}
      </div>
    </div>
  );
}
