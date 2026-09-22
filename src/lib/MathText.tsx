import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}

interface Segment {
  type: 'text' | 'math';
  content: string;
  isBlock?: boolean;
}

function renderFormattedText(content: string, keyPrefix: string | number) {
  if (!content) return null;
  // Match bold (**text**) or italic (*text*)
  const tokens = content.split(/(\*\*[^\*]+?\*\*|\*[^\*\n]+?\*)/g);
  return tokens.map((token, i) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return <strong key={`${keyPrefix}-${i}`} className="pat-strong">{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length >= 2) {
      return <em key={`${keyPrefix}-${i}`}>{token.slice(1, -1)}</em>;
    }
    return <React.Fragment key={`${keyPrefix}-${i}`}>{token}</React.Fragment>;
  });
}

/**
 * Parses text containing LaTeX math notation ($...$ or $$...$$) and renders
 * it cleanly using KaTeX with robust fallbacks for plain-text readability,
 * and renders basic markdown bold/italic for non-math text.
 */
export function MathText({ text, className, style }: MathTextProps) {
  const segments = useMemo(() => {
    if (!text) return [];

    // Split on $$...$$ (block math) and $...$ (inline math)
    const regex = /(\$\$[\s\S]*?\$\$|\$(?!\$)[^\$\n]+?\$)/g;
    const result: Segment[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result.push({
          type: 'text',
          content: text.slice(lastIndex, match.index),
        });
      }

      const token = match[0];
      const isBlock = token.startsWith('$$');
      const formula = isBlock ? token.slice(2, -2) : token.slice(1, -1);

      result.push({
        type: 'math',
        content: formula.trim(),
        isBlock,
      });

      lastIndex = match.index + token.length;
    }

    if (lastIndex < text.length) {
      result.push({
        type: 'text',
        content: text.slice(lastIndex),
      });
    }

    return result;
  }, [text]);

  if (!text) return null;

  // Fast path: no math delimiters present at all
  if (segments.length === 1 && segments[0].type === 'text') {
    return <span className={className} style={style}>{renderFormattedText(segments[0].content, 'single')}</span>;
  }

  return (
    <span className={className} style={{ ...style, display: 'inline' }}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{renderFormattedText(seg.content, idx)}</React.Fragment>;
        }

        try {
          // Normalize common formula quirks before rendering
          let cleanFormula = seg.content;
          // Clean empty degree markers or stray double backslashes
          cleanFormula = cleanFormula.replace(/\\{2,}/g, '\\');

          const html = katex.renderToString(cleanFormula, {
            displayMode: seg.isBlock,
            throwOnError: false,
            strict: false,
          });

          return (
            <span
              key={idx}
              className={`katex-rendered-wrapper ${seg.isBlock ? 'katex-block' : 'katex-inline'}`}
              dangerouslySetInnerHTML={{ __html: html }}
              style={{
                display: seg.isBlock ? 'block' : 'inline-block',
                margin: seg.isBlock ? '8px 0' : '0 2px',
                verticalAlign: seg.isBlock ? 'baseline' : 'middle',
              }}
            />
          );
        } catch {
          // Graceful fallback: render clean text
          const fallback = seg.content
            .replace(/\\dfrac|\\frac/g, '')
            .replace(/\\circ/g, '°')
            .replace(/\\times/g, '×')
            .replace(/\\ne(?:q)?/g, '≠')
            .replace(/\\le(?:q)?/g, '≤')
            .replace(/\\ge(?:q)?/g, '≥');
          return <span key={idx}>{fallback}</span>;
        }
      })}
    </span>
  );
}

