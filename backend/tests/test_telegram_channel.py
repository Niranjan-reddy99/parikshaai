"""Tests for the Telegram post builders (telegram_channel.py): limits, escaping, layout."""
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import telegram_channel as tc

DAY = date(2026, 12, 14)


def item(rank, *, te=True, hidden=False, headline=None, tags=("UPSC", "TGPSC", "APPSC")):
    en = {
        "headline": headline or f"Story {rank} headline about **Parliament** & <budget>",
        "facts": [f"Fact one of story {rank}", "Fact two"],
        "key_fact": {"label": "Key number", "value": f"{rank * 10}%"},
        "exam_angle": "Useful for polity. Second sentence.",
        "syllabus": {"subject": "Polity", "topic": "Parliament & State Legislature", "pyqs": 101},
    }
    row = {"id": f"item-{rank}", "rank": rank, "category": "polity", "tags": list(tags), "hidden": hidden, "en": en}
    if te:
        row["te"] = {"headline": f"కథ {rank} శీర్షిక", "facts": ["వాస్తవం"], "key_fact": {"label": "ముఖ్య సంఖ్య", "value": f"{rank}"}}
    return row


def mcq(rank, *, question=None, answer="B", te=True, item_rank=None):
    row = {
        "id": f"mcq-{rank}", "rank": rank, "item_rank": item_rank or rank, "answer": answer,
        "en": {"question": question or f"Which statement about story {rank} is correct?",
               "options": {"A": "Option A", "B": "Option B", "C": "Option C", "D": "Option D"},
               "explanation": "Because the **bill** was passed in 2026. It changes the rules."},
    }
    if te:
        row["te"] = {"question": f"కథ {rank} గురించి ఏది సరైనది?",
                     "options": {"A": "ఎ", "B": "బి", "C": "సి", "D": "డి"},
                     "explanation": "ఎందుకంటే బిల్లు ఆమోదించబడింది."}
    return row


# ── text helpers ─────────────────────────────────────────────────────────────

def test_tg_len_counts_utf16_units():
    assert tc.tg_len("abc") == 3
    assert tc.tg_len("📰") == 2           # outside the BMP: two UTF-16 units
    assert tc.tg_len("తె") == 2


def test_esc_and_rich_make_text_safe_html():
    assert tc.esc('<b>"x" & y</b>') == "&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;"
    assert tc.rich("A **bold** <i>") == "A <b>bold</b> &lt;i&gt;"
    assert tc.plain("A **bold**  word\n\n next") == "A bold word\nnext"


def test_fit_explanation_keeps_whole_sentences_under_200():
    text = "First sentence is short. " + "Second sentence is much longer " * 10 + "end."
    out = tc.fit_explanation(text)
    assert out == "First sentence is short."
    long_word = "x" * 500
    cut = tc.fit_explanation(long_word)
    assert tc.tg_len(cut) <= tc.POLL_EXPLANATION_LIMIT and cut.endswith("…")


def test_site_link_has_telegram_utm():
    query = parse_qs(urlparse(tc.site_link("/current-affairs/2026-12-14", "ca_post")).query)
    assert query == {"utm_source": ["telegram"], "utm_medium": ["social"], "utm_campaign": ["ca_post"]}


def test_hashtags_order_and_cleaning():
    assert tc.hashtags(["UPSC", "appsc", "TGPSC", "UPSC", "x-y"]) == "#TGPSC #APPSC #UPSC #XY"


# ── current affairs post ────────────────────────────────────────────────────

def test_ca_post_top_five_both_languages_escaped():
    items = [item(r) for r in range(1, 8)]
    steps = tc.build_ca_post(DAY, items, lang="both", channel_username="@parikshagpt")
    assert len(steps) == 1 and steps[0]["type"] == "text"
    body = steps[0]["html"]
    for rank in range(1, 6):
        assert f"Story {rank} headline" in body
    assert "Story 6 headline" not in body
    assert "కథ 1 శీర్షిక" in body and "కరెంట్ అఫైర్స్" in body
    assert "&lt;budget&gt;" in body and "<budget>" not in body
    assert "Parliament" in body and "**" not in body
    assert "📌 Key number: 10%" in body
    assert "#TGPSC #APPSC #UPSC" in body
    assert "utm_source=telegram" in body
    assert "All 7 stories" in body
    buttons = steps[0]["buttons"]
    assert buttons[0][0]["url"].startswith("https://parikshagpt.in/current-affairs/2026-12-14?")
    assert "t.me%2Fparikshagpt" in buttons[1][0]["url"]


def test_ca_post_english_only_when_no_telugu_or_setting():
    no_te = tc.build_ca_post(DAY, [item(1, te=False)], lang="both")[0]["html"]
    assert "కరెంట్" not in no_te and "క్విజ్" not in no_te
    en_only = tc.build_ca_post(DAY, [item(1)], lang="en")[0]["html"]
    assert "కథ" not in en_only


