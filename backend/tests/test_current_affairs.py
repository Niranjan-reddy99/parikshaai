"""Tests for daily current affairs: the build steps (current_affairs.py) and the
API (routers/current_affairs.py). Gemini and the news sites are faked."""
import json
from datetime import date, datetime, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import current_affairs as ca
from routers import current_affairs as mod
from tests.conftest import ExecuteResult

DAY = date(2026, 12, 7)

def _rss(*items):
    body = "".join(
        f"<item><title>{t}</title><description>{d}</description><link>{l}</link>"
        f"<pubDate>{when}</pubDate>{extra}</item>"
        for t, d, l, when, extra in items
    )
    return f'<?xml version="1.0"?><rss><channel>{body}</channel></rss>'


NOW = "Sun, 07 Dec 2026 10:00:00 +0530"
FEEDS = {
    "pib": _rss(
        ("Cabinet approves PM-SETU scheme with outlay of Rs 1,500 crore",
         "The Union Cabinet on Sunday approved the scheme for 1,000 ITIs.", "https://pib.gov.in/release/1", NOW, ""),
        ("Old story from last week", "x", "https://pib.gov.in/release/0", "Mon, 01 Dec 2026 10:00:00 +0530", ""),
    ),
    "hindu": _rss(
        ("Andhra Pradesh signs MoU for green hydrogen hub at Kakinada",
         "The state signed an MoU worth Rs 12,000 crore.", "https://www.thehindu.com/ap/1", NOW, ""),
        ("Hyderabad Metro phase 2 gets nod for 76 km",
         "The State approved 76 km of new lines.", "https://telanganatoday.com/ts/2", NOW, ""),
    ),
    "gnews": _rss(
        ("AP inks Rs 12,000 crore green hydrogen deal for Kakinada - Deccan Chronicle",
         "x", "https://news.google.com/rss/articles/abc", NOW,
         '<source url="https://www.deccanchronicle.com">Deccan Chronicle</source>'),
    ),
    "rbi": _rss(
        ("RBI keeps repo rate unchanged at 5.5 per cent", "The MPC kept the repo rate at 5.5 per cent.",
         "https://www.rbi.org.in/pr/1", NOW, ""),
        ("Monetary policy statement", "Stance remains neutral.", "https://www.rbi.org.in/pr/2", NOW, ""),
    ),
}
TEST_FEEDS = [("PIB", "pib", "official"), ("The Hindu", "hindu", "news"),
              ("Google News", "gnews", "news"), ("RBI", "rbi", "official")]


# ── pure helpers ─────────────────────────────────────────────────────────────

def test_extract_json_handles_fences_and_prose():
    assert ca.extract_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert ca.extract_json('Here you go: [1, 2] thanks') == [1, 2]
    with pytest.raises(ValueError):
        ca.extract_json("no json here")


def test_numbers_check_catches_invented_figures():
    evidence = "The outlay is Rs 1,500 crore for 1,000 ITIs over 5 years."
    assert ca.unsupported_numbers("Outlay ₹1,500 crore for **1000** ITIs", evidence) == set()
    assert ca.unsupported_numbers("Outlay ₹2,500 crore", evidence) == {"2500"}
    # single digits are not checked (5 years, Article 3 etc. are too noisy)
    assert ca.unsupported_numbers("over 7 years", evidence) == set()


def test_parse_feed_and_time_window():
    rows, report, errors = ca.collect_feed_items([("PIB", "pib", "official")], DAY, lambda url, t: FEEDS[url])
    titles = [r["title"] for r in rows]
    assert "Old story from last week" not in titles
    assert len(rows) == 1 and report["PIB"] == 1


def test_tags_are_normalised_and_ordered():
    assert ca.order_tags(["Police", "TSPSC", "UPSC", "junk"]) == ["UPSC", "TGPSC", "Police"]


def test_state_news_is_tagged_only_for_its_own_state():
    assert ca.tags_for("telangana", ["UPSC", "APPSC", "TGPSC"]) == ["TGPSC"]
    assert ca.tags_for("andhra-pradesh", ["UPSC", "APPSC", "TGPSC", "Police"]) == ["APPSC", "Police"]
    assert ca.tags_for("andhra-pradesh", []) == ["APPSC"]
    assert ca.tags_for("economy", ["UPSC", "APPSC", "TGPSC"]) == ["UPSC", "APPSC", "TGPSC"]
    assert ca.tags_for("national", []) == ["UPSC", "APPSC", "TGPSC"]


def test_more_cards_are_written_than_published():
    assert ca.SHORTLIST_SIZE >= ca.WRITE_MAX > ca.MAX_CARDS >= ca.TARGET_CARDS
    assert ca.SHORTLIST_NATIONAL >= 2 * ca.NATIONAL_CARDS and ca.SHORTLIST_STATE >= 2 * ca.STATE_CARDS


def test_official_domains():
    assert ca.is_official("https://www.pib.gov.in/x")
    assert ca.is_official("ap.nic.in")
    assert not ca.is_official("thehindu.com")


def test_publish_time_is_six_pm_ist():
    assert ca.publish_at_for(DAY).isoformat() == "2026-12-07T18:00:00+05:30"



# ── full build with a fake Gemini ────────────────────────────────────────────

def _card(pid, headline, facts, kf=None, category="schemes", syllabus=None, mains="", topics=None):
    return {
        "pid": pid, "category": category, "tags": ["UPSC", "APPSC", "TGPSC"],
        "headline": headline, "summary": headline + ".", "facts": facts,
        "key_fact": kf, "exam_angle": "Asked as a scheme-objective question.", "static_link": "",
        "syllabus": syllabus, "mains_question": mains, "context_topics": topics or [],
    }


# Intro text of Wikipedia articles, as the free API returns it.
WIKI = {
    "Industrial training institute": "Industrial training institutes (ITIs) are government training organisations in India "
        "that provide training in technical fields to students after Class 10, under the Directorate General of Training.",
    "Green hydrogen": "Green hydrogen is hydrogen produced by the electrolysis of water using electricity from renewable "
        "sources such as solar and wind power, so its production does not emit carbon dioxide.",
    "National Green Hydrogen Mission": "The National Green Hydrogen Mission is a programme of the Government of India "
        "launched in January 2023. It aims to make India a global hub for green hydrogen, with a target of producing "
        "5 million tonnes of green hydrogen a year by 2030.",
    "Repurchase agreement": "A repurchase agreement (repo) is a form of short-term borrowing. In India, the repo rate is "
        "the rate at which the Reserve Bank of India lends money to commercial banks; the reverse repo rate is the rate "
        "at which it borrows from them.",
    "Cash reserve ratio": "Cash reserve ratio (CRR) is the share of a bank's total deposits that it must keep with the "
        "central bank as cash reserves.",
    "Statutory liquidity ratio": "Statutory liquidity ratio (SLR) is the share of deposits that banks in India must keep "
        "in safe and liquid assets such as gold and government securities.",
    "Mercury": "Mercury may refer to: Mercury (planet), Mercury (element), Mercury (mythology) and many other things "
        "with that name in films, music and sport.",
}


def _wiki_get(url):
    from urllib.parse import parse_qs, urlparse
    q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    if "titles" in q:
        pages = [
            {"title": t, "extract": WIKI[t]} if t in WIKI else {"title": t, "missing": True}
            for t in q["titles"].split("|")
        ]
    elif q.get("generator") == "search":
        hit = next((t for t in WIKI if t.lower().startswith(q["gsrsearch"].lower())), None)
        pages = [{"title": hit, "extract": WIKI[hit]}] if hit else []
    else:
        return None
    return json.dumps({"query": {"pages": pages}})


CONTEXTS = {
    "PM-SETU": {"what": "ITIs are government institutes in India that train students in technical trades after Class 10.",
                "why": "Better ITIs mean more young people get industry-ready skills and jobs.",
                "related": [{"term": "DGT", "meaning": "The Directorate General of Training runs the ITI system."}]},
    "hydrogen": {"what": "Green hydrogen is made by splitting water with electricity from solar or wind power.",
                 "why": "It can cut fossil fuel imports and emissions; the Kakinada hub helps AP's industry.",
                 "related": [
                     {"term": "National Green Hydrogen Mission",
                      "meaning": "Launched in January 2023; target of 5 million tonnes a year by 2030."},
                     # invented figure: dropped by the code check
                     {"term": "Hydrogen fund", "meaning": "A ₹99,999 crore fund for hydrogen."},
                 ]},
    "repo rate": {"what": "The repo rate is the rate at which the RBI lends money to commercial banks.",
                  "why": "An unchanged rate keeps loan EMIs steady; a cut makes loans cheaper and a hike fights inflation.",
                  "related": [
                      {"term": "Reverse repo rate", "meaning": "The rate at which the RBI borrows from banks."},
                      {"term": "CRR", "meaning": "Share of deposits banks must keep as cash with the RBI."},
                      # the checker rejects this one
                      {"term": "SLR", "meaning": "Share of deposits kept in gold, cash or approved securities."},
                      # a current value the news does not give: dropped by the code check
                      {"term": "CRR now", "meaning": "CRR is 3.75 per cent today."},
                  ]},
}


