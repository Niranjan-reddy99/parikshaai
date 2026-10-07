"""
Context Resolver and Query Rewriting Service for ParikshaGPT.
Resolves conversational follow-ups, pronouns ('it', 'this', 'that'), and produces:
1. original_question: The exact user prompt (preserved for Gemini)
2. resolved_question: Standalone question resolving all conversational references
3. retrieval_query: Keyword-optimized search query for Discovery Engine
"""
import re
from typing import List, Dict, Any, Optional
from ai_engine.types import ContextResolutionResult

# Pronouns and anaphoric reference triggers
PRONOUN_TRIGGERS = [
    r"\b(it|this|that|they|them|these|those)\b",
    r"\b(why\s+does\s+that\s+happen)\b",
    r"\b(what\s+causes\s+it)\b",
    r"\b(which\s+article\s+deals\s+with\s+this)\b",
    r"\b(how\s+does\s+this\s+work)\b",
    r"\b(what\s+about\s+it)\b",
    r"\b(tell\s+me\s+more\s+about\s+it)\b",
    r"\b(previous\s+one|above\s+point|first\s+one|second\s+one)\b",
    r"\b(why\s+is\s+it\s+so)\b",
]

# Stop words to filter out when generating keyword-focused retrieval query
RETRIEVAL_STOP_WORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "in", "on", "at", "to", "for", "from", "by", "with", "about", "into",
    "through", "during", "before", "after", "above", "below", "to", "from",
    "up", "down", "in", "out", "on", "off", "over", "under", "again",
    "further", "then", "once", "here", "there", "when", "where", "why",
    "how", "all", "any", "both", "each", "few", "more", "most", "other",
    # Negations are deliberately retained: dropping "no", "not", "except",
    # or "incorrect" can invert the meaning of an exam question.
    "some", "such", "only", "own", "same", "so",
    "than", "too", "very", "s", "t", "can", "will", "just", "don", "should",
    "now", "tell", "me", "give", "please", "want", "explain", "overview",
    "notes", "civil", "services", "upsc", "aspirant", "student", "briefly"
}


