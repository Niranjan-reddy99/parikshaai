-- Free topic practice: 5 clean questions per topic that every signed-in student
-- can practise (answer + explanation) without Premium.
--
-- A question is chosen only when it is:
--   * live and shown to students (active, visible, structurally valid, practice-ready,
--     not waiting for review, no open quality issues, never flagged by a student)
--   * answered with a verified A-D key
--   * complete: question text, four different non-empty options, its picture if it has one
--   * explained: a stored explanation of 250+ characters that does not doubt the key
--   * not a repeat: one copy per identical question text, and per near-identical
--     question (same opening and same options), across every paper
--
-- refresh_free_topic_questions() rebuilds the list. It keeps questions already
-- chosen (so a student's free 5 do not change from day to day), spreads the 5
-- across different papers, prefers official solutions and newer papers, refuses
-- to replace a healthy list with a much smaller one, and logs every run.
-- pg_cron runs it every 6 hours. The backend re-checks each question when it
-- serves it, so a question hidden in between is never shown.

CREATE TABLE IF NOT EXISTS public.free_topic_questions (
    question_id            uuid PRIMARY KEY REFERENCES public.questions(id) ON DELETE CASCADE,
    canonical_subject      text        NOT NULL,
    canonical_topic_family text        NOT NULL,
    rank                   smallint    NOT NULL,
    refreshed_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS free_topic_questions_topic_idx
    ON public.free_topic_questions (canonical_subject, canonical_topic_family, rank);
ALTER TABLE public.free_topic_questions ENABLE ROW LEVEL SECURITY;  -- service role only

CREATE TABLE IF NOT EXISTS public.free_topic_refresh_log (
    id          bigserial   PRIMARY KEY,
    ran_at      timestamptz NOT NULL DEFAULT now(),
    ok          boolean     NOT NULL,
    questions   integer,
    topics      integer,
    full_topics integer,
    short_topics jsonb,
    error       text
);
ALTER TABLE public.free_topic_refresh_log ENABLE ROW LEVEL SECURITY;  -- service role only

CREATE OR REPLACE FUNCTION public.refresh_free_topic_questions(p_per_topic integer DEFAULT 5)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_old    integer;
    v_new    integer;
    v_topics integer;
    v_full   integer;
    v_short  jsonb;
BEGIN
    IF p_per_topic IS NULL OR p_per_topic < 1 OR p_per_topic > 20 THEN
        RAISE EXCEPTION 'p_per_topic must be between 1 and 20, got %', p_per_topic;
    END IF;

    SELECT count(*) INTO v_old FROM free_topic_questions;

    DROP TABLE IF EXISTS _free_topic_pick;
    CREATE TEMP TABLE _free_topic_pick ON COMMIT DROP AS
    WITH base AS (
        SELECT q.id,
               q.canonical_subject      AS s,
               q.canonical_topic_family AS t,
               q.paper_id,
               coalesce(q.exam_year, 0) AS exam_year,
               (e.source = 'official_solution') AS official,
               EXISTS (SELECT 1 FROM free_topic_questions f WHERE f.question_id = q.id) AS kept,
               md5(lower(regexp_replace(q.question_text, '[^[:alnum:]]', '', 'g'))) AS text_key,
               md5(
                   left(lower(regexp_replace(q.question_text, '[^[:alnum:]]', '', 'g')), 60) || '|' ||
                   array_to_string(ARRAY(
                       SELECT lower(regexp_replace(o, '[^[:alnum:]]', '', 'g'))
                       FROM unnest(ARRAY[q.option_a, q.option_b, q.option_c, q.option_d]) o
                       ORDER BY 1
                   ), '|')
               ) AS near_key
        FROM questions q
        JOIN explanations e ON e.question_id = q.id
        WHERE q.is_active
          AND q.public_visibility = 'visible'
          AND q.structural_status = 'valid'
          AND q.practice_ready
          AND NOT coalesce(q.needs_review, false)
          AND NOT coalesce(q.review_required, false)
          AND q.answer_status = 'verified'
          AND q.has_key
          AND q.correct_answer IN ('A', 'B', 'C', 'D')
          AND coalesce(q.flag_count, 0) = 0
          AND q.primary_issue_code IS NULL
          AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(q.issue_codes) = 'array' THEN q.issue_codes END), 0) = 0
          AND coalesce(q.explanation_status, '') <> 'contradiction'
          AND (NOT coalesce(q.has_image, false) OR coalesce(q.image_url, '') <> '')
          AND length(trim(coalesce(q.question_text, ''))) >= 25
          AND coalesce(q.canonical_subject, '') <> ''
          AND coalesce(q.canonical_topic_family, '') <> ''
          AND length(trim(coalesce(q.option_a, ''))) > 0
          AND length(trim(coalesce(q.option_b, ''))) > 0
          AND length(trim(coalesce(q.option_c, ''))) > 0
          AND length(trim(coalesce(q.option_d, ''))) > 0
          AND (SELECT count(DISTINCT lower(trim(o)))
               FROM unnest(ARRAY[q.option_a, q.option_b, q.option_c, q.option_d]) o) = 4
          AND e.source NOT IN ('official-deleted', 'gemini-2.5-flash-cot-unverified-answer')
          AND length(coalesce(e.explanation, '')) >= 250
          AND e.explanation NOT LIKE '%[FLAG: verify answer]%'
          AND e.explanation !~* '(recorded key|official key|answer key (is|may|says|shows)|but by the standard|disputed|ambiguous|does not match|doesn''t match|none of the (given )?options|contradict|appears to be (an )?error|likely (a )?typo|cannot be determined|insufficient information)'
    ),
    one_per_text AS (
        SELECT DISTINCT ON (text_key) *
        FROM base
        ORDER BY text_key, kept DESC, official DESC, exam_year DESC, id
    ),
    one_per_near AS (
        SELECT DISTINCT ON (near_key) *
        FROM one_per_text
        ORDER BY near_key, kept DESC, official DESC, exam_year DESC, id
    ),
    spread AS (
        SELECT *,
               row_number() OVER (PARTITION BY s, t, paper_id
                                  ORDER BY kept DESC, official DESC, md5(id::text)) AS paper_rank
        FROM one_per_near
    ),
    ranked AS (
        SELECT *,
               row_number() OVER (PARTITION BY s, t
                                  ORDER BY kept DESC, paper_rank, official DESC, exam_year DESC, md5(id::text)) AS rk
        FROM spread
    )
    SELECT id, s, t, rk::smallint AS rk
    FROM ranked
    WHERE rk <= p_per_topic;

    SELECT count(*), count(DISTINCT (s, t)),
           count(*) FILTER (WHERE rk = p_per_topic)
      INTO v_new, v_topics, v_full
      FROM _free_topic_pick;

    SELECT coalesce(jsonb_agg(jsonb_build_object('subject', a.s, 'topic', a.t, 'total', a.total, 'free', a.free)
                              ORDER BY a.total DESC), '[]'::jsonb)
      INTO v_short
      FROM (
          SELECT q.canonical_subject AS s, q.canonical_topic_family AS t, count(*) AS total,
                 (SELECT count(*) FROM _free_topic_pick p
                   WHERE p.s = q.canonical_subject AND p.t = q.canonical_topic_family) AS free
          FROM questions q
          WHERE q.is_active AND q.public_visibility = 'visible'
            AND coalesce(q.canonical_topic_family, '') <> ''
          GROUP BY 1, 2
      ) a
     WHERE a.free < p_per_topic;

    -- A sudden large drop means bad data (a broken retag, a mass hide), not a
    -- real change: keep yesterday's list and say why.
    IF v_old > 0 AND v_new < v_old * 0.6 THEN
        INSERT INTO free_topic_refresh_log (ok, questions, topics, full_topics, short_topics, error)
        VALUES (false, v_new, v_topics, v_full, v_short,
                format('refused: list would shrink from %s to %s questions', v_old, v_new));
        RETURN jsonb_build_object('ok', false, 'kept', v_old, 'would_be', v_new);
    END IF;

    DELETE FROM free_topic_questions;
    INSERT INTO free_topic_questions (question_id, canonical_subject, canonical_topic_family, rank)
    SELECT id, s, t, rk FROM _free_topic_pick;

    INSERT INTO free_topic_refresh_log (ok, questions, topics, full_topics, short_topics)
    VALUES (true, v_new, v_topics, v_full, v_short);

    RETURN jsonb_build_object('ok', true, 'questions', v_new, 'topics', v_topics,
                              'full_topics', v_full, 'short_topics', jsonb_array_length(v_short));
EXCEPTION WHEN OTHERS THEN
    INSERT INTO free_topic_refresh_log (ok, error) VALUES (false, SQLERRM);
    RETURN jsonb_build_object('ok', false, 'error', SQLERRM);
END;
$fn$;

REVOKE ALL ON FUNCTION public.refresh_free_topic_questions(integer) FROM PUBLIC, anon, authenticated;

-- Every 6 hours (minute 13). Re-scheduling with the same name replaces the job.
SELECT cron.schedule(
    'refresh-free-topic-questions',
    '13 */6 * * *',
    $job$ SELECT public.refresh_free_topic_questions(5); $job$
);

-- Fill the list now.
SELECT public.refresh_free_topic_questions(5);