class FakeLLM:
    def __init__(self):
        self.calls = []

    def __call__(self, prompt, *, model, json_mode=False, **kw):
        assert "grounded" not in kw, "no Google Search allowed"
        self.calls.append(model)
        if prompt.startswith("You choose"):
            ids = {}
            for line in prompt.splitlines():
                if line.startswith('{"id"'):
                    row = json.loads(line)
                    ids[row["title"]] = row["id"]
            pick = lambda word: [i for t, i in ids.items() if word in t]  # noqa: E731
            return ca.LLMResult(json.dumps({"picks": [
                {"ids": pick("PM-SETU"), "score": 9, "category": "schemes", "tags": ["UPSC", "APPSC", "TGPSC", "Police"]},
                {"ids": pick("hydrogen"), "score": 8, "category": "andhra-pradesh", "tags": ["APPSC"]},
                {"ids": pick("repo rate"), "score": 8, "category": "economy", "tags": ["UPSC", "APPSC", "TGPSC"]},
                {"ids": pick("Metro"), "score": 7, "category": "telangana", "tags": ["TGPSC"]},
                {"ids": pick("Monetary policy"), "score": 7, "category": "economy", "tags": ["UPSC"]},
                {"ids": pick("Old story"), "score": 3, "category": "national", "tags": ["UPSC"]},
            ]}))
        if prompt.startswith("Write today's"):
            cards = [
                _card("p1", "Cabinet approves PM-SETU for ITIs",
                      ["Outlay of **₹1,500 crore**", "Covers **1,000 ITIs**"], {"label": "Outlay", "value": "₹1,500 crore"},
                      syllabus={"subject": "Social Issues", "topic": "Education"},
                      mains="Examine how PM-SETU can improve the quality of skilling in ITIs.",
                      topics=["Industrial training institute"]),
                _card("p2", "AP signs green hydrogen MoU at Kakinada",
                      ["MoU worth **₹12,000 crore**", "Hub at **Kakinada**"], category="andhra-pradesh",
                      # a topic outside the list, and a Mains question with an invented number: both dropped
                      syllabus={"subject": "Economy", "topic": "Hydrogen Studies"},
                      mains="Discuss how 40,000 jobs from green hydrogen can change coastal Andhra Pradesh.",
                      topics=["Green hydrogen", "National Green Hydrogen Mission"]),
                _card("p3", "RBI keeps repo rate unchanged",
                      ["Repo rate at **5.5 per cent**", "Decision by the **MPC**"], category="economy",
                      syllabus={"subject": "Economy", "topic": "Money, Banking & Financial System"},
                      mains="Analyse why the RBI paused rate cuts despite slowing growth.",
                      # the last title is not a Wikipedia article: found by search instead
                      topics=["Repurchase agreement", "Cash reserve ratio", "Statutory liquidity"]),
                # one outlet only: dropped by the source rule
                _card("p4", "Hyderabad Metro phase 2 approved", ["**76 km** of new lines", "Approved by the **State**"],
                      category="telangana"),
                # second fact not in the source: dropped by the checker
                _card("p5", "RBI keeps neutral stance", ["Stance is **neutral**", "Next meeting in **February**"],
                      category="economy"),
                # invented number: dropped by the evidence check
                _card("p1", "Duplicate pid ignored", ["a", "b"]),
                _card("p6", "Creates 99,999 jobs", ["Creates **99,999 jobs**", "Another fact here"]),
            ]
            mcqs = [
                {"pid": "p1", "question": "What is the outlay of PM-SETU?",
                 "options": {"A": "₹1,500 crore", "B": "₹2,000 crore", "C": "₹500 crore", "D": "₹900 crore"},
                 "answer": "A", "explanation": "₹1,500 crore."},
                {"pid": "p3", "question": "Who decides the repo rate?",
                 "options": {"A": "Finance Ministry", "B": "MPC", "C": "SEBI", "D": "NITI Aayog"},
                 "answer": "C", "explanation": "Wrong answer on purpose."},
            ]
            return ca.LLMResult(json.dumps({"cards": cards, "mcqs": mcqs}))
        if prompt.startswith("You check"):
            assert "SOURCE TEXT" in prompt
            keys = [line.split(":", 1)[0] for line in prompt.split("LINES:")[1].split("SOURCE TEXT:")[0].strip().splitlines()]
            verdicts = {k: "supported" for k in keys}
            if "neutral stance" in prompt:
                verdicts["F2"] = "unsupported"
            if "Who decides" in prompt:
                verdicts["Q1"] = "unsupported"
            if "paused rate cuts" in prompt:
                verdicts["M"] = "unsupported"
            if "REFERENCE TEXT (Wikipedia)" in prompt:
                assert "C and R lines are background" in prompt
            for line in prompt.split("LINES:")[1].split("SOURCE TEXT:")[0].strip().splitlines():
                if line.startswith("R") and "SLR" in line:
                    verdicts[line.split(":", 1)[0]] = "unsupported"
            return ca.LLMResult(json.dumps({"verdicts": verdicts}))
        if prompt.startswith("You add background"):
            assert "REFERENCE TEXT" in prompt
            card_line = prompt.split("CARD:", 1)[1].split("\n", 1)[0]
            key = next(k for k in CONTEXTS if k in card_line)
            return ca.LLMResult(json.dumps(CONTEXTS[key], ensure_ascii=False))
        if prompt.startswith("Translate"):
            data = json.loads(prompt[prompt.index("{"):])
            for c in data["cards"]:
                c["headline"] = "తెలుగు " + c["headline"]
            # break the numbers of card 2 -> it falls back to English
            if len(data["cards"]) > 1:
                data["cards"][1]["facts"][0] = "₹13,000 కోట్లు"
            return ca.LLMResult(json.dumps(data, ensure_ascii=False))
        raise AssertionError(prompt[:80])


def _get(url, timeout):
    if url in FEEDS:
        return FEEDS[url]
    if url.startswith(ca.WIKI_API):
        return _wiki_get(url)
    if "thehindu.com/ap" in url:
        return "<html><p>" + "Andhra Pradesh signed an MoU worth Rs 12,000 crore for a green hydrogen hub at Kakinada port. " * 2 + "</p></html>"
    return None


def _deps():
    return ca.Deps(llm=FakeLLM(), get=_get, profile={"mix": {"Schemes": "20%"}, "examples": ["Which scheme..."]},
                   recent_headlines=[], feeds=TEST_FEEDS)


def test_google_news_items_name_their_outlet():
    rows = ca.parse_feed(FEEDS["gnews"], "Google News", "news")
    assert rows[0]["domains"] == ["deccanchronicle.com"]
    assert rows[0]["title"] == "AP inks Rs 12,000 crore green hydrogen deal for Kakinada"


def test_full_build_keeps_only_checked_cards():
    deps = _deps()
    stage, state = ca.advance("collect", {}, DAY, deps, budget_s=999)
    assert stage == "done"
    cards = state["cards"]
    assert [c["headline"] for c in cards] == [
        "Cabinet approves PM-SETU for ITIs", "AP signs green hydrogen MoU at Kakinada", "RBI keeps repo rate unchanged",
    ]
    assert [c["rank"] for c in cards] == [1, 2, 3]
    assert state["written_count"] == 5
    assert "99,999" not in json.dumps(cards)
    # syllabus link only from the question-bank list; Mains question only when checked
    assert cards[0]["syllabus"] == {"subject": "Social Issues", "topic": "Education"}
    assert cards[0]["mains_question"].startswith("Examine how PM-SETU")
    assert cards[1]["syllabus"] is None and cards[1]["mains_question"] == ""
    assert cards[2]["syllabus"]["topic"] == "Money, Banking & Financial System"
    assert cards[2]["mains_question"] == ""
    assert state["te_cards"]["1"]["mains_question"].startswith("Examine how PM-SETU")
    items, _ = ca.final_rows(state, DAY)
    assert items[0]["en"]["syllabus"]["topic"] == "Education" and items[0]["en"]["mains_question"]
    # background: written from Wikipedia + the article, then checked
    assert cards[0]["context"]["what"].startswith("ITIs are government institutes")
    hydrogen = cards[1]["context"]
    assert hydrogen["what"].startswith("Green hydrogen is made")
    assert [r["term"] for r in hydrogen["related"]] == ["National Green Hydrogen Mission"]  # invented ₹99,999 dropped
    repo = cards[2]["context"]
    assert [r["term"] for r in repo["related"]] == ["Reverse repo rate", "CRR"]  # SLR rejected, "3.75" dropped
    assert repo["why"].startswith("An unchanged rate")
    assert items[2]["en"]["context"]["related"][1]["term"] == "CRR"
    assert state["te_cards"]["1"]["context"]["what"].startswith("ITIs")
    assert "refs" not in state and "context_topics" not in items[0]["en"]
    # official source alone, or two different outlets
    assert "pib.gov.in" in cards[0]["sources"]
    assert {"thehindu.com", "deccanchronicle.com"} <= set(cards[1]["sources"])
    assert cards[2]["sources"] == ["rbi.org.in"]
    # the MCQ with a wrong answer is dropped
    assert [(m["rank"], m["item_rank"]) for m in state["mcqs"]] == [(1, 1)]
    # Telugu: card 2 broke a number so it stays English
    assert state["te_cards"]["1"]["headline"].startswith("తెలుగు")
    assert "2" not in state["te_cards"] and "3" in state["te_cards"]
    items, mcqs = ca.final_rows(state, DAY)
    assert items[0]["te"] and items[1]["te"] is None and items[2]["te"]
    assert mcqs[0]["answer"] == "A" and mcqs[0]["rank"] == 1
    # cheap model for picking and checking; Flash for writing, background (one call per
    # card that has Wikipedia text: 3 of the 5 written) and Telugu
    assert deps.llm.calls.count("flash") == 5


