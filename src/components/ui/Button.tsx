import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, React.CSSProperties> = {
  primary:   { background: '#2563eb', color: '#fff', border: '1px solid #2563eb', boxShadow: '0 10px 22px -18px rgba(37,99,235,0.85)' },
  secondary: { background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' },
  outline:   { background: 'transparent', color: 'var(--text-sec)', border: '1px solid var(--border)' },
  ghost:     { background: 'transparent', color: 'var(--text-sec)', border: '1px solid transparent' },
  danger:    { background: 'var(--red-soft)', color: 'var(--red)', border: '1px solid rgba(220,77,77,0.25)' },
};

const HOVER: Partial<Record<Variant, React.CSSProperties>> = {
  primary:   { background: '#1d4ed8', borderColor: '#1d4ed8' },
  secondary: { background: 'var(--bg-alt)', borderColor: 'var(--border-h)' },
  outline:   { background: 'var(--bg-alt)', borderColor: 'var(--border-h)' },
  ghost:     { background: 'var(--bg-alt)' },
  danger:    { borderColor: 'rgba(220,77,77,0.42)' },
};

export function Button({
  children, onClick, variant = 'primary', style, disabled, icon: Icon, loading,
}: {
  children: React.ReactNode;
  onClick?: (e?: any) => void;
  variant?: Variant;
  style?: React.CSSProperties;
  disabled?: boolean;
  icon?: any;
  loading?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const inactive = disabled || loading;

  return (
    <button
      onClick={onClick}
      disabled={inactive}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        minHeight: 44, padding: '0 18px', borderRadius: 10, fontSize: 13, fontWeight: 800,
        cursor: inactive ? 'not-allowed' : 'pointer',
        opacity: inactive ? 0.58 : 1,
        transform: hovered && !inactive ? 'translateY(-1px)' : 'none',
        transition: 'all 150ms ease',
        fontFamily: "var(--font-sans)",
        whiteSpace: 'nowrap',
        ...VARIANTS[variant],
        ...(hovered && !inactive ? HOVER[variant] : {}),
        ...style,
      }}
    >
      {loading ? <Loader2 style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} /> : Icon && <Icon style={{ width: 14, height: 14 }} />}
      {children}
    </button>
  );
}
