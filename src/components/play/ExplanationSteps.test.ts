import { describe, expect, it } from 'vitest';
import { explanationSteps } from './ExplanationSteps';

describe('explanationSteps', () => {
  it('turns the four standard sections into labelled steps and a takeaway', () => {
    const text = [
      '📌 **Core Concept / Rule:** Article 243ZD covers District Planning Committees.',
      '💡 **Why Correct:** Four-fifths of members are elected.',
      '🔍 **Distractors / Traps:** Other fractions are wrong.',
      '🎯 **Quick Takeaway:** Remember the 4/5 rule.',
    ].join('\n');
    const parsed = explanationSteps(text);
    expect(parsed?.steps.map(s => s.label)).toEqual(['Key idea', 'Why this is right', 'Why the others are wrong']);
    expect(parsed?.steps[0].body).toBe('Article 243ZD covers District Planning Committees.');
    expect(parsed?.takeaway).toBe('Remember the 4/5 rule.');
  });

  it('labels a step-by-step section as such', () => {
    const parsed = explanationSteps('📌 **Key Concept / Rule:** Net change formula.\n\n💡 **Step-by-Step Explanation:**\nLength +5%.\nBreadth -4%.');
    expect(parsed?.steps[1].label).toBe('Step by step');
    expect(parsed?.steps[1].body).toBe('Length +5%.\nBreadth -4%.');
    expect(parsed?.takeaway).toBeNull();
  });

  it('returns null for plain text so it can be shown as paragraphs', () => {
    expect(explanationSteps('The answer is B because the assembly took three years.')).toBeNull();
  });
});
