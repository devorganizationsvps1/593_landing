-- Reklam seti düzeyinde kırılım (yaş, cinsiyet, yerleşim, cihaz): kontrol ekranındaki
-- reklam seti filtresi için. Eklemeli; hesap geneli MetaBreakdownInsight değişmez.

CREATE TABLE "MetaAdsetBreakdownInsight" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "adsetId" TEXT NOT NULL,
    "breakdown" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "spend" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "linkClicks" INTEGER NOT NULL DEFAULT 0,
    "lpv" INTEGER NOT NULL DEFAULT 0,
    "conversions" DECIMAL(14,4),
    "convValue" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAdsetBreakdownInsight_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MetaAdsetBreakdownInsight_tenantId_date_adsetId_breakdown_k_key" ON "MetaAdsetBreakdownInsight"("tenantId", "date", "adsetId", "breakdown", "key");
CREATE INDEX "MetaAdsetBreakdownInsight_tenantId_date_idx" ON "MetaAdsetBreakdownInsight"("tenantId", "date");
CREATE INDEX "MetaAdsetBreakdownInsight_tenantId_adsetId_idx" ON "MetaAdsetBreakdownInsight"("tenantId", "adsetId");

ALTER TABLE "MetaAdsetBreakdownInsight" ADD CONSTRAINT "MetaAdsetBreakdownInsight_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
