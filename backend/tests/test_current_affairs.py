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

RSS = """<?xml version="1.0"?><rss><channel>
<item><title>Cabinet approves PM-SETU scheme with outlay of Rs 1,500 crore</title>
<description>The Union Cabinet on Sunday approved the scheme for 1,000 ITIs.</description>
<link>https://pib.gov.in/release/1</link><pubDate>Sun, 07 Dec 2026 10:00:00 +0530</pubDate></item>
<item><title>Old story from last week</title><description>x</description>
<link>https://pib.gov.in/release/0</link><pubDate>Mon, 01 Dec 2026 10:00:00 +0530</pubDate></item>
<item><title>Andhra Pradesh signs MoU for green hydrogen hub at Kakinada</title>
<description>The state signed an MoU worth Rs 12,000 crore.</description>
<link>https://www.thehindu.com/ap/1</link><pubDate>Sun, 07 Dec 2026 12:00:00 +0530</pubDate></item>
</channel></rss>"""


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
    rows, report = ca.collect_feed_items([("PIB", "u", "official")], DAY, lambda url, t: RSS)
    titles = [r["title"] for r in rows]
    assert "Old story from last week" not in titles
    assert len(rows) == 2 and report["PIB"] == 2


def test_tags_are_normalised_and_ordered():
    assert ca.order_tags(["Police", "TSPSC", "UPSC", "junk"]) == ["UPSC", "TGPSC", "Police"]


def test_official_domains():
    assert ca.is_official("https://www.pib.gov.in/x")
    assert ca.is_official("ap.nic.in")
    assert not ca.is_official("thehindu.com")


def test_publish_time_is_six_pm_ist():
    assert ca.publish_at_for(DAY).isoformat() == "2026-12-07T18:00:00+05:30"


# ── full build with a fake Gemini ────────────────────────────────────────────

EVIDENCE_FACTS = {
    "c1": "Cabinet approves PM-SETU scheme with outlay of Rs 1,500 crore",
}


def _card(pid, headline, facts, kf=None):
    return {
        "pid": pid, "category": "schemes", "tags": ["UPSC", "APPSC", "TGPSC"],
        "headline": headline, "summary": headline + ".", "facts": facts,
        "key_fact": kf, "exam_angle": "Asked as a scheme-objective question.", "static_link": "",
    }


