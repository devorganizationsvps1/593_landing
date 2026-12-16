-- CreateEnum
CREATE TYPE "PanelCampaignStatus" AS ENUM ('active', 'off', 'draft', 'past');

-- CreateTable
CREATE TABLE "PanelCampaign" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "status" "PanelCampaignStatus" NOT NULL DEFAULT 'draft',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PanelCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PanelCampaign_tenantId_status_idx" ON "PanelCampaign"("tenantId", "status");

-- CreateIndex
CREATE INDEX "PanelCampaign_status_idx" ON "PanelCampaign"("status");

-- AddForeignKey
ALTER TABLE "PanelCampaign" ADD CONSTRAINT "PanelCampaign_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanelCampaign" ADD CONSTRAINT "PanelCampaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
