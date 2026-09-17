import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import {
  StructuredExplanation,
  parseStructuredExplanation,
} from './StructuredExplanation';

describe('StructuredExplanation', () => {
  const combinedInput =
    '📌 **Core Concept / Rule:** International defence agreements involve specific quantities of military hardware. 💡 **Why Correct:** India and France signed an inter-governmental agreement in 2016 for the purchase of 36 Rafale fighter jets. 🔍 **Distractors / Traps:** Other numbers represent different defence deals or are incorrect figures for Rafale. 🎯 **Quick Takeaway:** Remember key figures in major defence procurement deals.';

  it('parses combined single-line explanation into 4 distinct sections', () => {
    const sections = parseStructuredExplanation(combinedInput);
    expect(sections).not.toBeNull();
    expect(sections).toHaveLength(4);

    expect(sections![0].emoji).toBe('📌');
    expect(sections![0].title).toBe('Core Concept / Rule');
    expect(sections![0].body).toBe(
      'International defence agreements involve specific quantities of military hardware.'
    );

    expect(sections![1].emoji).toBe('💡');
    expect(sections![1].title).toBe('Why Correct');
    expect(sections![1].body).toContain('36 Rafale fighter jets');

    expect(sections![2].emoji).toBe('🔍');
    expect(sections![2].title).toBe('Distractors / Traps');

    expect(sections![3].emoji).toBe('🎯');
    expect(sections![3].title).toBe('Quick Takeaway');
  });

  it('renders all 4 segregated section cards with titles and bodies', () => {
    render(<StructuredExplanation text={combinedInput} />);

    expect(screen.getByText('Core Concept / Rule')).toBeDefined();
    expect(screen.getByText('Why Correct')).toBeDefined();
    expect(screen.getByText('Distractors / Traps')).toBeDefined();
    expect(screen.getByText('Quick Takeaway')).toBeDefined();

    expect(
      screen.getByText(/International defence agreements involve specific quantities/)
    ).toBeDefined();
    expect(screen.getByText(/India and France signed an inter-governmental agreement/)).toBeDefined();
  });

  it('gracefully falls back to plain text rendering for non-structured text', () => {
    const plainText = 'The Battle of Plassey was fought in 1757.';
    const sections = parseStructuredExplanation(plainText);
    expect(sections).toBeNull();

    render(<StructuredExplanation text={plainText} />);
    expect(screen.getByText(plainText)).toBeDefined();
  });
});
