ALTER TABLE "elections" ADD COLUMN "preview_token" text;--> statement-breakpoint
ALTER TABLE "elections" ADD CONSTRAINT "elections_preview_token_unique" UNIQUE("preview_token");