def test_wiki_extracts_search_missing_titles_and_skip_disambiguation():
    got = ca.wiki_extracts(["Green hydrogen", "Statutory liquidity", "Mercury", "Nothing at all"], lambda u, t: _wiki_get(u))
    assert [title for title, _ in got] == ["Green hydrogen", "Statutory liquidity ratio"]
    assert ca.wiki_extracts([], lambda u, t: _wiki_get(u)) == []
    assert ca.wiki_extracts(["Green hydrogen"], lambda u, t: None) == []      # Wikipedia down
    assert ca.wiki_extracts(["Green hydrogen"], lambda u, t: "<html>") == []  # not JSON


def test_context_rules():
    src = "Launched in January 2023 with a target of 5 million tonnes by 2030."
    ok = ca.context_from_raw({"what": "A mission launched in January 2023.", "why": "",
                              "related": [{"term": "Target", "meaning": "5 million tonnes by 2030."}]}, src)
    assert ok == {"what": "A mission launched in January 2023.", "why": "",
                  "related": [{"term": "Target", "meaning": "5 million tonnes by 2030."}]}
    # invented numbers, links, too long, not a dict: all dropped
    assert ca.context_from_raw({"what": "Target is 10 million tonnes by 2035."}, src) is None
    assert ca.context_from_raw({"why": "See https://example.com"}, src) is None
    assert ca.context_from_raw({"what": "word " * 60}, src) is None
    assert ca.context_from_raw("nope", src) is None
    assert ca.context_from_raw({"related": "not a list"}, src) is None


def test_no_wikipedia_means_no_background_but_the_card_stays():
    deps = _deps()
    deps.get = lambda url, t: None if url.startswith(ca.WIKI_API) else _get(url, t)
    stage, state = ca.advance("collect", {}, DAY, deps, budget_s=999)
    assert stage == "done" and len(state["cards"]) == 3
    assert all(c["context"] is None for c in state["cards"])
    assert all(state["te_cards"][k]["context"] is None for k in state["te_cards"])


def test_advance_stops_after_budget_and_resumes():
    deps = _deps()
    saved = []
    stage, state = ca.advance("collect", {}, DAY, deps, budget_s=-1, on_progress=lambda s, st: saved.append(s))
    assert stage == "select" and saved == ["select"]
    stage, state = ca.advance(stage, state, DAY, deps, budget_s=999)
    assert stage == "done"


def test_too_few_relevant_items_fails_the_step():
    class Empty(FakeLLM):
        def __call__(self, prompt, **kw):
            if prompt.startswith("You choose"):
                return ca.LLMResult('{"picks": []}')
            return super().__call__(prompt, **kw)

    deps = _deps()
    deps.llm = Empty()
    state = ca.run_stage("collect", {}, DAY, deps)
    with pytest.raises(RuntimeError):
        ca.run_stage("select", state, DAY, deps)


def test_verdicts_need_a_trusted_source():
    card = _card("p1", "H", ["a", "b"])
    verdict = {"verdicts": {"H": "supported", "S": "supported", "F1": "supported", "F2": "supported"}}
    assert ca.apply_verdicts(card, verdict, {"domains": ["onlyone.com"], "official": False}) is None
    assert ca.apply_verdicts(card, verdict, {"domains": ["one.com", "two.com"], "official": False})
    assert ca.apply_verdicts(card, verdict, {"domains": [], "official": True})
    # a national paper of record can stand alone; other single outlets cannot
    assert ca.apply_verdicts(card, verdict, {"domains": ["thehindu.com"], "official": False})
    assert ca.apply_verdicts(card, verdict, {"domains": ["www.indianexpress.com"], "official": False})
    assert ca.apply_verdicts(card, verdict, {"domains": ["telanganatoday.com"], "official": False}) is None
    assert ca.apply_verdicts(card, verdict, {"domains": ["fakethehindu.com"], "official": False}) is None
    weak = {"verdicts": {"H": "supported", "S": "unsupported", "F1": "supported", "F2": "supported"}}
    assert ca.apply_verdicts(card, weak, {"domains": [], "official": True}) is None


# ── API ──────────────────────────────────────────────────────────────────────

@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, fake_db):
    monkeypatch.setattr(mod, "supabase", fake_db)
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "live")
    mod.clear_public_cache()
    yield
    mod.clear_public_cache()


def _as(app, user):
    app.dependency_overrides[mod.optional_user] = lambda: user


ITEM = {"id": 5, "rank": 1, "category": "schemes", "tags": ["UPSC"], "en": {"headline": "H"}, "te": None,
        "hidden": False, "report_count": 0,
        "sources": ["instagram.com", "thehindu.com", "www.pib.gov.in", "propnewstime.com", "thehindu.com"]}


def test_status_hidden_mode_tells_students_nothing(client, monkeypatch):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    assert client.get("/ca/status").json() == {"live": False}


def test_status_live(client, fake_db):
    fake_db.queue(ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "published", "stats": {"cards": 9}}]))
    body = client.get("/ca/status").json()
    assert body["live"] is True and body["latest"] == "2026-12-07" and body["count"] == 9


def test_edition_hidden_mode_is_404_for_students(client, monkeypatch):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    assert client.get("/ca/edition").status_code == 404


def test_edition_latest_hides_internal_fields(client, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "published"}]),
        ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "published", "stats": {}}]),
        ExecuteResult(data=[dict(ITEM)]),
        ExecuteResult(data=[{"rank": 1, "item_rank": 1, "answer": "A", "en": {}, "te": None},
                            {"rank": 2, "item_rank": 3, "answer": "B", "en": {}, "te": None}]),
    )
    body = client.get("/ca/edition").json()
    assert body["date"] == "2026-12-07"
    assert "hidden" not in body["items"][0] and "sources" not in body["items"][0]
    # outlets students know, official first; social media and unknown sites left out
    assert body["items"][0]["source_names"] == ["PIB", "The Hindu"]
    # the MCQ about a card that is not shown is left out
    assert [m["rank"] for m in body["mcqs"]] == [1]
    assert "stats" not in body


def test_edition_preview_needs_admin(client, app, fake_db, monkeypatch):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    _as(app, {"uid": "x", "email": "someone@example.com"})
    assert client.get("/ca/edition?preview=1").status_code == 404
    _as(app, {"uid": "a", "email": "admin@example.com", "email_verified": True})
    fake_db.queue(
        ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "ready"}]),
        ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "ready", "stats": {"cards": 1}}]),
        ExecuteResult(data=[dict(ITEM, hidden=True)]),
        ExecuteResult(data=[]),
    )
    body = client.get("/ca/edition?preview=1").json()
    assert body["preview"] is True and body["items"][0]["hidden"] is True and body["stats"] == {"cards": 1}


