CREATE TABLE "tracker"."refresh_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "tracker"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "tracker"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refresh_tokens_session" ON "tracker"."refresh_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_active_session" ON "tracker"."refresh_tokens" USING btree ("session_id") WHERE "tracker"."refresh_tokens"."used_at" is null;
--> statement-breakpoint
REVOKE ALL ON TABLE "tracker"."refresh_tokens" FROM PUBLIC;
