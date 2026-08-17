-- Near-duplicate detection for Current Affairs ingestion: government press feeds
-- routinely publish the same event as separate releases from different regional
-- offices (different title, different URL, same underlying content) — plain
-- source_url dedup doesn't catch this. Reuses the same embedding already computed
-- for PYQ linking, just compared against other current_affairs_items instead of
-- questions, with a much higher threshold since this is same-register text
-- (news-summary vs news-summary) rather than cross-register (news vs MCQ).

CREATE OR REPLACE FUNCTION match_current_affairs_by_embedding(
    query_embedding vector(768),
    match_threshold float,
    match_count int
)
RETURNS TABLE (id UUID, title TEXT, similarity float)
LANGUAGE sql STABLE
AS $$
    SELECT
        current_affairs_items.id,
        current_affairs_items.title,
        1 - (current_affairs_items.embedding <=> query_embedding) AS similarity
    FROM current_affairs_items
    WHERE current_affairs_items.embedding IS NOT NULL
      AND 1 - (current_affairs_items.embedding <=> query_embedding) > match_threshold
    ORDER BY current_affairs_items.embedding <=> query_embedding ASC
    LIMIT match_count;
$$;
