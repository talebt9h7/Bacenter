-- "Tell me when it's back": shoppers who left their name and phone on a sold-out colour.
-- The colour and size are stored by name too, so a request still reads correctly if the variant is replaced.
CREATE TABLE IF NOT EXISTS "stock_alerts" (
  "id" serial PRIMARY KEY,
  "product_id" text NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "variant_id" integer REFERENCES "product_variants"("id") ON DELETE SET NULL,
  "color" text NOT NULL DEFAULT '',
  "color_ar" text NOT NULL DEFAULT '',
  "size" text NOT NULL DEFAULT '',
  "size_ar" text NOT NULL DEFAULT '',
  "name" text NOT NULL,
  "phone" text NOT NULL,
  "status" text NOT NULL DEFAULT 'waiting',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "contacted_at" timestamp
);
CREATE INDEX IF NOT EXISTS "stock_alerts_status_idx" ON "stock_alerts" ("status", "product_id");
CREATE INDEX IF NOT EXISTS "stock_alerts_variant_idx" ON "stock_alerts" ("variant_id");
-- One open request per phone for the same product, colour and size.
CREATE UNIQUE INDEX IF NOT EXISTS "stock_alerts_open_unique" ON "stock_alerts" ("product_id", "color", "size", "phone") WHERE "status" = 'waiting';
-- Names and phone numbers: only the store's own server may read them.
ALTER TABLE "stock_alerts" ENABLE ROW LEVEL SECURITY;