class ContextResolver:
    """
    Intelligently resolves conversation context and optimizes retrieval queries
    without distorting the original student query.
    """

    @staticmethod
    def resolve_context(
        prompt: str,
        conversation_history: Optional[List[Dict[str, Any]]] = None
    ) -> ContextResolutionResult:
        original = prompt.strip()
        history = conversation_history or []
        lower_prompt = original.lower()

        # 1. Detect if the prompt contains pronouns or explicit follow-up connectives
        # Guard: Check if the prompt introduces a NEW standalone topic (e.g. "about this topic called X", "concept of Y")
        is_new_topic_intro = bool(re.search(
            r"\b(?:topic\s+(?:called|named|is|as|of)|concept\s+(?:called|named|is|as|of)|about\s+(?:this\s+|the\s+)?topic|subject\s+of)\b",
            lower_prompt
        ))

        has_pronoun = False
        resolved_pronouns = []
        if not is_new_topic_intro:
            for pat in PRONOUN_TRIGGERS:
                m = re.search(pat, lower_prompt)
                if m:
                    has_pronoun = True
                    resolved_pronouns.append(m.group(0))

        # Only treat as a conversational follow-up if it explicitly starts with a connective
        is_connective_followup = bool(re.match(
            r"^(and\b|what\s+about\b|how\s+about\b|tell\s+me\s+more\b|tell\s+more\b|why\s+so\b|how\s+so\b|more\s+on\b|more\s+questions?\b|give\s+me\s+more\b|give\s+more\b|another\b|next\b|what\s+else\b|also\b|what\s+causes\b|how\s+does\b)",
            lower_prompt
        )) and bool(history) and not is_new_topic_intro

        resolved_question = original
        context_used = False
        inferred_topic = ""

        # 2. Extract context from previous turns ONLY if it is a true pronoun or connective follow-up
        if (has_pronoun or is_connective_followup) and history:
            prev_user_queries = [
                m.get("content", "") for m in history
                if m.get("role") in ["user", "human"] and m.get("content")
            ]
            prev_assistant_replies = [
                m.get("content", "") for m in history
                if m.get("role") in ["assistant", "agent", "model"] and m.get("content")
            ]

            prior_subject = ""
            # Look at the most recent user turn first
            if prev_user_queries:
                last_user_query = prev_user_queries[-1]
                # Strip question words to find core subject
                clean_prior = re.sub(
                    r"\b(give\s+me\s+more\s+questions?\s+on|give\s+me\s+questions?\s+on|questions?\s+on|practice\s+questions?\s+on|what\s+is|explain|tell\s+me\s+about|notes\s+on|who\s+was|why\s+is|how\s+to)\b",
                    "",
                    last_user_query,
                    flags=re.IGNORECASE
                ).strip(" ?.,!")
                if len(clean_prior) > 2:
                    prior_subject = clean_prior

            # If still empty, check assistant heading
            if not prior_subject and prev_assistant_replies:
                last_reply = prev_assistant_replies[-1]
                # Look for markdown bold headers or bullet topics
                heading_match = re.search(r"\*\*(.*?)\*\*", last_reply)
                if heading_match:
                    raw_h = heading_match.group(1).strip()
                    # Strip exam questions banner if present
                    raw_h = re.sub(r"Official Exam Questions:\s*", "", raw_h, flags=re.IGNORECASE)
                    raw_h = re.sub(r"\(Questions\s+\d+.*?$", "", raw_h, flags=re.IGNORECASE).strip()
                    prior_subject = raw_h

            if prior_subject:
                context_used = True
                inferred_topic = prior_subject

                # Substitute pronouns cleanly
                # E.g. "What causes it?" -> "What causes inflation?"
                if re.search(r"\b(what\s+causes\s+it)\b", lower_prompt):
                    resolved_question = f"What causes {prior_subject}?"
                elif re.search(r"\b(why\s+does\s+that\s+happen)\b", lower_prompt):
                    resolved_question = f"Why does {prior_subject} happen?"
                elif re.search(r"\b(which\s+article\s+deals\s+with\s+this)\b", lower_prompt):
                    resolved_question = f"Which article of the Indian Constitution deals with {prior_subject}?"
                elif re.search(r"\b(how\s+does\s+this\s+work)\b", lower_prompt):
                    resolved_question = f"How does {prior_subject} work?"
                elif re.search(r"\b(more\s+questions?|give\s+more|give\s+me\s+more|next\s+questions?)\b", lower_prompt):
                    resolved_question = f"Questions on {prior_subject}"
                elif re.match(r"^(what\s+about|how\s+about|more\s+on|and)\b", lower_prompt):
                    resolved_question = f"{original} in relation to {prior_subject}"
                else:
                    # General substitution of 'it', 'this', 'that'
                    replaced = re.sub(r"\b(it|this|that)\b", prior_subject, original, flags=re.IGNORECASE)
                    if replaced.lower() != original.lower():
                        resolved_question = replaced
                    elif is_connective_followup:
                        resolved_question = f"{original} in relation to {prior_subject}"

        # If no history context, infer topic from prompt itself
        if not inferred_topic:
            clean_topic = re.sub(
                r"\b(what\s+is|explain|tell\s+me\s+about|give\s+me|compare|difference\s+between|notes\s+on|who\s+was|who\s+is)\b",
                "",
                resolved_question,
                flags=re.IGNORECASE
            ).strip(" ?.,!")
            # Take first clean clause without chopping words
            first_clause = clean_topic.split(",")[0].strip()
            inferred_topic = first_clause if first_clause else resolved_question[:80].strip()

        # 3. Determine intent & complexity
        intent = "conceptual"
        complexity = "conceptual"
        lower_resolved = resolved_question.lower()

        # Check for explicit practice requests first
        if any(w in lower_resolved for w in ["questions on", "mcqs", "pyqs", "practice questions", "practice mcq", "solve questions", "more questions"]):
            intent = "practice_question"
            complexity = "simple_factual"
        # Check for syllabus, strategy, or high-yield topic inquiries
        elif re.search(r"\b(important|key|high[- ]yield|priority|core)\s+(topics?|chapters?|areas?|themes?|syllabus|concepts?)\b", lower_resolved) or \
             re.search(r"\b(topics?\s+(?:on|in|of)|syllabus\s+(?:for|of)|what\s+to\s+study|how\s+to\s+prepare|strategy\s+for|weightage\s+(?:of|for)|roadmap\s+(?:for|of)|what\s+should\s+i\s+(?:prepare|study))\b", lower_resolved):
            intent = "syllabus_strategy"
            complexity = "syllabus_strategy"
        elif any(w in lower_resolved for w in ["compare", "difference between", "distinction", "versus", " vs "]):
            intent = "comparison"
            complexity = "comparison"
        elif any(w in lower_resolved for w in ["all 12", "timeline", "chronology", "sequence", "five year plans", "table", "rulers in order"]):
            intent = "broad_sequence"
            complexity = "broad_sequence"
        elif any(w in lower_resolved for w in ["when was", "which year", "who founded", "headquarters", "percentage", "model of"]):
            intent = "factual"
            complexity = "simple_factual"

        # 4. Construct keyword-focused retrieval query for Discovery Engine
        # Keep original nouns and verbs, remove conversational filler
        words = re.sub(r"[^a-zA-Z0-9\s]", " ", resolved_question).split()
        keywords = []
        seen_kw = set()
        for w in words:
            wl = w.lower()
            if wl not in RETRIEVAL_STOP_WORDS and len(wl) > 2 and wl not in seen_kw:
                keywords.append(w)
                seen_kw.add(wl)

        retrieval_query = " ".join(keywords) if keywords else resolved_question

        return ContextResolutionResult(
            original_question=original,
            resolved_question=resolved_question,
            retrieval_query=retrieval_query,
            topic=inferred_topic,
            intent=intent,
            complexity=complexity,
            requires_retrieval=(intent != "practice_question"),
            context_used=context_used,
            resolved_pronouns=resolved_pronouns,
        )
