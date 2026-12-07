-- Real student reviews, collected in the app.
--
-- One row per student (user_id is unique; sending again updates the row and puts it
-- back to 'pending'). A review is shown on the public website only when BOTH:
--   consent_public = true   the student ticked "Show my review on parikshagpt.in"
--   status = 'approved'     an admin approved it
-- Reviews with a low rating are private feedback (the app never offers the checkbox).
--
-- RLS on, no policies: only the backend (service role) reads or writes this table.
-- The public anon key sees nothing; the website reads approved reviews through
-- GET /reviews/public, which returns only display name, exam, rating and text.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.student_reviews (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         text        NOT NULL UNIQUE,
    rating          smallint    NOT NULL CHECK (rating BETWEEN 1 AND 5),
    body            text        NOT NULL DEFAULT '' CHECK (char_length(body) <= 600),
    display_name    text        CHECK (display_name IS NULL OR char_length(display_name) <= 40),
    exam            text        CHECK (exam IS NULL OR char_length(exam) <= 40),
    consent_public  boolean     NOT NULL DEFAULT false,
    status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    trigger         text        CHECK (trigger IS NULL OR char_length(trigger) <= 30),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    reviewed_at     timestamptz
);

CREATE INDEX IF NOT EXISTS student_reviews_public_idx
    ON public.student_reviews (status, consent_public, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS student_reviews_pending_idx
    ON public.student_reviews (status, created_at DESC);

ALTER TABLE public.student_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_reviews FROM anon, authenticated;
