-- WhatsApp Cloud API: contacts, messages (also the sending queue), the texts approved by Meta, and campaigns.
-- Adds four new tables only; no existing table is touched. Safe to run more than once.
CREATE TABLE IF NOT EXISTS "wa_contacts" (
  "id" serial PRIMARY KEY,
  "phone" text CONSTRAINT "wa_contacts_phone_unique" UNIQUE,
  "bsuid" text CONSTRAINT "wa_contacts_bsuid_unique" UNIQUE,
  "name" text NOT NULL DEFAULT '',
  "username" text NOT NULL DEFAULT '',
  "opted_out" boolean NOT NULL DEFAULT false,
  "marketing" text NOT NULL DEFAULT '',
  "marketing_at" timestamp,
  "marketing_source" text NOT NULL DEFAULT '',
  "ads_asked_at" timestamp,
  "unread" integer NOT NULL DEFAULT 0,
  "last_inbound_at" timestamp,
  "last_message_at" timestamp,
  "last_preview" text NOT NULL DEFAULT '',
  "last_direction" text NOT NULL DEFAULT '',
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "wa_contacts_inbox_idx" ON "wa_contacts" ("last_message_at");

CREATE TABLE IF NOT EXISTS "wa_campaigns" (
  "id" serial PRIMARY KEY,
  "name" text NOT NULL,
  "status" text NOT NULL DEFAULT 'draft',
  "audience" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "body" text NOT NULL DEFAULT '',
  "image" text NOT NULL DEFAULT '',
  "button_text" text NOT NULL DEFAULT '',
  "target" text NOT NULL DEFAULT '/',
  "coupon_code" text NOT NULL DEFAULT '',
  "template" text CONSTRAINT "wa_campaigns_template_unique" UNIQUE,
  "reason" text NOT NULL DEFAULT '',
  "daily_limit" integer NOT NULL DEFAULT 200,
  "send_at" timestamp,
  "started_at" timestamp,
  "resumed_at" timestamp,
  "finished_at" timestamp,
  "created_by" text NOT NULL DEFAULT '',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "wa_campaigns_status_idx" ON "wa_campaigns" ("status");

CREATE TABLE IF NOT EXISTS "wa_messages" (
  "id" serial PRIMARY KEY,
  "contact_id" integer NOT NULL REFERENCES "wa_contacts"("id") ON DELETE CASCADE,
  "direction" text NOT NULL,
  "kind" text NOT NULL,
  "event" text,
  "order_id" integer REFERENCES "orders"("id") ON DELETE SET NULL,
  "action" text,
  "type" text NOT NULL DEFAULT 'text',
  "body" text NOT NULL DEFAULT '',
  "media" jsonb,
  "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "template" text,
  "category" text,
  "billable" boolean,
  "status" text NOT NULL,
  "error_code" integer,
  "error" text,
  "attempts" integer NOT NULL DEFAULT 0,
  "dedupe_key" text CONSTRAINT "wa_messages_dedupe_key_unique" UNIQUE,
  "wamid" text CONSTRAINT "wa_messages_wamid_unique" UNIQUE,
  "reply_to" text,
  "campaign_id" integer REFERENCES "wa_campaigns"("id") ON DELETE SET NULL,
  "clicked_at" timestamp,
  "clicks" integer NOT NULL DEFAULT 0,
  "sent_by" text,
  "send_after" timestamp NOT NULL DEFAULT now(),
  "claimed_at" timestamp,
  "sent_at" timestamp,
  "delivered_at" timestamp,
  "read_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "wa_messages_contact_idx" ON "wa_messages" ("contact_id", "id");
CREATE INDEX IF NOT EXISTS "wa_messages_order_idx" ON "wa_messages" ("order_id");
CREATE INDEX IF NOT EXISTS "wa_messages_created_idx" ON "wa_messages" ("created_at");
CREATE INDEX IF NOT EXISTS "wa_messages_campaign_idx" ON "wa_messages" ("campaign_id");
CREATE INDEX IF NOT EXISTS "wa_messages_queue_idx" ON "wa_messages" ("send_after") WHERE "status" IN ('queued','sending');

CREATE TABLE IF NOT EXISTS "wa_templates" (
  "id" serial PRIMARY KEY,
  "event" text NOT NULL,
  "version" integer NOT NULL,
  "name" text NOT NULL CONSTRAINT "wa_templates_name_unique" UNIQUE,
  "body" text NOT NULL,
  "category" text NOT NULL,
  "status" text NOT NULL DEFAULT 'PENDING',
  "reason" text NOT NULL DEFAULT '',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "wa_templates_event_version" ON "wa_templates" ("event", "version");

-- Customers' numbers and conversations: only the store's own server may read them.
ALTER TABLE "wa_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wa_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wa_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wa_campaigns" ENABLE ROW LEVEL SECURITY;
