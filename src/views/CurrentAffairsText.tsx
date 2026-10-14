import type { ReactNode } from "react";

// Emphasis only changes presentation of existing text. It does not add facts,
// mark answers correct, render HTML, or infer that a claim has been verified.
const importantTerms = /\b(?:Reserve Bank of India|Supreme Court|National Payments Corporation of India|Unified Payments Interface|Merchant Discount Rate|Person-to-Merchant|Election Commission of India|National Green Tribunal|National Security Act|Micro, Small, and Medium Enterprises|Micro, Small and Medium Enterprises|MSMEs|World Health Organization|International Agency for Research on Cancer|Fundamental Rights|preventive detention|green crackers|air-gapping|[A-Z][A-Z0-9]{1,11}(?:-[A-Z0-9]+)?)\b|₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s+(?:crore|lakh|million|billion))?|\b\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s+(?:crore|lakh|million|billion|kilometres|kilometers|km)\b|\b(?:\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}),?\s+\d{4}\b/g;

function emphasise(text: string, prefix: number): ReactNode[] {
  const parts: ReactNode[] = [];
  let end = 0;
  let count = 0;
  for (const match of text.matchAll(importantTerms)) {
    if (count >= 4) break;
    const at = match.index!;
    parts.push(text.slice(end, at));
    parts.push(<strong key={`${prefix}-${at}`}>{match[0]}</strong>);
    end = at + match[0].length;
    count++;
  }
  parts.push(text.slice(end));
  return parts;
}

export function CurrentAffairsText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  let index = 0;
  for (const match of text.matchAll(/\*\*([^*\n]{1,160})\*\*/g)) {
    parts.push(...emphasise(text.slice(end, match.index), index++));
    parts.push(<strong key={`explicit-${match.index}`}>{match[1]}</strong>);
    end = match.index! + match[0].length;
  }
  parts.push(...emphasise(text.slice(end), index));
  return <>{parts}</>;
}