def test_bad_date_is_400(client, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    assert client.get("/ca/edition?date=yesterday").status_code == 400


def _spy_card_updates(fake_db):
    """Record every ca_items.update(...) payload and every ca_reports upsert."""
    updates, upserts = [], []
    original = fake_db.table

    def table(name=None):
        chain = original(name)

        class Spy:
            def __getattr__(self, attr):
                if name == "ca_items" and attr == "update":
                    return lambda fields: (updates.append(fields), chain)[1]
                if name == "ca_reports" and attr == "upsert":
                    return lambda row, **kw: (upserts.append(row), chain)[1]
                return getattr(chain, attr)

        return Spy()

    fake_db.table = table
    return updates, upserts


def test_report_hides_after_three_signed_in_people(client, app, fake_db):
    _as(app, {"uid": "student-3", "email": "s3@example.com"})
    fake_db.queue(
        ExecuteResult(data=[{"id": 5, "hidden": False}]),  # card
        ExecuteResult(data=[]),                            # upsert
        ExecuteResult(data=[], count=4),                   # all reports
        ExecuteResult(data=[], count=3),                   # signed-in reports
        ExecuteResult(data=[{"id": 5}]),                   # update
    )
    updates, upserts = _spy_card_updates(fake_db)
    assert client.post("/ca/items/5/report", json={"reason": "wrong date"}).json() == {"ok": True}
    assert upserts[0]["reporter_key"] == "u:student-3"
    assert updates == [{"report_count": 4, "hidden": True}]


def test_reports_without_sign_in_never_hide_a_card(client, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": 5, "hidden": False}]),  # card
        ExecuteResult(data=[], count=2),                   # earlier reports without sign-in
        ExecuteResult(data=[]),                            # upsert
        ExecuteResult(data=[], count=10),                  # all reports
        ExecuteResult(data=[], count=0),                   # signed-in reports
        ExecuteResult(data=[{"id": 5}]),                   # update
    )
    updates, upserts = _spy_card_updates(fake_db)
    response = client.post("/ca/items/5/report", json={"reason": "spam"}, headers={"User-Agent": "bot-1"})
    assert response.json() == {"ok": True}
    assert upserts[0]["reporter_key"].startswith("a:")
    assert updates == [{"report_count": 10}]


def test_reports_without_sign_in_are_capped_per_card(client, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": 5, "hidden": False}]),
        ExecuteResult(data=[], count=mod.ANON_REPORTS_PER_CARD),
    )
    updates, upserts = _spy_card_updates(fake_db)
    assert client.post("/ca/items/5/report", json={}).json() == {"ok": True}
    assert upserts == [] and updates == []


def test_two_signed_in_reports_do_not_hide(client, app, fake_db):
    _as(app, {"uid": "student-2", "email": "s2@example.com"})
    fake_db.queue(
        ExecuteResult(data=[{"id": 5, "hidden": False}]),
        ExecuteResult(data=[]),
        ExecuteResult(data=[], count=6),
        ExecuteResult(data=[], count=2),
        ExecuteResult(data=[{"id": 5}]),
    )
    updates, _ = _spy_card_updates(fake_db)
    client.post("/ca/items/5/report", json={})
    assert updates == [{"report_count": 6}]


def test_report_unknown_card_is_404(client, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    assert client.post("/ca/items/99/report", json={}).status_code == 404


def test_set_hidden_needs_admin(client, app):
    _as(app, {"uid": "x", "email": "someone@example.com"})
    assert client.post("/ca/items/5/hidden", json={"hidden": True}).status_code == 403


def test_run_needs_cron_key_or_admin(client, monkeypatch):
    def deny(key):
        from fastapi import HTTPException
        raise HTTPException(403, "Forbidden")

    monkeypatch.setattr(mod._rem, "_check_cron_key", deny)
    assert client.post("/ca/run").status_code == 403
    assert client.post("/ca/publish").status_code == 403


def test_run_build_end_to_end_and_publish(monkeypatch, fake_db):
    """Build in one call, save rows, publish (it is after 6 PM), then notify and email."""
    now = datetime(2026, 12, 7, 12, 40, tzinfo=timezone.utc)  # 6:10 PM IST
    edition = {"edition_date": "2026-12-07", "status": "building", "stage": "collect", "state": {}, "attempts": 0}
    ready = dict(edition, status="ready", stats={"cards": 2})
    fake_db.queue_for("questions", ExecuteResult(count=37), ExecuteResult(count=0))  # past questions per topic
    fake_db.queue(
        ExecuteResult(data=[edition]),          # _ensure_edition -> existing
        ExecuteResult(data=[edition]),          # _take_lock
        *[ExecuteResult(data=[{}])] * 6,        # progress saves (6 stages)
        ExecuteResult(data=[]),                 # delete mcqs
        ExecuteResult(data=[]),                 # delete items
        ExecuteResult(data=[{}]),               # insert items
        ExecuteResult(data=[{}]),               # insert mcqs
        ExecuteResult(data=[{}]),               # status ready
        ExecuteResult(data=[{}]),               # release lock
        ExecuteResult(data=[ready]),            # _publish reads edition
        ExecuteResult(data=[{}]),               # mark published
    )
    pushed, emailed, logged = [], [], []
    monkeypatch.setattr(mod._rem, "run_news_push", lambda day, count, mcqs: pushed.append((day, count, mcqs)) or {"sent": 4})
    monkeypatch.setattr(mod._rem, "run_news_email", lambda n: emailed.append(n) or {"sent": 9})
    monkeypatch.setattr(mod._rem, "log_run", lambda kind, push, email, **kw: logged.append((kind, push, email)))
    result = mod.run_build(DAY, now, deps=_deps(), budget_s=999)
    assert result["status"] == "ready" and result["published"] is True
    assert result["stats"]["cards"] == 3 and result["stats"]["telugu_cards"] == 2 and result["stats"]["mcqs"] == 1
    assert pushed == [(DAY, 2, 0)] and emailed == [now]
    assert result["push"] == {"sent": 4} and result["email"] == {"sent": 9}
    assert logged == [("current_affairs", {"sent": 4}, {"sent": 9})]


def test_publishing_an_older_day_sends_no_notification(monkeypatch, fake_db):
    now = datetime(2026, 12, 8, 12, 40, tzinfo=timezone.utc)  # the next day, 6:10 PM IST
    ready = {"edition_date": "2026-12-07", "status": "ready", "stats": {"cards": 10, "mcqs": 10}}
    fake_db.queue(ExecuteResult(data=[ready]), ExecuteResult(data=[{}]))
    monkeypatch.setattr(mod, "_live", lambda: True)
    monkeypatch.setattr(mod._rem, "run_news_push", lambda *a: (_ for _ in ()).throw(AssertionError("no push")))
    monkeypatch.setattr(mod._rem, "run_news_email", lambda n: {"skipped": "not published"})
    monkeypatch.setattr(mod._rem, "log_run", lambda *a, **kw: None)
    result = mod._publish(DAY, now)
    assert result["published"] is True and result["push"] == {"skipped": "not today's edition"}


def test_run_build_before_six_pm_waits_to_publish(monkeypatch, fake_db):
    now = datetime(2026, 12, 7, 11, 40, tzinfo=timezone.utc)  # 5:10 PM IST
    ready = {"edition_date": "2026-12-07", "status": "ready", "stats": {"cards": 8}}
    fake_db.queue(ExecuteResult(data=[ready]), ExecuteResult(data=[ready]))
    result = mod.run_build(DAY, now)
    assert result["published"] is False and result["reason"] == "before 6 PM"


def test_run_build_busy_when_locked(fake_db):
    now = datetime(2026, 12, 7, 11, 40, tzinfo=timezone.utc)
    edition = {"edition_date": "2026-12-07", "status": "building", "stage": "write", "state": {}, "attempts": 0}
    fake_db.queue(ExecuteResult(data=[edition]), ExecuteResult(data=[]))
    assert mod.run_build(DAY, now)["status"] == "busy"


def test_run_build_failure_counts_attempts(fake_db):
    now = datetime(2026, 12, 7, 11, 40, tzinfo=timezone.utc)
    edition = {"edition_date": "2026-12-07", "status": "building", "stage": "select", "state": {"candidates": []}, "attempts": 2}
    fake_db.queue(ExecuteResult(data=[edition]), ExecuteResult(data=[edition]), ExecuteResult(data=[{}]))

    class Boom(FakeLLM):
        def __call__(self, prompt, **kw):
            raise RuntimeError("model down")

    deps = _deps()
    deps.llm = Boom()
    result = mod.run_build(DAY, now, deps=deps)
    assert result["status"] == "failed"


def test_a_failed_save_is_recorded_and_the_lock_released(monkeypatch, fake_db):
    """9 and 11 Dec 2026: the save failed after every step had run, with no error kept."""
    now = datetime(2026, 12, 7, 11, 40, tzinfo=timezone.utc)
    edition = {"edition_date": "2026-12-07", "status": "building", "stage": "done",
               "state": {"cards": [{"rank": 1}]}, "attempts": 0}
    fake_db.queue(ExecuteResult(data=[edition]), ExecuteResult(data=[edition]))
    updates = []
    monkeypatch.setattr(mod, "_update_edition", lambda day, fields: updates.append(fields))

    def broken_save(day, state):
        raise RuntimeError('new row violates check constraint "ca_items_rank_check"')

    monkeypatch.setattr(mod, "_save_final", broken_save)
    result = mod.run_build(DAY, now, deps=_deps())
    assert result["status"] == "building" and "ca_items_rank_check" in result["error"]
    assert updates[-1]["error"].startswith("save: ") and updates[-1]["attempts"] == 1
    assert updates[-1]["locked_until"].startswith("1970")


def test_students_share_one_cached_edition_until_a_card_is_hidden(client, app, fake_db):
    def queue_edition():
        fake_db.queue(
            ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "published"}]),
            ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "published", "stats": {}}]),
            ExecuteResult(data=[dict(ITEM)]),
            ExecuteResult(data=[]),
        )

    queue_edition()
    first = client.get("/ca/edition").json()
    # nothing more is queued: a second read must come from the cache, not Supabase
    assert client.get("/ca/edition").json() == first
    _as(app, {"uid": "a", "email": "admin@example.com", "email_verified": True})
    fake_db.queue(ExecuteResult(data=[dict(ITEM, hidden=True)]))
    assert client.post("/ca/items/5/hidden", json={"hidden": True}).status_code == 200
    _as(app, {})
    queue_edition()
    assert client.get("/ca/edition").json()["date"] == "2026-12-07"   # read again after the hide


def test_hidden_mode_never_publishes(monkeypatch, fake_db):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    now = datetime(2026, 12, 7, 12, 40, tzinfo=timezone.utc)
    fake_db.queue(ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "ready", "stats": {}}]))
    assert mod._publish(DAY, now) == {"published": False, "reason": "ca_mode is hidden"}


def test_mains_question_and_syllabus_rules():
    ev = "The Union Cabinet approved a scheme worth Rs 1,500 crore for ITIs."
    ok = ca._extras_from_raw({"syllabus": {"subject": "Economy", "topic": "Budget & Fiscal Policy"},
                              "mains_question": "Discuss the role of ITIs in India's skilling mission."}, ev)
    assert ok["syllabus"] == {"subject": "Economy", "topic": "Budget & Fiscal Policy"} and ok["mains_question"]
    # wrong subject for the topic, not a question form, too long
    bad = ca._extras_from_raw({"syllabus": {"subject": "Polity", "topic": "Budget & Fiscal Policy"},
                               "mains_question": "ITIs are important for exams."}, ev)
    assert bad == {"syllabus": None, "mains_question": "", "context_topics": []}
    topics = ca._extras_from_raw({"context_topics": ["Repo rate", "repo rate", "CRR", "SLR", "Bank rate"]}, ev)
    assert topics["context_topics"] == ["Repo rate", "CRR", "SLR"]           # de-duplicated, at most 3
    assert ca._extras_from_raw({"context_topics": "Repo rate"}, ev)["context_topics"] == []  # not a list
    long_q = "Discuss " + "skilling " * 40
    assert ca._extras_from_raw({"mains_question": long_q}, ev)["mains_question"] == ""
    # syllabus must never name a "Current Affairs" topic
    assert "Current Affairs" not in ca.SYLLABUS


def test_pyq_counts_attach_to_syllabus(fake_db):
    fake_db.queue_for("questions", ExecuteResult(count=12), RuntimeError("db down"))
    items = [
        {"en": {"syllabus": {"subject": "Economy", "topic": "Telangana Economy"}}},
        {"en": {"syllabus": {"subject": "Economy", "topic": "Telangana Economy"}}},  # cached, no second query
        {"en": {"syllabus": {"subject": "Polity", "topic": "Judiciary"}}},           # query fails: no count
        {"en": {"syllabus": None}},
    ]
    mod._attach_pyq_counts(items)
    assert items[0]["en"]["syllabus"]["pyqs"] == 12 and items[1]["en"]["syllabus"]["pyqs"] == 12
    assert "pyqs" not in items[2]["en"]["syllabus"]


