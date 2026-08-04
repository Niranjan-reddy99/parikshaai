import { SkeletonPulse } from './SkeletonPulse';
import { isMobileUI } from '../../lib/platform';

function ProgressPageSkeletonDesktop() {
  return (
    <div className="dashboard-shell progress-redesign-page">
      <div className="progress-redesign-header">
        <div>
          <SkeletonPulse w="90px" h="12px" r="4px" style={{ marginBottom: 10 }} />
          <SkeletonPulse w="min(420px, 70vw)" h="26px" r="7px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="min(320px, 55vw)" h="13px" r="4px" />
        </div>
        <SkeletonPulse w="140px" h="40px" r="10px" />
      </div>

      <div className="progress-hero-grid">
        <div className="app-card" style={{ padding: 20 }}>
          <SkeletonPulse w="130px" h="11px" r="4px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="180px" h="16px" r="5px" style={{ marginBottom: 18 }} />
          <div className="progress-metric-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i}>
                <SkeletonPulse w="70px" h="10px" r="4px" style={{ marginBottom: 8 }} />
                <SkeletonPulse w="46px" h="20px" r="5px" />
              </div>
            ))}
          </div>
        </div>

        <div className="app-card" style={{ padding: 20 }}>
          <SkeletonPulse w="110px" h="11px" r="4px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="160px" h="16px" r="5px" style={{ marginBottom: 18 }} />
          <SkeletonPulse h="10px" r="999px" style={{ marginBottom: 12 }} />
          <SkeletonPulse w="90%" h="12px" r="4px" style={{ marginBottom: 14 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonPulse key={i} w="52px" h="9px" r="4px" />
            ))}
          </div>
        </div>
      </div>

      <div className="progress-trend-grid">
        <div className="app-card" style={{ padding: 20 }}>
          <SkeletonPulse w="140px" h="11px" r="4px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="180px" h="16px" r="5px" style={{ marginBottom: 18 }} />
          <SkeletonPulse h="180px" r="10px" />
        </div>
        <div className="app-card" style={{ padding: 20 }}>
          <SkeletonPulse w="120px" h="11px" r="4px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="170px" h="16px" r="5px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="100%" h="12px" r="4px" style={{ marginBottom: 6 }} />
          <SkeletonPulse w="80%" h="12px" r="4px" style={{ marginBottom: 18 }} />
          <SkeletonPulse w="150px" h="36px" r="9px" />
        </div>
      </div>

      <div className="progress-subject-columns">
        {[0, 1].map((col) => (
          <div key={col} className="app-card" style={{ padding: 20 }}>
            <SkeletonPulse w="150px" h="14px" r="5px" style={{ marginBottom: 16 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <SkeletonPulse w="28px" h="28px" r="8px" />
                  <SkeletonPulse w={`${64 - i * 10}%`} h="12px" r="4px" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProgressPageSkeletonMobile() {
  return (
    <main className="progress-clean-shell">
      <header className="progress-clean-header">
        <div>
          <SkeletonPulse w="90px" h="22px" r="6px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="min(220px, 60vw)" h="13px" r="4px" />
        </div>
        <SkeletonPulse w="110px" h="36px" r="9px" />
      </header>

      <section className="progress-overview-card">
        <div className="progress-score-block">
          <SkeletonPulse w="88px" h="88px" r="50%" />
          <div style={{ flex: 1 }}>
            <SkeletonPulse w="120px" h="10px" r="4px" style={{ marginBottom: 8 }} />
            <SkeletonPulse w="min(200px, 55vw)" h="15px" r="5px" style={{ marginBottom: 6 }} />
            <SkeletonPulse w="140px" h="11px" r="4px" />
          </div>
        </div>
        <div className="progress-quick-metrics">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonPulse key={i} h="40px" r="10px" />
          ))}
        </div>
      </section>

      <section className="progress-next-card">
        <SkeletonPulse w="40px" h="40px" r="10px" />
        <div className="progress-next-copy" style={{ flex: 1 }}>
          <SkeletonPulse w="140px" h="9px" r="4px" style={{ marginBottom: 8 }} />
          <SkeletonPulse w="min(160px, 50vw)" h="14px" r="4px" style={{ marginBottom: 6 }} />
          <SkeletonPulse w="90%" h="11px" r="4px" />
        </div>
      </section>

      <div className="progress-clean-grid">
        <section className="progress-clean-card">
          <SkeletonPulse w="150px" h="14px" r="5px" style={{ marginBottom: 16 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i}>
                <SkeletonPulse w={`${50 - i * 4}%`} h="11px" r="4px" style={{ marginBottom: 6 }} />
                <SkeletonPulse h="7px" r="999px" />
              </div>
            ))}
          </div>
        </section>

        <section className="progress-clean-card progress-week-card">
          <SkeletonPulse w="110px" h="14px" r="5px" style={{ marginBottom: 16 }} />
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 90 }}>
            {Array.from({ length: 7 }).map((_, i) => (
              <SkeletonPulse key={i} w="100%" h={`${30 + (i % 4) * 15}%`} r="6px" style={{ alignSelf: 'flex-end' }} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

export function ProgressPageSkeleton() {
  return isMobileUI ? <ProgressPageSkeletonMobile /> : <ProgressPageSkeletonDesktop />;
}
