import type { CSSProperties } from 'react';

interface SpinnerProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}

export function Spinner({ size = 16, color = 'currentColor', strokeWidth, className, style }: SpinnerProps) {
  const stroke = strokeWidth ?? Math.max(1.5, size * 0.16);
  return (
    <span
      className={`ui-spinner${className ? ` ${className}` : ''}`}
      role="status"
      aria-label="Loading"
      style={{
        width: size,
        height: size,
        ...({ '--ui-spinner-color': color, '--ui-spinner-stroke': `${stroke}px` } as CSSProperties),
        ...style,
      }}
    />
  );
}
