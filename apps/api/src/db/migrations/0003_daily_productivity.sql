ALTER TABLE "tracker"."entries" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "tracker"."workspaces" ADD COLUMN "routines" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "entries_copy_source_unique" ON "tracker"."entries" USING btree ("workspace_id","day","source_key");