# ── model fallback (Google retires model names) ──────────────────────────────

class _FakeModels:
    def __init__(self, works, seen):
        self.works, self.seen = works, seen

    def generate_content(self, *, model, contents, config):
        self.seen.append(model)
        if model not in self.works:
            raise RuntimeError(f"404 NOT_FOUND. Publisher model `{model}` was not found")
        class R:  # noqa: D401
            text = '{"ok": true}'
        return R()


def _fake_clients(monkeypatch, works):
    seen: list[str] = []
    calls: list[tuple[str, str]] = []

    class C:
        def __init__(self, loc):
            self.models = _FakeModels(works, seen)
            self.loc = loc

    def client_for(loc):
        c = C(loc)
        orig = c.models.generate_content

        def gen(**kw):
            calls.append((kw["model"], loc))
            return orig(**kw)
        c.models.generate_content = gen
        return c
    monkeypatch.setattr(ca, "_client_for", client_for)
    monkeypatch.setattr(ca.time, "sleep", lambda s: None)
    ca._working_model.clear()
    return calls


def test_missing_model_falls_through_to_next_and_is_remembered(monkeypatch):
    monkeypatch.delenv("CA_LITE_MODELS", raising=False)
    monkeypatch.setenv("GOOGLE_CLOUD_LOCATION", "us-central1")
    calls = _fake_clients(monkeypatch, works={"gemini-2.5-flash-lite"})
    assert ca.gemini_call("hi", model="lite", json_mode=True).text == '{"ok": true}'
    assert calls[-1] == ("gemini-2.5-flash-lite", "us-central1")
    n = len(calls)
    ca.gemini_call("again", model="lite")
    assert calls[n:] == [("gemini-2.5-flash-lite", "us-central1")]   # remembered: one call


def test_env_override_and_clear_error_when_nothing_exists(monkeypatch):
    monkeypatch.setenv("CA_FLASH_MODELS", "model-a, model-b")
    monkeypatch.setenv("GOOGLE_CLOUD_LOCATION", "us-central1")
    calls = _fake_clients(monkeypatch, works=set())
    with pytest.raises(RuntimeError, match="no model available for 'flash'"):
        ca.gemini_call("hi", model="flash")
    assert [m for m, _ in calls] == ["model-a", "model-a", "model-b", "model-b"]   # each in us-central1 and global


def test_real_errors_are_retried_not_skipped(monkeypatch):
    monkeypatch.setenv("CA_LITE_MODELS", "only-one")
    monkeypatch.setenv("GOOGLE_CLOUD_LOCATION", "us-central1")
    calls = _fake_clients(monkeypatch, works=set())

    def boom(loc):
        class M:
            def generate_content(self, **kw):
                calls.append((kw["model"], loc))
                raise RuntimeError("503 UNAVAILABLE overloaded")
        class C:
            models = M()
        return C()
    monkeypatch.setattr(ca, "_client_for", boom)
    with pytest.raises(RuntimeError, match="503"):
        ca.gemini_call("hi", model="lite")
    assert len(calls) == 3


# ── daily mix: 7 national + 4 state ──────────────────────────────────────────

def _row(title, source="The Hindu National", kind="news", url="https://www.thehindu.com/x"):
    return {"title": title, "summary": "", "url": url, "source": source, "kind": kind, "domains": [], "published": ""}


def test_candidates_are_split_by_region_and_taken_from_every_feed(monkeypatch):
    monkeypatch.setattr(ca, "MAX_CANDIDATES", {"national": 4, "state": 3})
    rows = (
        [_row(f"Paper item {i}", "Telangana Today", url=f"https://telanganatoday.com/{i}") for i in range(10)]
        + [_row(f"Cabinet decision {i}") for i in range(10)]
        + [_row(f"Scheme news {i}", "Google News: Schemes", url="https://news.google.com/rss/articles/a") for i in range(3)]
        + [_row(f"Hyderabad metro work {i}") for i in range(2)]                     # national feed, state story
        + [_row("Cabinet decision 1", "PIB", "official", "https://pib.gov.in/1")]  # duplicate title: official copy kept
        + [_row(f"AP item {i}", "Google News: AP government", url="https://news.google.com/x") for i in range(5)]
    )
    merged = ca.merge_candidates(rows)
    national = [r for r in merged if r["region"] == "national"]
    state = [r for r in merged if r["region"] == "state"]
    assert len(national) == 4 and len(state) == 3
    # official first, then one from each feed in turn: one busy feed cannot fill the list
    assert national[0]["source"] == "PIB" and national[0]["title"] == "Cabinet decision 1"
    assert {r["source"] for r in national} == {"PIB", "Telangana Today", "The Hindu National", "Google News: Schemes"}
    assert {r["source"] for r in state} == {"The Hindu National", "Google News: AP government"}
    assert [r["id"] for r in merged] == [f"c{i}" for i in range(1, 8)]


def test_selection_runs_one_call_per_region_and_survives_a_failed_side():
    calls = []

    def llm(prompt, **kw):
        region = "national" if "Pick NATIONAL" in prompt else "state"
        calls.append(region)
        if region == "state":
            raise RuntimeError("model busy")
        ids = [json.loads(line)["id"] for line in prompt.splitlines() if line.startswith('{"id"')]
        assert all(json.loads(line)["full"] is True for line in prompt.splitlines() if line.startswith('{"id"'))
        return ca.LLMResult(json.dumps({"picks": [
            {"ids": [i], "score": 9 - n % 5, "category": "national", "tags": ["UPSC"]} for n, i in enumerate(ids)
        ]}))

    candidates = ca.merge_candidates(
        [_row(f"National story {i}", url=f"https://www.thehindu.com/n{i}") for i in range(30)]
        + [_row(f"Andhra Pradesh story {i}", url=f"https://www.thehindu.com/s{i}") for i in range(10)]
    )
    state = ca.step_select({"candidates": candidates}, llm=llm, get=lambda u, t: None, profile={},
                           recent_headlines=[], model="lite")
    assert sorted(calls) == ["national", "state"]
    assert len(state["picks"]) == ca.SHORTLIST_NATIONAL
    assert all(p["region"] == "national" for p in state["picks"])
    assert state["select_errors"] == {"state": "model busy"}
    assert [p["score"] for p in state["picks"]] == sorted((p["score"] for p in state["picks"]), reverse=True)


def _mix_cards(n_national, n_state):
    picks, cards = {}, []
    for i in range(n_national + n_state):
        pid = f"p{i + 1}"
        region = "national" if i < n_national else "state"
        picks[pid] = {"pid": pid, "region": region, "score": 8}
        cards.append({"pid": pid, "category": "economy" if region == "national" else "telangana",
                      "tags": ["UPSC"] if region == "national" else ["TGPSC"]})
    return cards, picks


def test_final_mix_is_seven_national_and_five_state():
    cards, picks = _mix_cards(12, 6)
    final = ca.choose_final(cards, picks)
    regions = [ca.card_region(c, picks[c["pid"]]) for c in final]
    assert regions.count("national") == 7 and regions.count("state") == 5
    assert [c["pid"] for c in final] == [f"p{i}" for i in (1, 2, 3, 4, 5, 6, 7, 13, 14, 15, 16, 17)]


def test_a_full_day_never_has_more_cards_than_the_database_allows():
    # ca_items.rank must be 1-12 (migrations/20261218_ca_items_rank_12.sql); more
    # cards than the database allows stopped 9 and 11 Dec 2026 from saving.
    assert ca.MAX_CARDS == 12 and ca.NATIONAL_CARDS + ca.STATE_CARDS <= 12
    cards, picks = _mix_cards(20, 20)
    assert len(ca.choose_final(cards, picks)) == 12
    cards, picks = _mix_cards(3, 1)
    assert len(ca.choose_final(cards, picks)) == 4


def test_final_rows_keep_only_ranks_the_database_accepts():
    state = {
        "cards": [{"rank": r, "category": "economy", "tags": ["UPSC"], "headline": f"H{r}"} for r in range(1, 14)],
        "mcqs": [{"rank": 1, "item_rank": 2, "answer": "A", "question": "Q", "options": {}},
                 {"rank": 2, "item_rank": 13, "answer": "B", "question": "Q", "options": {}},
                 {"rank": 6, "item_rank": 3, "answer": "C", "question": "Q", "options": {}}],
        "te_cards": {}, "te_mcqs": {},
    }
    items, mcqs = ca.final_rows(state, DAY)
    assert [i["rank"] for i in items] == list(range(1, 13))
    assert [(m["rank"], m["item_rank"]) for m in mcqs] == [(1, 2)]


def test_a_short_side_is_filled_from_the_other_up_to_twelve():
    cards, picks = _mix_cards(3, 11)      # a thin national day
    final = ca.choose_final(cards, picks)
    regions = [ca.card_region(c, picks[c["pid"]]) for c in final]
    assert len(final) == ca.TARGET_CARDS and regions.count("national") == 3 and regions.count("state") == 9
    cards, picks = _mix_cards(13, 1)      # a thin state day
    final = ca.choose_final(cards, picks)
    assert len(final) == ca.TARGET_CARDS
    assert sum(ca.card_region(c, picks[c["pid"]]) == "state" for c in final) == 1


