CREATE TYPE "public"."price_unit" AS ENUM('hour', 'match');--> statement-breakpoint
ALTER TABLE "providers" ADD COLUMN "contacts" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "providers" ADD COLUMN "base_price" integer;--> statement-breakpoint
ALTER TABLE "providers" ADD COLUMN "base_price_unit" "price_unit";--> statement-breakpoint
-- Carry over the old single free-text contact as one entry; the platform is unknown, so a generic label.
UPDATE "providers" SET "contacts" = jsonb_build_array(jsonb_build_object('platform', 'Liên hệ', 'value', "contact"))
WHERE "contact" IS NOT NULL AND btrim("contact") <> '';
