"""
Claim Verifier and Grounding Audit Service for ParikshaGPT.
Audit tool that checks whether precise factual claims in generated answers
(dates, percentages, growth rates, article numbers, names, model names, scheme names)
are directly backed by the retrieved EvidencePack.
"""
import re
from typing import List, Dict, Any, Optional
from ai_engine.types import EvidencePack, EvidenceItem


class ClaimVerifier:
    """
    Lightweight, deterministic factual claim verifier.
    Matches extracted precise factual claims against the EvidencePack
    to detect hallucinations, corpus typos, and unsupported extrapolations.
    """

    @staticmethod
    def audit_answer(answer: str, evidence_pack: EvidencePack) -> Dict[str, Any]:
        combined_evidence = " \n ".join([it.text for it in evidence_pack.items])
        lower_evidence = combined_evidence.lower()

        claims = []

        # 1. Percentages and growth rates (e.g. 2.1%, 3.6%, 5.7%)
        percentages = set(re.findall(r"\b\d+(?:\.\d+)?%", answer))
        for p in percentages:
            claims.append({
                "type": "percentage_or_rate",
                "value": p,
                "supported": p.lower() in lower_evidence
            })

        # 2. Plan periods & year spans (e.g. 1951-1956, 1969-74, 2007-12)
        year_spans = set(re.findall(r"\b(19\d\d|20\d\d)[-–—](\d{2,4})\b", answer))
        for y1, y2 in year_spans:
            val = f"{y1}-{y2}"
            # Also check alternative hyphen formats
            in_ev = (
                f"{y1}-{y2}".lower() in lower_evidence or
                f"{y1} - {y2}".lower() in lower_evidence or
                (y1 in combined_evidence and y2 in combined_evidence)
            )
            claims.append({
                "type": "year_span_or_period",
                "value": val,
                "supported": in_ev
            })

        # 3. Constitutional Articles (e.g. Article 32, Article 368)
        articles = set(re.findall(r"\bArticle\s+\d+[A-Z]?\b", answer, re.IGNORECASE))
        for art in articles:
            claims.append({
                "type": "constitutional_article",
                "value": art,
                "supported": art.lower() in lower_evidence
            })

        # 4. Economic / Planning Models (e.g. Harrod-Domar Model, Mahalanobis Model, Gadgil Yojana)
        model_matches = set(re.findall(r"\b([A-Z][a-zA-Z\.\-]+(?:\s+[A-Z][a-zA-Z\.\-]+)*\s+(?:Model|Yojana))\b", answer))
        for mm in model_matches:
            # Filter out generic words like "Growth Model" or "Soviet Model"
            if mm.lower() in ["the model", "growth model", "economic model", "development model", "soviet model"]:
                continue
            claims.append({
                "type": "economic_model",
                "value": mm,
                "supported": mm.lower() in lower_evidence
            })

        # 5. Key Economists, Leaders & Draftspersons
        known_figures = [
            "Harrod-Domar", "Mahalanobis", "P.C. Mahalanobis", "Sukhmoy Chakraborty",
            "Gadgil", "D.R. Gadgil", "Ashok Rudra", "Alon S. Manney", "Alan S. Manne",
            "John W. Miller", "John W. Mellor", "Pranav Mukherjee", "Pranab Mukherjee",
            "C. Rangarajan", "Prof. Rangarajan", "C Rangarajan", "Visvesvaraya",
            "Vishveshwaraiya", "Jai Prakash Narayan", "Jayaprakash Narayan",
            "M.N. Roy", "S.N. Agarwal", "Mannarayan"
        ]
        for fig in known_figures:
            if re.search(r"\b" + re.escape(fig) + r"\b", answer, re.IGNORECASE):
                claims.append({
                    "type": "key_figure_or_author",
                    "value": fig,
                    "supported": fig.lower() in lower_evidence
                })

        # 6. Specific pre-independence & interim plans
        plans = [
            "Bombay Plan", "People's Plan", "Peoples Plan", "Sarvodaya Plan",
            "Gandhian Plan", "Rolling Plan", "Plan Holiday", "Investment Yojana"
        ]
        for pl in plans:
            if re.search(r"\b" + re.escape(pl) + r"\b", answer, re.IGNORECASE):
                claims.append({
                    "type": "specific_plan_name",
                    "value": pl,
                    "supported": pl.lower() in lower_evidence
                })

        # Deduplicate claims by (type, value)
        unique_claims = []
        seen = set()
        for c in claims:
            k = (c["type"], c["value"].lower())
            if k not in seen:
                seen.add(k)
                unique_claims.append(c)

        total_claims = len(unique_claims)
        supported_claims = sum(1 for c in unique_claims if c["supported"])
        unsupported_claims = total_claims - supported_claims
        grounding_ratio = (supported_claims / total_claims) if total_claims > 0 else 1.0

        return {
            "total_claims": total_claims,
            "supported_claims": supported_claims,
            "unsupported_claims": unsupported_claims,
            "grounding_ratio": round(grounding_ratio, 3),
            "claims": unique_claims,
            "unsupported_items": [c for c in unique_claims if not c["supported"]],
        }