def test_ca_post_skips_hidden_and_has_no_share_without_username():
    steps = tc.build_ca_post(DAY, [item(1, hidden=True), item(2)], lang="en")
    assert "Story 1 headline" not in steps[0]["html"]
    assert len(steps[0]["buttons"]) == 1
    assert tc.build_ca_post(DAY, [item(1, hidden=True)], lang="en") == []


def test_ca_post_shrinks_to_fit_one_message():
    items = [item(r, headline=("Very long headline " * 40) + str(r)) for r in range(1, 6)]
    body = tc.build_ca_post(DAY, items, lang="both")[0]["html"]
    assert tc.visible_len(body) <= tc.TEXT_BUDGET


# ── quizzes ──────────────────────────────────────────────────────────────────

def _check_poll(step):
    assert step["type"] == "poll"
    assert 0 < tc.tg_len(step["question"]) <= tc.POLL_QUESTION_LIMIT
    assert len(step["options"]) == 4
    assert all(0 < tc.tg_len(o) <= tc.POLL_OPTION_LIMIT for o in step["options"])
    assert tc.tg_len(step.get("explanation", "")) <= tc.POLL_EXPLANATION_LIMIT
    assert 0 <= step["correct"] <= 3


def test_short_mcq_is_one_poll_with_both_languages():
    steps = tc.build_ca_quiz(DAY, [mcq(1)], lang="both")
    assert [s["type"] for s in steps] == ["text", "poll", "text"]
    poll = steps[1]
    _check_poll(poll)
    assert poll["question"].startswith("Q1. Which statement")
    assert "కథ 1" in poll["question"]
    assert poll["options"][0] == "Option A / ఎ"
    assert poll["correct"] == 1
    assert poll["explanation"] == "Because the bill was passed in 2026. It changes the rules."
    assert poll["snapshot"] == {"question": "Which statement about story 1 is correct?",
                                "options": ["Option A", "Option B", "Option C", "Option D"], "correct": 1}
    assert "utm_campaign=ca_quiz" in steps[-1]["html"]


def test_long_question_goes_as_text_then_short_poll_never_cut():
    long_question = "Consider the following statements about the new law: " + " ".join(
        f"{n}. Statement number {n} says something long and detailed about the Act." for n in range(1, 8))
    steps = tc.build_ca_quiz(DAY, [mcq(1, question=long_question, te=False)], lang="both")
    assert [s["type"] for s in steps] == ["text", "text", "poll", "text"]
    text, poll = steps[1], steps[2]
    assert text["ref"] == "mcq:mcq-1:text"
    assert "Statement number 7 says something long" in text["html"]
    assert "A) Option A" in text["html"]
    _check_poll(poll)
    assert poll["question"] == "Q1 ⬆️ Choose the correct answer"
    assert poll["options"][1] == "B) Option B"


def test_quiz_drops_excluded_and_unusable_and_renumbers():
    bad = mcq(3, answer="Z")
    steps = tc.build_ca_quiz(DAY, [mcq(1), mcq(2), bad, mcq(4)], lang="en", excluded=["mcq:mcq-2"])
    polls = [s for s in steps if s["type"] == "poll"]
    assert tc.poll_refs(steps) == ["mcq:mcq-1", "mcq:mcq-4"]
    assert polls[1]["question"].startswith("Q2. ")
    assert "2 questions" in steps[0]["html"]
    assert tc.build_ca_quiz(DAY, [mcq(1)], excluded=["mcq:mcq-1"]) == []


def test_pyq_quiz_shows_source_and_intro():
    questions = [{"id": "q1", "question": "Who was the first Speaker of the Telangana Assembly?",
                  "options": ["Madhusudhana Chary", "Padma Rao", "Swamy Goud", "Pocharam"], "correct": 0,
                  "explanation": "S. Madhusudhana Chary was elected in 2014.", "exam_name": "TSPSC GROUP 2",
                  "exam_year": 2023}]
    steps = tc.build_pyq_quiz(date(2026, 12, 15), questions)
    assert "Past Exam Questions · 15 Dec 2026" in steps[0]["html"]
    _check_poll(steps[1])
    assert "(TSPSC GROUP 2, 2023)" in steps[1]["question"]
    assert steps[1]["ref"] == "pyq:q1"
    assert tc.pyq_source({"exam_name": "UPSC 2019", "exam_year": 2019}) == "UPSC 2019"


def test_weekly_hides_answers_behind_spoiler():
    polls = [{"question": "Q <one>", "options": ["a", "b", "c", "d"], "correct": 2, "total_voters": 10,
              "correct_votes": 3}]
    steps = tc.build_weekly(DAY, polls)
    body = steps[-1]["html"]
    assert "<tg-spoiler>C) c</tg-spoiler>" in body
    assert "30% got it right" in body
    assert "Q &lt;one&gt;" in body
    assert steps[-1]["buttons"][0][0]["text"] == "📚 Practise free"
    assert tc.build_weekly(DAY, []) == []


def test_weekly_splits_into_messages_that_fit():
    polls = [{"question": "Long question " * 60, "options": ["a" * 90] * 4, "correct": 0, "total_voters": 5,
              "correct_votes": 1} for _ in range(5)]
    steps = tc.build_weekly(DAY, polls)
    assert len(steps) > 1
    assert all(tc.visible_len(s["html"]) <= tc.TEXT_BUDGET for s in steps)


