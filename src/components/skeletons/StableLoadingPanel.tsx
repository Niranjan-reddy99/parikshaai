import { Loader2 } from 'lucide-react';
import { C } from '../../lib/tokens';
import { SkeletonPulse } from './SkeletonPulse';

interface StableLoadingPanelProps {
  title: string;
  subtitle?: string;
  rows?: number;
  minHeight?: number;
}

export function StableLoadingPanel({
  title,
  subtitle,
  rows = 4,
  minHeight = 260,
}: StableLoadingPanelProps) {
  return (
    <div
      className="glass-panel stable-loading-panel"
      style={{
        borderRadius: 18,
        padding: 22,
        minHeight,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 18,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 11,
            background: C.accentDim,
            color: C.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Loader2 style={{ width: 17, height: 17, animation: 'spin 1s linear infinite' }} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 2, lineHeight: 1.45 }}>
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <SkeletonPulse w="12px" h="12px" r="50%" />
            <div style={{ flex: 1 }}>
              <SkeletonPulse h="12px" w={`${82 - index * 8}%`} r="6px" style={{ marginBottom: 7 }} />
              <SkeletonPulse h="7px" w={`${96 - index * 6}%`} r="999px" />
            </div>
            <SkeletonPulse w="48px" h="22px" r="7px" />
          </div>
        ))}
      </div>
    </div>
  );
}
