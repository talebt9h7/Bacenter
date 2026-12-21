-- Delivery-company PDF statements: every waybill line, the order it matched, and what still needs review (additive only).
CREATE TABLE IF NOT EXISTS "courier_statements" (
  "id" serial PRIMARY KEY,
  "courier_id" integer NOT NULL REFERENCES "couriers"("id"),
  "settlement_id" integer NOT NULL REFERENCES "courier_settlements"("id") ON DELETE CASCADE,
  "statement_no" text NOT NULL,
  "statement_at" timestamp NOT NULL,
  "file_name" text,
  "gross_iqd" integer NOT NULL,
  "fees_iqd" integer NOT NULL,
  "net_iqd" integer NOT NULL,
  "old_net_iqd" integer NOT NULL DEFAULT 0,
  "old_payment_id" integer,
  "old_movement_id" integer,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "courier_statements_no_idx" ON "courier_statements" ("courier_id", "statement_no");
CREATE INDEX IF NOT EXISTS "courier_statements_settlement_idx" ON "courier_statements" ("settlement_id");

CREATE TABLE IF NOT EXISTS "courier_statement_rows" (
  "id" serial PRIMARY KEY,
  "statement_id" integer NOT NULL REFERENCES "courier_statements"("id") ON DELETE CASCADE,
  "serial" integer NOT NULL,
  "waybill" text NOT NULL,
  "phone" text NOT NULL,
  "governorate" text NOT NULL DEFAULT '',
  "row_date" text NOT NULL,
  "amount_iqd" integer NOT NULL,
  "old_amount_iqd" integer,
  "fee_iqd" integer NOT NULL,
  "note" text NOT NULL DEFAULT '',
  "kind" text NOT NULL,
  "reason" text NOT NULL DEFAULT '',
  "order_id" integer,
  "order_before" jsonb,
  "movement_id" integer,
  "resolved_at" timestamp,
  "resolution" text
);
CREATE INDEX IF NOT EXISTS "courier_statement_rows_statement_idx" ON "courier_statement_rows" ("statement_id");
CREATE INDEX IF NOT EXISTS "courier_statement_rows_waybill_idx" ON "courier_statement_rows" ("waybill");
CREATE INDEX IF NOT EXISTS "courier_statement_rows_order_idx" ON "courier_statement_rows" ("order_id");

-- Same as every other table: no access through the public API, only the app's own connection.
ALTER TABLE "courier_statements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "courier_statement_rows" ENABLE ROW LEVEL SECURITY;
