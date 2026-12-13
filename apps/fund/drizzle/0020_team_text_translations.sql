CREATE TABLE "team_text_translations" (
	"key" text PRIMARY KEY NOT NULL,
	"text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
