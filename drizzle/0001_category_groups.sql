ALTER TABLE "categories" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "award_group" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "division" text;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_election_slug_unique" UNIQUE("election_id","slug");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_division_check" CHECK ("categories"."division" in ('male','female'));