class FakeLLM:
    def __init__(self):
        self.calls = []

    def __call__(self, prompt, *, model, grounded=False, json_mode=False, **_):
        self.calls.append((model, grounded, prompt[:60]))
        if prompt.startswith("You are collecting"):
            return ca.LLMResult(json.dumps({"items": [{
                "headline": f"Search item {len(self.calls)}", "facts": ["RBI kept repo rate at 5.5 per cent"],
                "sources": ["rbi.org.in", "made-up.com"], "date": "2026-12-07",
            }]}), domains=["rbi.org.in"])
        if prompt.startswith("You choose"):
            ids = {}
            for line in prompt.splitlines():
                if line.startswith('{"id"'):
                    row = json.loads(line)
                    ids.setdefault(row["title"], row["id"])
            search = [i for t, i in ids.items() if t.startswith("Search item")]
            pick = lambda word: next(i for t, i in ids.items() if word in t)  # noqa: E731
            return ca.LLMResult(json.dumps({"picks": [
                {"ids": [pick("PM-SETU")], "score": 9, "category": "schemes", "tags": ["UPSC", "APPSC", "TGPSC", "Police"]},
                {"ids": [pick("green hydrogen")], "score": 8, "category": "andhra-pradesh", "tags": ["APPSC"]},
                {"ids": [search[0]], "score": 8, "category": "economy", "tags": ["UPSC", "APPSC", "TGPSC"]},
                {"ids": [search[1]], "score": 7, "category": "economy", "tags": ["UPSC"]},
                {"ids": [search[2]], "score": 7, "category": "national", "tags": ["UPSC"]},
                {"ids": [search[3]], "score": 3, "category": "national", "tags": ["UPSC"]},
            ]}))
        if prompt.startswith("Write today's"):
            cards = [
                _card("p1", "Cabinet approves PM-SETU for ITIs",
                      ["Outlay of **₹1,500 crore**", "Covers **1,000 ITIs**"], {"label": "Outlay", "value": "₹1,500 crore"}),
                _card("p2", "AP signs green hydrogen MoU at Kakinada",
                      ["MoU worth **₹12,000 crore**", "Hub at **Kakinada**"]),
                _card("p3", "RBI keeps repo rate unchanged",
                      ["Repo rate at **5.5 per cent**", "Decision by the **MPC**"]),
                _card("p4", "Repo rate decision explained",
                      ["Repo rate at **5.5 per cent**", "Policy stance is **neutral**"]),
                # invented number: dropped by the evidence check
                _card("p5", "Search item says 99,999 jobs",
                      ["Creates **99,999 jobs**", "Another fact here"]),
            ]
            mcqs = [{"pid": "p1", "question": "What is the outlay of PM-SETU?",
                     "options": {"A": "₹1,500 crore", "B": "₹2,000 crore", "C": "₹500 crore", "D": "₹900 crore"},
                     "answer": "A", "explanation": "₹1,500 crore."}]
            return ca.LLMResult(json.dumps({"cards": cards, "mcqs": mcqs}))
        if prompt.startswith("Fact-check"):
            if "green hydrogen" in prompt:
                return ca.LLMResult(json.dumps({"recent": True, "verdicts": {"H": "confirmed", "S": "confirmed", "F1": "confirmed", "F2": "confirmed"}}),
                                    domains=["thehindu.com", "deccanchronicle.com"])
            if "Repo rate decision" in prompt:
                # one fact unconfirmed -> card has only 1 fact left -> dropped
                return ca.LLMResult(json.dumps({"recent": True, "verdicts": {"H": "confirmed", "S": "confirmed", "F1": "confirmed", "F2": "unsure"}}))
            return ca.LLMResult(json.dumps({"recent": True, "verdicts": {"H": "confirmed", "S": "confirmed", "F1": "confirmed", "F2": "confirmed", "K": "confirmed"}}),
                                domains=["pib.gov.in"] if "PM-SETU" in prompt else [])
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
    if url == "feed":
        return RSS
    if "thehindu" in url:
        return "<html><p>" + "Andhra Pradesh signed an MoU worth Rs 12,000 crore for a green hydrogen hub at Kakinada port. " * 2 + "</p></html>"
    return None


def _deps():
    return ca.Deps(llm=FakeLLM(), get=_get, profile={"mix": {"Schemes": "20%"}, "examples": ["Which scheme..."]},
                   recent_headlines=[], feeds=[("PIB", "feed", "official")])


def test_full_build_keeps_only_checked_cards():
    deps = _deps()
    stage, state = ca.advance("collect", {}, DAY, deps, budget_s=999)
    assert stage == "done"
    cards = state["cards"]
    headlines = [c["headline"] for c in cards]
    assert headlines == ["Cabinet approves PM-SETU for ITIs", "AP signs green hydrogen MoU at Kakinada",
                         "RBI keeps repo rate unchanged"]
    assert [c["rank"] for c in cards] == [1, 2, 3]
    assert state["written_count"] == 4
    assert "99,999" not in json.dumps(cards)
    assert len(cards) <= ca.MAX_CARDS
    # an official source, two news sources, and an official search source all pass
    assert "pib.gov.in" in cards[0]["sources"]
    assert {"thehindu.com", "deccanchronicle.com"} <= set(cards[1]["sources"])
    assert cards[2]["sources"] == ["rbi.org.in"]
    assert state["mcqs"][0]["item_rank"] == 1
    # Telugu: card 1 translated, card 2 broke a number so it stays English
    assert state["te_cards"]["1"]["headline"].startswith("తెలుగు")
    assert "2" not in state["te_cards"]
    items, mcqs = ca.final_rows(state, DAY)
    assert items[0]["te"] and items[1]["te"] is None and items[2]["te"]
    assert mcqs[0]["answer"] == "A" and mcqs[0]["rank"] == 1


