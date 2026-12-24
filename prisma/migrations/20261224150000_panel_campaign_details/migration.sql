-- CreateEnum
CREATE TYPE "PanelCampaignType" AS ENUM ('percent', 'fixed_price', 'gift', 'other');

-- AlterTable: yalnız boş geçilebilir sütunlar, mevcut kayıtlar değişmez.
ALTER TABLE "PanelCampaign" ADD COLUMN "type" "PanelCampaignType",
ADD COLUMN "startsOn" DATE,
ADD COLUMN "endsOn" DATE,
ADD COLUMN "assigneeId" TEXT;

-- AddForeignKey
ALTER TABLE "PanelCampaign" ADD CONSTRAINT "PanelCampaign_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
