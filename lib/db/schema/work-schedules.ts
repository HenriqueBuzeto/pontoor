import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  time,
  date,
  integer,
  boolean,
  jsonb,
} from "drizzle-orm/pg-core";
import { tenants } from "./tenants";
import { branches } from "./organizations";

export const scheduleTypes = [
  "fixed",       // jornada fixa
  "flexible",    // flexível
  "scale_5x2",   // 5x2
  "scale_6x1",   // 6x1
  "scale_12x36", // 12x36
  "partial",     // parcial
  "remote",      // remoto
  "custom",
] as const;
export type ScheduleType = (typeof scheduleTypes)[number];

export const workSchedules = pgTable("work_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 50 }),
  type: varchar("type", { length: 50 }).notNull().$type<ScheduleType>(),
  entryTime: time("entry_time"),
  exitTime: time("exit_time"),
  breakStart: time("break_start"),
  breakEnd: time("break_end"),
  breakMinutes: integer("break_minutes").default(60),
  toleranceLateMinutes: integer("tolerance_late_minutes").default(0),
  toleranceEarlyLeaveMinutes: integer("tolerance_early_leave_minutes").default(0),
  toleranceMarkMinutes: integer("tolerance_mark_minutes").default(0),
  dailyHours: integer("daily_hours").default(8), // em minutos
  weeklyHours: integer("weekly_hours").default(44), // em minutos (44h semanal)
  overtimeRule: varchar("overtime_rule", { length: 50 }).default("bank"), // bank, pay, mixed
  nightShiftStart: time("night_shift_start"), // 22:00 para adicional noturno
  nightShiftEnd: time("night_shift_end"),   // 05:00
  workDays: jsonb("work_days").$type<number[]>().default([1, 2, 3, 4, 5]), // 0=dom..6=sáb
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const scales = pgTable("scales", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  workScheduleId: uuid("work_schedule_id").references(() => workSchedules.id, { onDelete: "cascade" }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  pattern: varchar("pattern", { length: 50 }).notNull(), // 5x2, 6x1, 12x36
  cycleDays: integer("cycle_days"),
  workDaysInCycle: integer("work_days_in_cycle"),
  restDaysInCycle: integer("rest_days_in_cycle"),
  definition: jsonb("definition").$type<Array<{ day: number; entry?: string; exit?: string; breakStart?: string; breakEnd?: string }>>(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const scaleAssignments = pgTable("scale_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  employeeId: uuid("employee_id").notNull(), // FK em employees
  scaleId: uuid("scale_id").references(() => scales.id, { onDelete: "cascade" }).notNull(),
  effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
  effectiveTo: timestamp("effective_to", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type WorkSchedule = typeof workSchedules.$inferSelect;
export type Scale = typeof scales.$inferSelect;
export type ScaleAssignment = typeof scaleAssignments.$inferSelect;

export const schedulePolicies = pgTable("schedule_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  workScheduleId: uuid("work_schedule_id").references(() => workSchedules.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  pattern: varchar("pattern", { length: 50 }).default("5x2").notNull(),
  effectiveFrom: date("effective_from").notNull(),
  effectiveTo: date("effective_to"),
  dailyMinutes: integer("daily_minutes").default(504).notNull(), // 8h24 = 504 min
  weeklyMinutes: integer("weekly_minutes").default(2520).notNull(), // 42h = 2520 min
  breakMinutes: integer("break_minutes").default(96).notNull(), // 1h36 = 96 min
  entryTime: time("entry_time").default("08:00").notNull(),
  breakStart: time("break_start").default("12:00"),
  breakEnd: time("break_end").default("13:36"),
  exitTime: time("exit_time").default("18:00").notNull(),
  workDays: jsonb("work_days").$type<number[]>().default([1, 2, 3, 4, 5]).notNull(),
  legalBasis: text("legal_basis"),
  status: varchar("status", { length: 20 }).default("published").notNull(), // draft, published, archived
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const scheduleDayOverrides = pgTable("schedule_day_overrides", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  employeeId: uuid("employee_id").notNull(),
  overrideDate: date("override_date").notNull(),
  linkedDate: date("linked_date"),
  overrideType: varchar("override_type", { length: 50 }).notNull(), // day_off_compensated, day_off_granted, compensatory_work, rest_exchange
  plannedMinutes: integer("planned_minutes").default(0).notNull(),
  normalMinutes: integer("normal_minutes").default(504).notNull(),
  remainingMinutes: integer("remaining_minutes").default(0).notNull(),
  remainingTreatment: varchar("remaining_treatment", { length: 50 }), // paid_dispensation, future_compensation, hour_bank_debit
  entryTime: time("entry_time"),
  breakStart: time("break_start"),
  breakEnd: time("break_end"),
  exitTime: time("exit_time"),
  reason: text("reason").notNull(),
  collectiveAgreement: text("collective_agreement"),
  status: varchar("status", { length: 20 }).default("draft").notNull(), // draft, approved, published, cancelled
  requiresAcknowledgement: boolean("requires_acknowledgement").default(true).notNull(),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  createdById: uuid("created_by_id"),
  approvedById: uuid("approved_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type SchedulePolicy = typeof schedulePolicies.$inferSelect;
export type NewSchedulePolicy = typeof schedulePolicies.$inferInsert;
export type ScheduleDayOverride = typeof scheduleDayOverrides.$inferSelect;
export type NewScheduleDayOverride = typeof scheduleDayOverrides.$inferInsert;

export const scheduleDocuments = pgTable("schedule_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }).notNull(),
  employeeId: uuid("employee_id").notNull(),
  overrideId: uuid("override_id").references(() => scheduleDayOverrides.id, { onDelete: "cascade" }).notNull(),
  version: integer("version").default(1).notNull(),
  documentType: varchar("document_type", { length: 50 }).default("term_override").notNull(),
  status: varchar("status", { length: 30 }).default("issued").notNull(), // issued, awaiting_signature, signed_uploaded, rejected, superseded, cancelled
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  integrityHash: varchar("integrity_hash", { length: 64 }).notNull(),
  signedFileName: varchar("signed_file_name", { length: 255 }),
  signedFileMime: varchar("signed_file_mime", { length: 100 }),
  signedFileData: text("signed_file_data"), // base64 privado, servido apenas via rota autenticada
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  uploadedById: uuid("uploaded_by_id"),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type ScheduleDocument = typeof scheduleDocuments.$inferSelect;
export type NewScheduleDocument = typeof scheduleDocuments.$inferInsert;
