-- ============================================================================
-- VECTONIX WI26 - ADDITIVE CERTIFICATES SCHEMA UPGRADE
-- Safe, idempotent migration (non-destructive; adds missing audit/WI26 fields)
-- ============================================================================

ALTER TABLE public.certificates
    ADD COLUMN IF NOT EXISTS student_id TEXT,
    ADD COLUMN IF NOT EXISTS student_email TEXT,
    ADD COLUMN IF NOT EXISTS batch_id TEXT,
    ADD COLUMN IF NOT EXISTS internship_program TEXT,
    ADD COLUMN IF NOT EXISTS duration_label TEXT,
    ADD COLUMN IF NOT EXISTS verification_token TEXT,
    ADD COLUMN IF NOT EXISTS certificate_file_location TEXT,
    ADD COLUMN IF NOT EXISTS generated_at TIMESTAMPTZ DEFAULT NOW();

-- Indexes for fast lookup by student_id, batch_id, and verification_token
CREATE INDEX IF NOT EXISTS idx_certificates_student_id ON public.certificates(student_id);
CREATE INDEX IF NOT EXISTS idx_certificates_batch_id ON public.certificates(batch_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_verification_token
    ON public.certificates(verification_token)
    WHERE verification_token IS NOT NULL;
