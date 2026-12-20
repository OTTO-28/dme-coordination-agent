ALTER TABLE "calls" ADD COLUMN "placed_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "due_actions" ADD COLUMN "claimed_at" timestamp with time zone;