def test_state_card_written_under_another_category_still_counts_as_state():
    pick = {"region": "state"}
    assert ca.card_region({"category": "schemes", "tags": ["TGPSC"]}, pick) == "state"
    assert ca.card_region({"category": "schemes", "tags": ["UPSC", "TGPSC"]}, pick) == "national"
    assert ca.card_region({"category": "andhra-pradesh", "tags": ["APPSC"]}, {"region": "national"}) == "state"


def test_cards_are_written_in_batches_and_one_failed_batch_is_not_fatal():
    picks = [{"pid": f"p{i}", "category": "economy", "tags": ["UPSC"], "region": "national",
              "evidence": f"Story {i} happened on Monday. It was approved by the Cabinet."} for i in range(1, 21)]
    seen = []

    def llm(prompt, **kw):
        pids = [line.split(" |")[0][4:] for line in prompt.splitlines() if line.startswith("### ")]
        seen.append(pids)
        if "p9" in pids:
            raise RuntimeError("reply cut off")
        return ca.LLMResult(json.dumps({"cards": [
            _card(pid, f"Story {pid[1:]} approved", ["Approved by the **Cabinet**", "Happened on **Monday**"],
                  category="economy") for pid in pids
        ], "mcqs": []}))

    state = ca.step_write({"picks": picks}, llm=llm, model="flash")
    # batches run in parallel (any order); the failing batch is tried twice
    assert sorted(len(b) for b in seen) == [4, 8, 8, 8]
    assert state["written_count"] == 12        # the batch with p9-p16 failed twice
    assert state["write_errors"] == ["reply cut off"]
    assert [c["pid"] for c in state["cards"]][:3] == ["p1", "p2", "p3"]


def test_a_batch_that_fails_once_is_written_on_the_second_try():
    picks = [{"pid": f"p{i}", "category": "economy", "tags": ["UPSC"], "region": "national",
              "evidence": f"Story {i} happened on Monday. It was approved by the Cabinet."} for i in range(1, 17)]
    failed_once: set[str] = set()

    def llm(prompt, **kw):
        pids = [line.split(" |")[0][4:] for line in prompt.splitlines() if line.startswith("### ")]
        if "p9" in pids and "p9" not in failed_once:
            failed_once.add("p9")
            return ca.LLMResult('{"cards": [')      # a reply cut off mid-way
        return ca.LLMResult(json.dumps({"cards": [
            _card(pid, f"Story {pid[1:]} approved", ["Approved by the **Cabinet**", "Happened on **Monday**"],
                  category="economy") for pid in pids
        ], "mcqs": []}))

    state = ca.step_write({"picks": picks}, llm=llm, model="flash")
    assert state["written_count"] == 16 and state["write_errors"] == []


def test_background_is_built_only_for_likely_cards(monkeypatch):
    cards, picks = _mix_cards(14, 9)
    for c in cards:
        c["context_topics"] = ["Green hydrogen"]
    wanted = ca._context_candidates(cards, picks)
    assert len(wanted) == ca.NATIONAL_CARDS + ca.CONTEXT_SPARE["national"] + ca.STATE_CARDS + ca.CONTEXT_SPARE["state"]
    assert "p11" not in wanted and "p15" in wanted


def test_broken_feed_xml_is_still_read_and_feed_failures_are_explained():
    broken = ("<rss><channel><item><title>RBI & SEBI sign MoU</title><link>https://rbi.org.in/a</link>"
              "<pubDate>Sun, 07 Dec 2026 10:00:00 +0530</pubDate><description><![CDATA[<p>Pact on data</p>]]></description>"
              "</item><item><title>Second</title><link>https://rbi.org.in/b</link></item></channel>")
    rows = ca.parse_feed(broken, "RBI", "official")
    assert [r["title"] for r in rows] == ["RBI & SEBI sign MoU", "Second"]
    assert rows[0]["url"] == "https://rbi.org.in/a" and rows[0]["summary"] == "Pact on data"
    feeds = [("Down", "down", "news"), ("Junk", "junk", "news"), ("RBI", "rbi", "official")]
    pages = {"down": None, "junk": "<html>blocked</html>", "rbi": broken}
    rows, report, errors = ca.collect_feed_items(feeds, DAY, lambda url, t: pages[url])
    assert report == {"Down": 0, "Junk": 0, "RBI": 2}
    assert errors["Down"].startswith("no response") and errors["Junk"].startswith("no items could be read")
    assert "RBI" not in errors


def test_token_use_and_cost_are_recorded(monkeypatch):
    class Counting(FakeLLM):
        def __call__(self, prompt, *, model, **kw):
            res = super().__call__(prompt, model=model, **kw)
            name = "gemini-2.5-flash-lite" if model == "lite" else "gemini-2.5-flash"
            return ca.LLMResult(res.text, model=name, in_tokens=1000, out_tokens=100)

    deps = _deps()
    deps.llm = Counting()
    stage, state = ca.advance("collect", {}, DAY, deps, budget_s=999)
    usage = state["usage"]
    assert set(usage) == {"gemini-2.5-flash-lite", "gemini-2.5-flash"}
    assert usage["gemini-2.5-flash"]["calls"] == 5
    assert usage["gemini-2.5-flash-lite"]["calls"] == 2 + 5   # 2 selection calls + 5 checks
    monkeypatch.setenv("CA_USD_INR", "100")
    # lite: 7k in x $0.10 + 0.7k out x $0.40; flash: 5k in x $0.30 + 0.5k out x $2.50 (per million)
    assert ca.usage_cost_inr(usage) == round((7000 * 0.10 + 700 * 0.40 + 5000 * 0.30 + 500 * 2.50) / 1e6 * 100, 2)
    assert ca.usage_cost_inr({}) == 0
    assert ca._price_for("gemini-3.5-flash") == (0.50, 3.00)
    assert ca._price_for("gemini-3.1-flash-lite") == (0.25, 1.50)


def test_source_names_are_readable_and_capped():
    assert mod.source_names(None) == []
    assert mod.source_names(["x.com", "facebook.com"]) == []
    assert mod.source_names(["thehindu.com", "indianexpress.com", "ddnews.gov.in", "newsonair.gov.in", "pib.gov.in"]) == [
        "DD News", "All India Radio", "PIB"]
    assert mod.source_names(["timesofindia.indiatimes.com", "m.economictimes.com"]) == ["The Times of India", "The Economic Times"]


def test_feed_failure_reason_is_recorded(monkeypatch):
    def failing(url, timeout):
        ca._fetch_note.error = "HTTP 403" if url == "ie" else "timed out"
        return None

    rows, report, errors = ca.collect_feed_items([("IE", "ie", "news"), ("PIB", "pib", "official")], DAY, failing)
    assert rows == [] and report == {"IE": 0, "PIB": 0}
    assert errors == {"IE": "no response (HTTP 403)", "PIB": "no response (timed out)"}


def test_http_fetch_explains_failures(monkeypatch):
    import httpx

    class Resp:
        def __init__(self, code):
            self.status_code, self.text = code, "<rss/>"

    calls = []

    def fake_get(url, **kw):
        calls.append(kw["headers"])
        if url == "slow":
            raise httpx.ReadTimeout("slow")
        if url == "refused":
            raise httpx.ConnectError("Connection refused")
        return Resp(403 if url == "blocked" else 200)

    monkeypatch.setattr(httpx, "get", fake_get)
    assert ca.http_fetch("ok") == ("<rss/>", "")
    assert ca.http_fetch("blocked") == (None, "HTTP 403")
    assert ca.http_fetch("slow") == (None, "timed out")
    assert ca.http_fetch("refused") == (None, "could not connect: Connection refused")
    assert calls[0]["Accept-Language"].startswith("en-IN") and "ParikshaGPT" in calls[0]["User-Agent"]
    assert ca.http_get("blocked") is None and ca.last_fetch_error() == "HTTP 403"
    assert ca.http_get("ok") == "<rss/>" and ca.last_fetch_error() == ""


def test_pib_is_fetched_with_browser_headers(monkeypatch):
    # PIB answers HTTP 403 to the feed client but serves a browser (live check, 13 Dec 2026).
    assert ca.headers_for("https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3") is ca.BROWSER_HEADERS
    assert ca.headers_for("https://pib.gov.in/PressReleasePage.aspx?PRID=1") is ca.BROWSER_HEADERS
    assert ca.headers_for("https://www.thehindu.com/news/national/feeder/default.rss") is ca.FEED_HEADERS
    assert ca.headers_for("https://notpib.gov.in/feed") is ca.FEED_HEADERS
    assert ca.headers_for("https://pib.gov.in.example.com/feed") is ca.FEED_HEADERS
    assert ca.headers_for("not a url") is ca.FEED_HEADERS

    sent = []

    class Resp:
        status_code = 200
        text = "<rss/>"

    import httpx
    monkeypatch.setattr(httpx, "get", lambda url, **kw: sent.append((url, kw["headers"])) or Resp())
    ca.http_get("https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3")
    ca.http_get("https://www.rbi.org.in/pressreleases_rss.xml")
    assert sent[0][1] is ca.BROWSER_HEADERS and "Chrome" in sent[0][1]["User-Agent"]
    assert sent[1][1] is ca.FEED_HEADERS


