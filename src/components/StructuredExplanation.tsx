import React, { useMemo } from 'react';
import { MathText } from '../lib/MathText';

export interface ExplanationSection {
  emoji: string;
  title: string;
  body: string;
}

const SECTION_CONFIG: Record<
  string,
  {
    label: string;
    defaultTitle: string;
    bg: string;
    border: string;
    badgeBg: string;
    badgeColor: string;
    accentBar: string;
  }
> = {
  '📌': {
    label: 'CORE CONCEPT',
    defaultTitle: 'Core Concept / Rule',
    bg: 'rgba(37, 99, 235, 0.05)',
    border: 'rgba(37, 99, 235, 0.2)',
    badgeBg: 'rgba(37, 99, 235, 0.12)',
    badgeColor: '#1d4ed8',
    accentBar: '#2563eb',
  },
  '💡': {
    label: 'WHY CORRECT',
    defaultTitle: 'Why Correct',
    bg: 'rgba(16, 185, 129, 0.05)',
    border: 'rgba(16, 185, 129, 0.2)',
    badgeBg: 'rgba(16, 185, 129, 0.12)',
    badgeColor: '#047857',
    accentBar: '#10b981',
  },
  '🔍': {
    label: 'DISTRACTORS & TRAPS',
    defaultTitle: 'Distractors / Traps',
    bg: 'rgba(245, 158, 11, 0.05)',
    border: 'rgba(245, 158, 11, 0.22)',
    badgeBg: 'rgba(245, 158, 11, 0.12)',
    badgeColor: '#b45309',
    accentBar: '#f59e0b',
  },
  '🎯': {
    label: 'QUICK TAKEAWAY',
    defaultTitle: 'Quick Takeaway',
    bg: 'rgba(139, 92, 246, 0.05)',
    border: 'rgba(139, 92, 246, 0.2)',
    badgeBg: 'rgba(139, 92, 246, 0.12)',
    badgeColor: '#6d28d9',
    accentBar: '#8b5cf6',
  },
};

const DEFAULT_CONFIG = {
  label: 'EXPLANATION',
  defaultTitle: 'Key Point',
  bg: 'rgba(100, 116, 139, 0.05)',
  border: 'rgba(100, 116, 139, 0.2)',
  badgeBg: 'rgba(100, 116, 139, 0.12)',
  badgeColor: 'var(--text-sec)',
  accentBar: 'var(--border-h)',
};

export function parseStructuredExplanation(text: string): ExplanationSection[] | null {
  if (!text) return null;
  const emojiRegex = /([📌💡🔍🎯])/u;
  if (!emojiRegex.test(text)) return null;

  // Split on emojis while keeping the emoji with each segment
  const rawParts = text.split(/(?=[📌💡🔍🎯])/u).map((s) => s.trim()).filter(Boolean);
  if (rawParts.length <= 1 && !rawParts[0]?.match(/^[📌💡🔍🎯]/u)) return null;

  const sections: ExplanationSection[] = [];
  for (const part of rawParts) {
    const emojiMatch = part.match(/^([📌💡🔍🎯])\s*/u);
    if (!emojiMatch) {
      if (sections.length > 0) {
        sections[sections.length - 1].body += '\n' + part;
      }
      continue;
    }

    const emoji = emojiMatch[1];
    const rest = part.slice(emojiMatch[0].length).trim();

    // Matches **Title:** or **Title**: or Title:
    const headerMatch = rest.match(/^(\*\*[^*]+?\*\*[:\s]*|[A-Za-z0-9\s/_\-&]+:)\s*([\s\S]*)$/);
    let title = '';
    let body = rest;

    if (headerMatch) {
      let rawTitle = headerMatch[1].trim();
      rawTitle = rawTitle.replace(/^\*\*|\*\*$/g, '').replace(/:$/, '').replace(/^\*\*|\*\*$/g, '').trim();
      title = rawTitle;
      body = headerMatch[2].trim();
    }

    sections.push({ emoji, title, body });
  }

  return sections.length > 0 ? sections : null;
}

interface StructuredExplanationProps {
  text: string;
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function StructuredExplanation({
  text,
  compact = false,
  className,
  style,
}: StructuredExplanationProps) {
  const sections = useMemo(() => parseStructuredExplanation(text), [text]);

  if (!text) return null;

  // Fallback for non-structured plain explanations
  if (!sections) {
    return (
      <div
        className={className}
        style={{
          fontSize: compact ? 12 : 13.5,
          lineHeight: compact ? 1.65 : 1.85,
          color: 'var(--text)',
          whiteSpace: 'pre-wrap',
          ...style,
        }}
      >
        <MathText text={text} />
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 8 : 10,
        ...style,
      }}
    >
      {sections.map((section, idx) => {
        const config = SECTION_CONFIG[section.emoji] || DEFAULT_CONFIG;
        const displayTitle = section.title || config.defaultTitle;

        return (
          <div
            key={idx}
            style={{
              background: config.bg,
              border: `1px solid ${config.border}`,
              borderLeft: `3.5px solid ${config.accentBar}`,
              borderRadius: compact ? 8 : 10,
              padding: compact ? '8px 11px' : '11px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: compact ? 4 : 6,
            }}
          >
            {/* Section Tag */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: compact ? 12 : 13.5, lineHeight: 1 }}>{section.emoji}</span>
              <span
                style={{
                  fontSize: compact ? 10 : 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: config.badgeColor,
                }}
              >
                {displayTitle}
              </span>
            </div>

            {/* Section Content */}
            <div
              style={{
                fontSize: compact ? 12 : 13.5,
                lineHeight: compact ? 1.6 : 1.75,
                color: 'var(--text)',
                fontFamily: 'var(--font-sans)',
              }}
            >
              <MathText text={section.body} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
