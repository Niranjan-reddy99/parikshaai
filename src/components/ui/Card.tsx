import React from 'react';
import { C } from '../../lib/tokens';

export const Card = ({ children, className, style, ...props }: { children: React.ReactNode; className?: string; style?: React.CSSProperties; [key: string]: any }) => (
  <div
    className={className}
    style={{
      background: C.surface,
      borderRadius: 16,
      border: `1px solid ${C.border}`,
      boxShadow: 'var(--shadow-card)',
      overflow: 'hidden',
      ...style,
    }}
    {...props}
  >
    {children}
  </div>
);
