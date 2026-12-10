-- Kreatif değişim sinyalleri (MetaAd) + dönem tablosu (MetaAdCreativePeriod).
-- Eklemeli: mevcut insight satırları değişmez; okuma tarafı tarih aralığıyla böler.

ALTER TABLE "MetaAd" ADD COLUMN "imageHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MetaAd" ADD COLUMN "effectiveObjectStoryId" TEXT NOT NULL DEFAULT '';

CREATE TABLE "MetaAdCreativePeriod" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "creativeId" TEXT NOT NULL DEFAULT '',
    "imageHash" TEXT NOT NULL DEFAULT '',
    "effectiveObjectStoryId" TEXT NOT NULL DEFAULT '',
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'sync',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAdCreativePeriod_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MetaAdCreativePeriod_tenantId_adId_validFrom_key" ON "MetaAdCreativePeriod"("tenantId", "adId", "validFrom");
CREATE INDEX "MetaAdCreativePeriod_tenantId_adId_idx" ON "MetaAdCreativePeriod"("tenantId", "adId");
CREATE INDEX "MetaAdCreativePeriod_tenantId_adId_validTo_idx" ON "MetaAdCreativePeriod"("tenantId", "adId", "validTo");

ALTER TABLE "MetaAdCreativePeriod" ADD CONSTRAINT "MetaAdCreativePeriod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MetaAdSetPeriod" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "adsetId" TEXT NOT NULL,
    "optimizationGoal" TEXT NOT NULL DEFAULT '',
    "destinationType" TEXT NOT NULL DEFAULT '',
    "dailyBudgetMinor" TEXT NOT NULL DEFAULT '',
    "lifetimeBudgetMinor" TEXT NOT NULL DEFAULT '',
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'sync',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAdSetPeriod_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MetaAdSetPeriod_tenantId_adsetId_validFrom_key" ON "MetaAdSetPeriod"("tenantId", "adsetId", "validFrom");
CREATE INDEX "MetaAdSetPeriod_tenantId_adsetId_idx" ON "MetaAdSetPeriod"("tenantId", "adsetId");
CREATE INDEX "MetaAdSetPeriod_tenantId_adsetId_validTo_idx" ON "MetaAdSetPeriod"("tenantId", "adsetId", "validTo");

ALTER TABLE "MetaAdSetPeriod" ADD CONSTRAINT "MetaAdSetPeriod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
