-- Current Affairs feature: syllabus-tagged daily feed, linked back to existing PYQs
-- via embedding similarity search (pgvector).

CREATE EXTENSION IF NOT EXISTS vector;

-- Embeddings for existing questions, used as the match target for "asked before" linking.
-- Nullable + backfilled separately (backend/backfill_question_embeddings.py) so this
-- migration itself stays fast and doesn't block on an AI call per existing row.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS embedding vector(768);

CREATE TABLE IF NOT EXISTS current_affairs_items (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source             TEXT NOT NULL,              -- 'PIB', 'PRS', 'Telangana IPR', etc.
    source_url         TEXT,
    published_date     DATE NOT NULL,
    title              TEXT NOT NULL,               -- original wording, never scraped verbatim
    summary            TEXT NOT NULL,
    why_in_news        TEXT,
    prelims_angle      TEXT,
    gs_paper           TEXT[] NOT NULL DEFAULT '{}',  -- e.g. {'GS2','GS3'}
    subject            TEXT NOT NULL,
    topic              TEXT NOT NULL,
    exam_relevance     TEXT[] NOT NULL DEFAULT '{}',  -- e.g. {'UPSC','APPSC','TSPSC'}
    linked_question_ids UUID[] NOT NULL DEFAULT '{}',  -- pgvector-matched past PYQs
    embedding          vector(768),
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    needs_review       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ca_published_active
    ON current_affairs_items (published_date DESC, is_active);

CREATE INDEX IF NOT EXISTS idx_ca_needs_review
    ON current_affairs_items (needs_review) WHERE needs_review = TRUE;

-- ivfflat requires an estimate of row count to pick a sensible list count; fine to create
-- early even with few rows — Postgres falls back to a sequential scan until there's enough
-- data for the index to be worth using, and it self-corrects as rows are added.
CREATE INDEX IF NOT EXISTS idx_ca_embedding
    ON current_affairs_items USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10);

CREATE INDEX IF NOT EXISTS idx_questions_embedding
    ON questions USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Supabase's REST API can't express `<=>` (cosine distance) queries directly through
-- .table() calls, so this is exposed as an RPC instead: supabase.rpc('match_questions_by_embedding', {...}).
-- Only returns is_active questions with an embedding, above match_threshold similarity
-- (1 - distance), closest first.
CREATE OR REPLACE FUNCTION match_questions_by_embedding(
    query_embedding vector(768),
    match_threshold float,
    match_count int
)
RETURNS TABLE (id UUID, similarity float)
LANGUAGE sql STABLE
AS $$
    SELECT
        questions.id,
        1 - (questions.embedding <=> query_embedding) AS similarity
    FROM questions
    WHERE questions.is_active = TRUE
      AND questions.embedding IS NOT NULL
      AND 1 - (questions.embedding <=> query_embedding) > match_threshold
    ORDER BY questions.embedding <=> query_embedding ASC
    LIMIT match_count;
$$;
