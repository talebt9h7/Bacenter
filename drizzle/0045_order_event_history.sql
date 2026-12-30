-- Who made each change to an order, and exactly what changed (field, before, after).
-- Events recorded before this have neither, and stay as they were.
ALTER TABLE "order_events" ADD COLUMN IF NOT EXISTS "actor_type" text;
ALTER TABLE "order_events" ADD COLUMN IF NOT EXISTS "actor_name" text;
ALTER TABLE "order_events" ADD COLUMN IF NOT EXISTS "changes" jsonb;