def test_probe_feeds_tries_both_header_sets(monkeypatch):
    seen = []

    def fake_fetch(url, timeout, headers):
        seen.append((url, headers is ca.BROWSER_HEADERS))
        if "indianexpress" in url and headers is ca.FEED_HEADERS:
            return None, "HTTP 403"
        return "<rss><channel><item><title>T</title></item></channel></rss>", ""

    monkeypatch.setattr(ca, "http_fetch", fake_fetch)
    rows = ca.probe_feeds()
    direct = [u for _, u, _ in ca.DEFAULT_FEEDS + ca.BACKUP_STATE_FEEDS if "news.google.com" not in u]
    assert len(rows) == 2 * (len(direct) + len(ca.PROBE_EXTRAS))
    ie = [r for r in rows if r["feed"] == "Indian Express India"]
    assert {r["headers"]: r["result"] for r in ie} == {"feed": "HTTP 403", "browser": "ok"}
    assert all(r.get("items") == 1 for r in rows if r["result"] == "ok")


def test_feeds_check_needs_cron_key_or_admin(client, monkeypatch):
    from fastapi import HTTPException

    def deny(key):
        raise HTTPException(403, "Forbidden")

    monkeypatch.setattr(mod._rem, "_check_cron_key", deny)
    got = {}

    def fake_probe(rpc=None):
        got["rpc"] = rpc
        return [{"feed": "PIB", "result": "ok"}, {"feed": "IE", "result": "HTTP 403"}]

    monkeypatch.setattr(ca, "probe_feeds", fake_probe)
    assert client.get("/ca/feeds-check").status_code == 403
    monkeypatch.setattr(mod._rem, "_check_cron_key", lambda key: None)
    body = client.get("/ca/feeds-check", headers={"X-Cron-Key": "k"}).json()
    assert body["ok"] == 1 and len(body["feeds"]) == 2
    assert got["rpc"] is mod._rpc  # the check also tries the database relay


class FakeRelay:
    """Stands in for the ca_relay_fetch database function."""

    def __init__(self, answers, error=None):
        self.answers = list(answers)   # what each call returns
        self.error = error
        self.calls = []

    def __call__(self, name, params):
        self.calls.append((name, params))
        assert name == "ca_relay_fetch"
        if self.error:
            raise self.error
        return self.answers.pop(0) if self.answers else []


def _ok(content):
    return [{"status_code": 200, "content": content, "error_msg": None}]


def test_relay_fetch_returns_the_database_answer():
    rpc = FakeRelay([_ok("<rss/>")])
    assert ca.relay_fetch("https://indianexpress.com/section/india/feed/", rpc, 12.0) == ("<rss/>", "")
    name, params = rpc.calls[0]
    assert params["p_url"] == "https://indianexpress.com/section/india/feed/"
    assert params["p_headers"] is ca.BROWSER_HEADERS
    assert params["p_timeout_ms"] == 7000  # under the API's 8 s limit, whatever the caller asks


@pytest.mark.parametrize("answer,why", [
    ([{"status_code": 403, "content": "denied", "error_msg": None}], "relay: HTTP 403"),
    ([{"status_code": None, "content": None, "error_msg": "Operation timed out after 7000 milliseconds"}],
     "relay: Operation timed out after 7000 milliseconds"),
    ([{"status_code": 200, "content": "", "error_msg": None}], "relay: empty answer"),
    ([], "relay: HTTP None"),
])
def test_relay_fetch_explains_failures(answer, why):
    assert ca.relay_fetch("https://indianexpress.com/feed/", FakeRelay([answer]), 5.0) == (None, why)


def test_relay_fetch_survives_a_missing_function():
    body, why = ca.relay_fetch("https://indianexpress.com/feed/",
                               FakeRelay([], error=RuntimeError("function ca_relay_fetch does not exist")))
    assert body is None and why.startswith("relay: RuntimeError")


def test_make_get_sends_only_relay_hosts_through_the_database(monkeypatch):
    direct = []
    monkeypatch.setattr(ca, "http_get", lambda url, timeout=10.0: direct.append(url) or "<direct/>")
    assert ca.make_get(None) is ca.http_get
    rpc = FakeRelay([_ok("<ie/>"), [{"status_code": 403, "content": "", "error_msg": None}]])
    get = ca.make_get(rpc)
    assert get("https://indianexpress.com/section/india/feed/", 12.0) == "<ie/>"
    assert ca.last_fetch_error() == ""
    assert get("https://www.indianexpress.com/article/explained/x/", 10.0) is None
    assert ca.last_fetch_error() == "relay: HTTP 403"
    assert get("https://www.thehindu.com/feeder/default.rss", 12.0) == "<direct/>"
    assert direct == ["https://www.thehindu.com/feeder/default.rss"]
    assert [p["p_url"] for _, p in rpc.calls] == [
        "https://indianexpress.com/section/india/feed/", "https://www.indianexpress.com/article/explained/x/"]


def test_probe_feeds_adds_relay_rows_for_relay_hosts(monkeypatch):
    monkeypatch.setattr(ca, "http_fetch", lambda url, timeout, headers: (None, "HTTP 403"))
    monkeypatch.setattr(ca, "relay_fetch",
                        lambda url, rpc, timeout: ("<rss><channel><item><title>T</title></item></channel></rss>", ""))
    rows = ca.probe_feeds(rpc=lambda name, params: None)
    relay = [r for r in rows if r["headers"] == "relay"]
    ie_targets = [u for _, u, _ in ca.DEFAULT_FEEDS if "indianexpress.com" in u and "news.google.com" not in u]
    ie_targets += [u for _, u in ca.PROBE_EXTRAS if "indianexpress.com" in u]
    assert sorted(r["url"] for r in relay) == sorted(ie_targets)
    assert all(r["result"] == "ok" and r["items"] == 1 for r in relay)


@pytest.mark.parametrize("title,expected", [
    ("President assents to Constitution (107th Amendment) Bill", True),
    ("Constitution 130th Amendment Bill introduced in Lok Sabha", True),
    ("Lok Sabha passes the Waqf (Amendment) Bill", True),
    ("Supreme Court strikes down electoral bonds scheme", True),
    ("Five-judge Constitution Bench to hear Article 370 pleas", True),
    ("India ratifies the High Seas Treaty", True),
    ("New criminal laws come into force", True),
    ("Cabinet approves Sagarmala 2.0", False),
    ("ISRO opens registration for START 2027", False),
    ("Supreme Court hears plea on stray dogs", False),
])
def test_landmarks_are_recognised(title, expected):
    assert ca.is_landmark(title) is expected


def _area_cards(spec):
    """spec: (category, region, headline) per card, best first."""
    picks, cards = {}, []
    for i, (category, region, headline) in enumerate(spec, 1):
        pid = f"p{i}"
        picks[pid] = {"pid": pid, "region": region, "score": 8}
        cards.append({"pid": pid, "category": category, "headline": headline,
                      "tags": ["UPSC"] if region == "national" else ["APPSC"]})
    return cards, picks


def test_only_strong_spare_cards_fill_a_thin_day():
    # Quality before quantity: a spare card below FILL_MIN_SCORE never pads the day.
    cards, picks = _mix_cards(3, 11)
    for pid in ("p9", "p10", "p11", "p12", "p13", "p14"):
        picks[pid]["score"] = ca.FILL_MIN_SCORE - 1
    final = ca.choose_final(cards, picks)
    assert [c["pid"] for c in final] == [f"p{i}" for i in (1, 2, 3, 4, 5, 6, 7, 8)]


def test_national_cards_cover_every_area_and_put_landmarks_first():
    spec = [("science", "national", f"Science story {i}") for i in range(1, 5)]
    spec += [("economy", "national", f"Economy story {i}") for i in range(1, 4)]
    spec += [("international", "national", "India and Canada conclude CEPA talks"),
             ("environment", "national", "EU backs Alang ship-recycling yards"),
             ("defence", "national", "First fully indigenous AK-203 rifle"),
             ("polity", "national", "President assents to Constitution (107th Amendment) Bill")]
    spec += [("andhra-pradesh", "state", f"AP story {i}") for i in range(1, 6)]
    cards, picks = _area_cards(spec)
    final = ca.choose_final(cards, picks)
    national = [c for c in final if ca.card_region(c, picks[c["pid"]]) == "national"]
    assert len(national) == ca.NATIONAL_CARDS and len(final) == ca.TARGET_CARDS
    assert final[0]["category"] == "polity"                        # the landmark is shown first
    areas = [c["category"] for c in national]
    assert {"polity", "international", "environment", "defence"} <= set(areas)
    assert areas.count("science") == 2 and areas.count("economy") == 1   # best of the rest, at most 2 an area
    assert [c["headline"] for c in national if c["category"] == "science"] == ["Science story 1", "Science story 2"]


def test_a_crowded_area_still_fills_a_thin_day():
    cards, picks = _area_cards([("science", "national", f"S{i}") for i in range(1, 9)] +
                               [("telangana", "state", f"T{i}") for i in range(1, 5)])
    final = ca.choose_final(cards, picks)
    assert len(final) == ca.TARGET_CARDS
    assert [c["headline"] for c in final][:6] == [f"S{i}" for i in range(1, 7)]


def test_landmarks_are_capped_so_the_day_stays_varied():
    spec = [("polity", "national", f"Lok Sabha passes Bill number {i}") for i in range(1, 6)]
    spec += [("economy", "national", f"Economy {i}") for i in range(1, 4)]
    cards, picks = _area_cards(spec)
    final = ca.choose_final(cards, picks)
    national = [c for c in final if ca.card_region(c, picks[c["pid"]]) == "national"]
    assert [c["category"] for c in national[:3]] == ["polity"] * 3
    assert sum(c["category"] == "economy" for c in national) >= 2


