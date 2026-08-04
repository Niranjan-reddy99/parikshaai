import React from 'react';

interface SkeletonPulseProps {
  w?: string;
  h?: string;
  r?: string;
  style?: React.CSSProperties;
}

export function SkeletonPulse({ w = '100%', h = '16px', r = '6px', style }: SkeletonPulseProps) {
  return (
    <div
      className="ui-skeleton-pulse"
      style={{
        width: w,
        height: h,
        borderRadius: r,
        flexShrink: 0,
        ...style,
      }}
    />
  );
}
