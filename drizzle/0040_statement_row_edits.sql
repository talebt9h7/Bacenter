-- Corrections to a statement line: what the company printed stays in "original", next to when it was changed.
ALTER TABLE "courier_statement_rows" ADD COLUMN IF NOT EXISTS "original" jsonb;
ALTER TABLE "courier_statement_rows" ADD COLUMN IF NOT EXISTS "edited_at" timestamp;
