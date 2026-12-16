-- Safe to apply after the same column has been created by the administrator.
ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "cnpj" varchar(18);