def test_search_sources_only_count_when_search_returned_them():
    rows, _ = ca.collect_search_items(DAY, FakeLLM(), "m")
    assert rows and all(r["domains"] == ["rbi.org.in"] for r in rows)
    assert rows[0]["kind"] == "official"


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
    verdict = {"recent": True, "verdicts": {"H": "confirmed", "S": "confirmed", "F1": "confirmed", "F2": "confirmed"}}
    assert ca.apply_verdicts(card, verdict, [], {"domains": ["onlyone.com"], "official": False}) is None
    assert ca.apply_verdicts(card, verdict, ["two.com"], {"domains": ["onlyone.com"], "official": False})
    assert ca.apply_verdicts(card, {**verdict, "recent": False}, ["pib.gov.in"], {"domains": [], "official": True}) is None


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


def _as(app, user):
    app.dependency_overrides[mod.optional_user] = lambda: user


ITEM = {"id": 5, "rank": 1, "category": "schemes", "tags": ["UPSC"], "en": {"headline": "H"}, "te": None,
        "hidden": False, "report_count": 0}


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
    # the MCQ about a card that is not shown is left out
    assert [m["rank"] for m in body["mcqs"]] == [1]
    assert "stats" not in body


def test_edition_preview_needs_admin(client, app, fake_db, monkeypatch):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    _as(app, {"uid": "x", "email": "someone@example.com"})
    assert client.get("/ca/edition?preview=1").status_code == 404
    _as(app, {"uid": "a", "email": "admin@example.com"})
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


def test_report_hides_after_three_people(client, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": 5, "hidden": False}]),
        ExecuteResult(data=[]),
        ExecuteResult(data=[], count=3),
        ExecuteResult(data=[{"id": 5}]),
    )
    updates = []
    original = fake_db.table

    def table(name=None):
        chain = original(name)
        if name == "ca_items":
            class Spy:
                def __getattr__(self, attr):
                    if attr == "update":
                        return lambda fields: (updates.append(fields), chain)[1]
                    return getattr(chain, attr)
            return Spy()
        return chain

    fake_db.table = table
    assert client.post("/ca/items/5/report", json={"reason": "wrong date"}).json() == {"ok": True}
    assert updates == [{"report_count": 3, "hidden": True}]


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
    """Build in one call, save rows, publish (it is after 6 PM) and queue a push."""
    now = datetime(2026, 12, 7, 12, 40, tzinfo=timezone.utc)  # 6:10 PM IST
    edition = {"edition_date": "2026-12-07", "status": "building", "stage": "collect", "state": {}, "attempts": 0}
    ready = dict(edition, status="ready", stats={"cards": 2})
    fake_db.queue(
        ExecuteResult(data=[edition]),          # _ensure_edition -> existing
        ExecuteResult(data=[edition]),          # _take_lock
        *[ExecuteResult(data=[{}])] * 5,        # progress saves (5 stages)
        ExecuteResult(data=[]),                 # delete mcqs
        ExecuteResult(data=[]),                 # delete items
        ExecuteResult(data=[{}]),               # insert items
        ExecuteResult(data=[{}]),               # insert mcqs
        ExecuteResult(data=[{}]),               # status ready
        ExecuteResult(data=[{}]),               # release lock
        ExecuteResult(data=[ready]),            # _publish reads edition
        ExecuteResult(data=[{}]),               # mark published
        ExecuteResult(data=[{}]),               # push_broadcasts upsert
    )
    pushed = []
    monkeypatch.setattr(mod._rem, "_run_updates", lambda n: pushed.append(n) or {"sent": 4})
    result = mod.run_build(DAY, now, deps=_deps(), budget_s=999)
    assert result["status"] == "ready" and result["published"] is True
    assert result["stats"]["cards"] == 3 and result["stats"]["telugu_cards"] == 2
    assert pushed == [now]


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


def test_hidden_mode_never_publishes(monkeypatch, fake_db):
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: "hidden")
    now = datetime(2026, 12, 7, 12, 40, tzinfo=timezone.utc)
    fake_db.queue(ExecuteResult(data=[{"edition_date": "2026-12-07", "status": "ready", "stats": {}}]))
    assert mod._publish(DAY, now) == {"published": False, "reason": "ca_mode is hidden"}
