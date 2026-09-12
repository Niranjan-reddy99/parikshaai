import { SkeletonPulse } from './SkeletonPulse';

export function LeaderboardSkeleton() {
  return (
    <div className="pro-lb-shell">
      {/* Hero Header Skeleton */}
      <div className="pro-lb-hero">
        <SkeletonPulse w="220px" h="24px" r="999px" style={{ marginBottom: 12 }} />
        <SkeletonPulse w="280px" h="36px" r="8px" style={{ marginBottom: 8 }} />
        <SkeletonPulse w="380px" h="16px" r="4px" />
      </div>

      {/* Controls Bar Skeleton */}
      <div className="pro-lb-controls-bar">
        <div style={{ display: 'flex', gap: 6 }}>
          <SkeletonPulse w="80px" h="34px" r="10px" />
          <SkeletonPulse w="80px" h="34px" r="10px" />
          <SkeletonPulse w="80px" h="34px" r="10px" />
        </div>
        <SkeletonPulse w="240px" h="38px" r="10px" />
      </div>

      {/* Personal Spotlight Card Skeleton */}
      <div className="pro-lb-spotlight">
        <SkeletonPulse w="110px" h="80px" r="16px" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <SkeletonPulse w="54px" h="54px" r="50%" />
          <div>
            <SkeletonPulse w="140px" h="18px" r="4px" style={{ marginBottom: 8 }} />
            <SkeletonPulse w="100px" h="12px" r="4px" />
          </div>
        </div>
        <div className="pro-lb-spotlight-stats">
          <SkeletonPulse h="56px" r="12px" />
          <SkeletonPulse h="56px" r="12px" />
          <SkeletonPulse h="56px" r="12px" />
          <SkeletonPulse h="56px" r="12px" />
        </div>
      </div>

      {/* Podium Skeleton */}
      <div className="pro-lb-podium-wrap">
        <div className="pro-lb-podium-grid">
          {[56, 76, 48].map((baseHeight, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <SkeletonPulse w={i === 1 ? '66px' : '52px'} h={i === 1 ? '66px' : '52px'} r="50%" />
              <SkeletonPulse w="90px" h="14px" r="4px" />
              <SkeletonPulse w="60px" h="18px" r="999px" />
              <SkeletonPulse w="100%" h={`${baseHeight}px`} r="14px 14px 0 0" />
            </div>
          ))}
        </div>
      </div>

      {/* Layout: Table + Sidebar */}
      <div className="pro-lb-layout">
        <div className="pro-lb-table-card">
          <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
            <SkeletonPulse w="120px" h="14px" r="4px" />
            <SkeletonPulse w="80px" h="14px" r="4px" />
          </div>

          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: i < 6 ? '1px solid var(--border)' : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <SkeletonPulse w="32px" h="32px" r="8px" />
                <SkeletonPulse w="38px" h="38px" r="50%" />
                <div>
                  <SkeletonPulse w="130px" h="14px" r="4px" style={{ marginBottom: 6 }} />
                  <SkeletonPulse w="80px" h="10px" r="4px" />
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <SkeletonPulse w="60px" h="20px" r="6px" />
                <SkeletonPulse w="70px" h="16px" r="4px" />
              </div>
            </div>
          ))}
        </div>

        <div className="pro-lb-sidebar">
          <div className="pro-lb-side-card">
            <SkeletonPulse w="100px" h="16px" r="4px" style={{ marginBottom: 14 }} />
            <SkeletonPulse h="40px" r="8px" style={{ marginBottom: 8 }} />
            <SkeletonPulse h="40px" r="8px" style={{ marginBottom: 8 }} />
            <SkeletonPulse h="40px" r="8px" />
          </div>
          <div className="pro-lb-side-card">
            <SkeletonPulse w="120px" h="16px" r="4px" style={{ marginBottom: 14 }} />
            <SkeletonPulse h="50px" r="8px" style={{ marginBottom: 8 }} />
            <SkeletonPulse h="50px" r="8px" />
          </div>
        </div>
      </div>
    </div>
  );
}
