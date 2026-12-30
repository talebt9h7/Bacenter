-- Copies of photos, voice notes and small files from WhatsApp chats (Meta deletes them after 7 to 30 days),
-- and the parts of a big file while it is being uploaded.
CREATE TABLE IF NOT EXISTS "wa_files" (
  "key" text PRIMARY KEY,
  "mime" text NOT NULL,
  "data" bytea NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);
ALTER TABLE "wa_files" ENABLE ROW LEVEL SECURITY;
