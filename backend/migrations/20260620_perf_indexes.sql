-- Performance indexes for high-traffic student flows.
-- Apply in Supabase SQL editor during a quiet window.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'questions' AND column_name = 'public_visibility'
  ) THEN
    EXECUTE '
      CREATE INDEX IF NOT EXISTS idx_questions_public_paper_number
      ON questions (paper_id, question_number)
      WHERE is_active = TRUE AND public_visibility = ''visible''
    ';

    EXECUTE '
      CREATE INDEX IF NOT EXISTS idx_questions_public_exam_paper_number
      ON questions (exam_name, exam_year, paper_id, question_number)
      WHERE is_active = TRUE AND public_visibility = ''visible''
    ';

    EXECUTE '
      CREATE INDEX IF NOT EXISTS idx_questions_public_paper_subject_topic
      ON questions (paper_id, canonical_subject, canonical_topic_family, question_number)
      WHERE is_active = TRUE AND public_visibility = ''visible''
    ';
  ELSE
    EXECUTE '
      CREATE INDEX IF NOT EXISTS idx_questions_active_paper_number
      ON questions (paper_id, question_number)
      WHERE is_active = TRUE
    ';

    EXECUTE '
      CREATE INDEX IF NOT EXISTS idx_questions_active_exam_paper_number
      ON questions (exam_name, exam_year, paper_id, question_number)
      WHERE is_active = TRUE
    ';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_user_attempts_uid_subject_time
ON user_attempts (firebase_uid, subject, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_attempts_uid_topic_time
ON user_attempts (firebase_uid, topic, subtopic, attempted_at DESC);
