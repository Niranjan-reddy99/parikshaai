import type { CSSProperties } from 'react';

interface TypingDotsProps {
  color?: string;
  style?: CSSProperties;
}

export function TypingDots({ color = 'currentColor', style }: TypingDotsProps) {
  return (
    <span
      className="ui-typing-dots"
      role="status"
      aria-label="Typing"
      style={{ ...({ '--ui-typing-color': color } as CSSProperties), ...style }}
    >
      <span />
      <span />
      <span />
    </span>
  );
}