# ── previews ─────────────────────────────────────────────────────────────────

def test_preview_marks_answer_and_fits():
    steps = tc.build_ca_quiz(DAY, [mcq(n) for n in range(1, 6)], lang="both")
    now = datetime(2026, 12, 14, 12, 40, tzinfo=timezone.utc)
    messages = tc.preview_messages("ca_quiz", datetime(2026, 12, 14, 13, 30, tzinfo=timezone.utc), steps, now)
    assert messages[0].startswith("👀 <b>PREVIEW · Current affairs quiz</b>")
    assert "at 7:00 PM, only if you tap Approve" in messages[0]
    joined = "\n".join(messages)
    assert "• Option B / బి ✅" in joined
    assert all(tc.visible_len(m) <= tc.TEXT_BUDGET for m in messages)
    late = tc.preview_messages("ca_post", now - timedelta(minutes=5), steps[:1], now)
    assert "as soon as you approve" in late[0]
    tomorrow = tc.preview_messages("pyq_quiz", now + timedelta(hours=14), steps[:1], now)
    assert "at 8:10 AM on 15 Dec 2026" in tomorrow[0]


# ── question-bank text ───────────────────────────────────────────────────────

def test_match_question_written_as_two_lists():
    raw = ('Match the following schemes.\n__MATCH__:{"col1": ["Kalyana Lakshmi", "B. Kanti Velugu"], '
           '"col2": ["2014", "2018"]}')
    assert tc.bank_question_text(raw) == (
        "Match the following schemes.\nList I:\nA. Kalyana Lakshmi\nB. Kanti Velugu\nList II:\n1. 2014\n2. 2018")


def test_bank_questions_that_cannot_be_text_are_dropped():
    assert tc.bank_question_text('Match these.\n__MATCH__:{"col1": [], "col2": ["x"]}') is None
    assert tc.bank_question_text("Match these.\n__MATCH__:{broken") is None
    assert tc.bank_question_text("Find $x^2$ when x = 3") is None
    assert tc.bank_question_text("See figure __DIAGRAM__:{}") is None
    assert tc.bank_question_text("Who was the first Speaker?\n") == "Who was the first Speaker?"


def test_short_explanation_takes_the_why_correct_part():
    text = ("📌 **Core Concept / Rule:** DPSPs are guidelines.\n"
            "💡 **Why Correct:** DPSPs are non-justiciable and sit in Part IV (Articles 36-51).\n"
            "🔍 **Distractors / Traps:** The others are wrong.")
    assert tc.short_explanation(text) == "DPSPs are non-justiciable and sit in Part IV (Articles 36-51)."
    assert tc.short_explanation("Plain **reason** here.") == "Plain reason here."
    assert tc.short_explanation(None) == ""


def test_option_same_in_both_languages_shows_once():
    row = mcq(1)
    row["te"]["options"] = {"A": "10.67%", "B": "12.44%", "C": "సి", "D": "డి"}
    row["en"]["options"] = {"A": "10.67%", "B": "12.44%", "C": "Option C", "D": "Option D"}
    poll = tc.build_ca_quiz(DAY, [row], lang="both")[1]
    assert poll["options"] == ["10.67%", "12.44%", "Option C / సి", "Option D / డి"]


def test_blank_lines_between_question_options_and_explanation():
    poll = tc.build_ca_quiz(DAY, [mcq(1)], lang="en")[1]
    preview = tc.step_preview(poll)
    assert "correct?</b>\n\n• Option A" in preview
    assert "• Option D\n\n💡 Because" in preview
    long_question = "Consider the following statements about the new law: " + " ".join(
        f"{n}. Statement number {n} says something long and detailed about the Act." for n in range(1, 8))
    text = tc.build_ca_quiz(DAY, [mcq(1, question=long_question, te=False)], lang="en")[1]["html"]
    assert "about the Act.\n\nA) Option A" in text
    weekly = tc.build_weekly(DAY, [{"question": "Q", "options": ["a", "b", "c", "d"], "correct": 0,
                                    "total_voters": 4, "correct_votes": 1}])[-1]["html"]
    assert "<b>1. Q</b>\n\nA) a" in weekly and "D) d\n\nAnswer:" in weekly


def test_preview_explains_why_a_long_question_comes_first_as_text():
    long_question = "Consider the following statements: " + " ".join(
        f"{n}. Statement number {n} says something long and detailed about the Act." for n in range(1, 8))
    steps = tc.build_ca_quiz(DAY, [mcq(1, question=long_question, te=False)], lang="en")
    preview = "\n".join(tc.preview_messages("ca_quiz", datetime(2026, 12, 14, 13, 30, tzinfo=timezone.utc), steps,
                                             datetime(2026, 12, 14, 12, 40, tzinfo=timezone.utc)))
    assert "📄 <i>Full question, sent as a message first" in preview
    assert "Full question" not in steps[1]["html"]       # only in the owner's preview, never the channel
