CREATE TABLE IF NOT EXISTS "schedule_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL,
  "override_id" uuid NOT NULL REFERENCES "schedule_day_overrides"("id") ON DELETE CASCADE,
  "version" integer DEFAULT 1 NOT NULL,
  "document_type" varchar(50) DEFAULT 'term_override' NOT NULL,
  "status" varchar(30) DEFAULT 'issued' NOT NULL,
  "snapshot" jsonb NOT NULL,
  "integrity_hash" varchar(64) NOT NULL,
  "signed_file_name" varchar(255),
  "signed_file_mime" varchar(100),
  "signed_file_data" text,
  "uploaded_at" timestamp with time zone,
  "uploaded_by_id" uuid,
  "created_by_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "schedule_documents_tenant_override_idx" ON "schedule_documents" ("tenant_id", "override_id");
