CREATE TABLE IF NOT EXISTS "schedule_policies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "work_schedule_id" uuid REFERENCES "work_schedules"("id") ON DELETE SET NULL,
  "name" varchar(255) NOT NULL,
  "pattern" varchar(50) DEFAULT '5x2' NOT NULL,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "daily_minutes" integer DEFAULT 504 NOT NULL,
  "weekly_minutes" integer DEFAULT 2520 NOT NULL,
  "break_minutes" integer DEFAULT 96 NOT NULL,
  "entry_time" time DEFAULT '08:00' NOT NULL,
  "break_start" time DEFAULT '12:00',
  "break_end" time DEFAULT '13:36',
  "exit_time" time DEFAULT '18:00' NOT NULL,
  "work_days" jsonb DEFAULT '[1,2,3,4,5]'::jsonb NOT NULL,
  "legal_basis" text,
  "status" varchar(20) DEFAULT 'published' NOT NULL,
  "created_by_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "schedule_policies_tenant_idx" ON "schedule_policies" ("tenant_id", "effective_from", "effective_to");

CREATE TABLE IF NOT EXISTS "schedule_day_overrides" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL,
  "override_date" date NOT NULL,
  "linked_date" date,
  "override_type" varchar(50) NOT NULL,
  "planned_minutes" integer DEFAULT 0 NOT NULL,
  "normal_minutes" integer DEFAULT 504 NOT NULL,
  "remaining_minutes" integer DEFAULT 0 NOT NULL,
  "remaining_treatment" varchar(50),
  "entry_time" time,
  "break_start" time,
  "break_end" time,
  "exit_time" time,
  "reason" text NOT NULL,
  "collective_agreement" text,
  "status" varchar(20) DEFAULT 'draft' NOT NULL,
  "requires_acknowledgement" boolean DEFAULT true NOT NULL,
  "acknowledged_at" timestamp with time zone,
  "created_by_id" uuid,
  "approved_by_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "schedule_day_overrides_tenant_emp_date_idx" ON "schedule_day_overrides" ("tenant_id", "employee_id", "override_date");
