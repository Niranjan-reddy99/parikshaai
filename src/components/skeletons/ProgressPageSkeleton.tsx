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
      <div className="pg-card pg-overview">
        <div className="pg-overview-top">
          <div>
            <SkeletonPulse w="75%" h="80px" r="10px" />
            <SkeletonPulse w="90%" h="14px" r="5px" style={{ marginTop: 18 }} />
            <div className="pg-metrics">
              {[0, 1, 2].map((i) => (
                <div key={i}>
                  <SkeletonPulse w="55px" h="28px" r="7px" />
                  <SkeletonPulse
                    w="85%"
                    h="12px"
                    r="4px"
                    style={{ marginTop: 10 }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="pg-accuracy-panel">
            <SkeletonPulse
              w="120px"
              h="120px"
              r="50%"
              style={{ margin: "10px auto" }}
            />
          </div>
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
