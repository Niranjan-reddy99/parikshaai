import { SkeletonPulse } from './SkeletonPulse';

export function LeaderboardSkeleton() {
  return (
    <div className="leaderboard-shell" style={{ fontFamily: 'var(--font-sans)' }}>
      <div style={{ marginBottom: 20 }}>
        <SkeletonPulse w="180px" h="26px" r="8px" style={{ marginBottom: 10 }} />
        <SkeletonPulse w="150px" h="13px" r="4px" />
      </div>

      <div className="leaderboard-layout" style={{ display: 'grid', gridTemplateColumns: '1fr 260px', gap: 20, alignItems: 'start' }}>
        <div>
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 18, paddingBottom: 8, alignItems: 'center' }}>
            <SkeletonPulse w="110px" h="16px" r="5px" />
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <SkeletonPulse w="96px" h="30px" r="10px" />
              <SkeletonPulse w="30px" h="30px" r="7px" />
            </div>
          </div>

          <div className="leaderboard-podium" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 20 }}>
            {[62, 82, 46].map((height, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <SkeletonPulse w="44px" h="44px" r="50%" />
                <SkeletonPulse w="52px" h="11px" r="4px" />
                <SkeletonPulse w="100%" h={`${height}px`} r="10px 10px 0 0" />
              </div>
            ))}
          </div>

          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
            <div style={{
              display: 'grid', gridTemplateColumns: '52px 1fr 90px 140px',
              padding: '9px 16px', background: 'var(--bg-alt)', gap: 12,
              borderBottom: '1px solid var(--border)',
            }}>
              <SkeletonPulse h="10px" w="30px" />
              <SkeletonPulse h="10px" w="60px" />
              <SkeletonPulse h="10px" w="40px" style={{ marginLeft: 'auto' }} />
              <SkeletonPulse h="10px" w="30px" style={{ marginLeft: 'auto' }} />
            </div>

            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                style={{
                  display: 'grid', gridTemplateColumns: '52px 1fr 90px 140px',
                  padding: '11px 16px', gap: 12, alignItems: 'center',
                  borderBottom: i < 5 ? '1px solid var(--border)' : 'none',
                }}
              >
                <SkeletonPulse w="30px" h="30px" r="8px" />
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <SkeletonPulse w="34px" h="34px" r="50%" />
                  <div>
                    <SkeletonPulse h="12px" w={`${110 - i * 6}px`} r="4px" style={{ marginBottom: 6 }} />
                    <SkeletonPulse h="9px" w="60px" r="4px" />
                  </div>
                </div>
                <SkeletonPulse h="13px" w="44px" r="4px" style={{ marginLeft: 'auto' }} />
                <SkeletonPulse h="13px" w="38px" r="4px" style={{ marginLeft: 'auto' }} />
              </div>
            ))}
          </div>
        </div>

        <div className="leaderboard-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 16, padding: '22px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <SkeletonPulse w="56px" h="56px" r="50%" />
            <SkeletonPulse w="70px" h="30px" r="6px" />
            <SkeletonPulse w="110px" h="11px" r="4px" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
              <SkeletonPulse h="52px" r="10px" />
              <SkeletonPulse h="52px" r="10px" />
            </div>
          </div>

          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 14, padding: '16px 18px' }}>
            <SkeletonPulse w="80px" h="13px" r="4px" style={{ marginBottom: 14 }} />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < 3 ? '1px solid var(--border)' : 'none' }}>
                <SkeletonPulse w="70px" h="11px" r="4px" />
                <SkeletonPulse w="44px" h="11px" r="4px" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
