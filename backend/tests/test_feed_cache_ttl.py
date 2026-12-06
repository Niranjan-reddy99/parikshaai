"""The in-memory topic feed expires, so every instance picks up a rebuilt feed_summary."""
import time

import meta_cache


def test_fresh_memory_copy_is_served_without_a_db_read(monkeypatch):
    monkeypatch.setattr(meta_cache, "_feed_cache", {"subjects": ["old"]})
    monkeypatch.setattr(meta_cache, "_feed_cache_ts", time.time())
    monkeypatch.setattr(meta_cache, "_read_feed_summary_from_db", lambda: (_ for _ in ()).throw(AssertionError("no read")))
    assert meta_cache._get_public_feed_summary() == {"subjects": ["old"]}


def test_expired_memory_copy_is_replaced_from_the_db(monkeypatch):
    monkeypatch.setattr(meta_cache, "_feed_cache", {"subjects": ["old"]})
    monkeypatch.setattr(meta_cache, "_feed_cache_ts", time.time() - meta_cache._FEED_MEMORY_TTL_S - 1)
    monkeypatch.setattr(meta_cache, "_read_feed_summary_from_db", lambda: {"subjects": ["new"]})
    assert meta_cache._get_public_feed_summary() == {"subjects": ["new"]}
    assert meta_cache._feed_cache == {"subjects": ["new"]}
