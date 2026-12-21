-- DropIndex
DROP INDEX IF EXISTS "Tenant_metaAccountId_key";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Tenant_metaAccountId_idx" ON "Tenant"("metaAccountId");