def test_select_prompt_flags_landmarks_and_asks_for_coverage():
    cands = [{"id": "c1", "title": "President assents to Constitution (107th Amendment) Bill", "source": "x"},
             {"id": "c2", "title": "Cabinet approves Sagarmala 2.0", "source": "x"}]
    prompt = ca.select_prompt(cands, {"mix": {}, "examples": []}, [], "national", 16)
    lines = {json.loads(l)["id"]: json.loads(l) for l in prompt.splitlines() if l.startswith('{"id"')}
    assert lines["c1"].get("landmark") is True and "landmark" not in lines["c2"]
    assert "COVERAGE" in prompt and "LANDMARKS FIRST" in prompt


def test_pib_feed_falls_back_to_its_other_address():
    feed = ("<rss><channel><item><title>Cabinet approves scheme</title><link>https://pib.gov.in/x</link>"
            "<pubDate>Sun, 07 Dec 2026 10:00:00 +0530</pubDate></item></channel></rss>")

    def get(url, timeout):
        if url == ca.FEED_FALLBACKS["PIB"][0]:
            return feed
        ca._fetch_note.error = "timed out"
        return None

    rows, report, errors = ca.collect_feed_items([("PIB", "primary", "official")], DAY, get)
    assert report == {"PIB": 1} and errors == {} and rows[0]["kind"] == "official"


def test_new_topic_feeds_are_google_news_searches_for_the_day():
    names = {name for name, _, _ in ca.DEFAULT_FEEDS}
    for area in ("Parliament & Constitution", "Courts", "Defence", "Foreign affairs", "Climate & pollution"):
        assert f"Google News: {area}" in names
    urls = [u for n, u, _ in ca.DEFAULT_FEEDS if n.startswith("Google News: ")]
    assert all("when:1d" in u and " " not in u for u in urls)


def test_pages_lists_published_days_for_the_website(client, fake_db):
    fake_db.queue_for("ca_editions", ExecuteResult(data=[{"edition_date": "2026-12-13"}, {"edition_date": "2026-12-12"},
                                                         {"edition_date": "2026-12-11"}]))
    fake_db.queue_for("ca_items", ExecuteResult(data=[
        {"edition_date": "2026-12-13", "rank": 1, "category": "polity", "tags": ["UPSC"],
         "en": {"headline": "President assents to the amendment"}, "sources": ["pib.gov.in", "thehindu.com"]},
        {"edition_date": "2026-12-13", "rank": 3, "category": "mystery", "tags": [], "en": {"headline": "Odd one"},
         "sources": None},
        {"edition_date": "2026-12-12", "rank": 2, "category": "economy", "tags": ["UPSC"], "en": {}, "sources": []},
    ]))
    fake_db.queue_for("ca_mcqs", ExecuteResult(data=[
        {"edition_date": "2026-12-13", "rank": 1, "item_rank": 1, "answer": "B", "en": {"question": "Q1"}},
        {"edition_date": "2026-12-13", "rank": 2, "item_rank": 2, "answer": "C", "en": {"question": "about a hidden card"}},
    ]))
    body = client.get("/ca/pages").json()
    # 12 Dec has no readable story and 11 Dec none at all: neither gets pages
    assert [e["date"] for e in body["editions"]] == ["2026-12-13"]
    first, odd = body["editions"][0]["items"]
    assert first["category_label"] == "Polity & Governance" and first["source_names"] == ["PIB", "The Hindu"]
    assert "sources" not in first and odd["category_label"] == "Current affairs"
    assert [m["rank"] for m in body["editions"][0]["mcqs"]] == [1]


def test_pages_page_through_more_than_one_database_page(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "_PAGE_ROWS", 2)
    fake_db.queue_for("ca_editions", ExecuteResult(data=[{"edition_date": "2026-12-13"}]))
    rows = [{"edition_date": "2026-12-13", "rank": r, "category": "economy", "tags": [], "en": {"headline": f"H{r}"},
             "sources": []} for r in range(1, 6)]
    fake_db.queue_for("ca_items", ExecuteResult(data=rows[:2]), ExecuteResult(data=rows[2:4]), ExecuteResult(data=rows[4:]))
    fake_db.queue_for("ca_mcqs", ExecuteResult(data=[]))
    body = client.get("/ca/pages").json()
    assert [i["rank"] for i in body["editions"][0]["items"]] == [1, 2, 3, 4, 5]


def test_pages_hidden_mode_is_404(client, monkeypatch):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    assert client.get("/ca/pages").status_code == 404


# ── backup regional papers on thin state days ────────────────────────────────

def _rss(items):
    body = "".join(
        f"<item><title>{t}</title><link>{u}</link><description>{t}.</description>"
        f"<pubDate>Mon, 07 Dec 2026 10:00:00 +0530</pubDate></item>" for t, u in items)
    return f"<rss><channel>{body}</channel></rss>"


BACKUP_FEEDS = [("Deccan Chronicle", "https://dc.test/rss", "news"), ("Hans India Telangana", "https://hans.test/tg", "news")]
BACKUP_BODIES = {
    "https://dc.test/rss": _rss([
        ("Telangana notifies new industrial policy", "https://www.deccanchronicle.com/southern-states/telangana/policy-1"),
        ("AP Cabinet clears Polavaram funds", "https://www.deccanchronicle.com/southern-states/andhra-pradesh/polavaram-2"),
        ("Chennai metro phase two opens", "https://www.deccanchronicle.com/southern-states/tamil-nadu/metro-3"),
        ("Actor's film crosses 100 crore", "https://www.deccanchronicle.com/entertainment/tollywood/film-4"),
    ]),
    "https://hans.test/tg": _rss([
        ("Telangana launches Indiramma housing phase two", "https://www.thehansindia.com/telangana/housing-5"),
        ("Andhra Pradesh story 0", "https://www.thehansindia.com/telangana/dup-6"),   # already a candidate
    ]),
}


def _select_llm(state_score):
    calls = []

    def llm(prompt, **kw):
        region = "national" if "Pick NATIONAL" in prompt else "state"
        ids = [json.loads(line)["id"] for line in prompt.splitlines() if line.startswith('{"id"')]
        calls.append((region, ids))
        return ca.LLMResult(json.dumps({"picks": [
            {"ids": [i], "score": 8 if region == "national" else state_score([i]), "category": "national" if region == "national" else "telangana",
             "tags": ["UPSC"] if region == "national" else ["TGPSC"]} for i in ids
        ]}))
    return llm, calls


def _select_candidates(n_state):
    return ca.merge_candidates(
        [_row(f"National story {i}", url=f"https://www.thehindu.com/n{i}") for i in range(20)]
        + [_row(f"Andhra Pradesh story {i}", url=f"https://www.thehindu.com/s{i}") for i in range(n_state)]
    )


def test_a_thin_state_day_reads_the_backup_papers():
    llm, calls = _select_llm(lambda ids: 8)
    candidates = _select_candidates(2)
    state = ca.step_select({"candidates": candidates}, llm=llm, get=lambda u, t: BACKUP_BODIES.get(u),
                           profile={}, recent_headlines=[], model="lite", day=DAY, backup_feeds=BACKUP_FEEDS)
    backup_call = calls[-1]
    assert backup_call[0] == "state" and len(calls) == 3
    titles = {c["id"]: c["title"] for c in state["candidates"]}
    # Only AP / Telangana sections of Deccan Chronicle, nothing already a candidate.
    assert sorted(titles[i] for i in backup_call[1]) == [
        "AP Cabinet clears Polavaram funds", "Telangana launches Indiramma housing phase two",
        "Telangana notifies new industrial policy",
    ]
    state_picks = [p for p in state["picks"] if p["region"] == "state"]
    assert len(state_picks) == 5
    assert state["state_backup"]["used"] and state["state_backup"]["picks"] == 3
    hans = next(p for p in state_picks if "Indiramma" in p["title"])
    assert hans["domains"] == ["thehansindia.com"] and ca.source_ok(hans, set(hans["domains"]))


def test_a_good_state_day_does_not_touch_the_backup_papers():
    llm, calls = _select_llm(lambda ids: 8)
    fetched = []
    state = ca.step_select({"candidates": _select_candidates(12)}, llm=llm,
                           get=lambda u, t: fetched.append(u) or BACKUP_BODIES.get(u),
                           profile={}, recent_headlines=[], model="lite", day=DAY, backup_feeds=BACKUP_FEEDS)
    assert len(calls) == 2 and "state_backup" not in state
    assert not any(u in BACKUP_BODIES for u in fetched)


def test_weak_state_picks_count_as_a_thin_day():
    # The selector scores most state stories below MIN_PICK_SCORE: they are dropped,
    # so the backup papers are read.
    llm, calls = _select_llm(lambda ids: 8 if any(i in ("c21", "c22") for i in ids) else 4)
    llm_calls_before = len(calls)
    state = ca.step_select({"candidates": _select_candidates(12)}, llm=llm, get=lambda u, t: BACKUP_BODIES.get(u),
                           profile={}, recent_headlines=[], model="lite", day=DAY, backup_feeds=BACKUP_FEEDS)
    assert llm_calls_before == 0 and len(calls) == 3 and state["state_backup"]["used"]


def test_regional_papers_stand_alone_only_for_state_stories():
    assert ca.source_ok({"region": "state"}, {"deccanchronicle.com"})
    assert ca.source_ok({"region": "state"}, {"thehansindia.com"})
    assert not ca.source_ok({"region": "national"}, {"thehansindia.com"})
    assert not ca.source_ok({"region": "state"}, {"telanganatoday.com"})


def test_selection_prompt_asks_for_quality_not_a_full_list():
    prompt = ca.select_prompt([{"id": "c1", "title": "T", "summary": ""}], {}, [], "national", 16)
    assert "never add a weak story to fill the list" in prompt
    assert "should be rare" not in prompt
    assert "score 6 or more" in prompt
