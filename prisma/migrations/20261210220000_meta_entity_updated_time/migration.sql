-- Meta Graph updated_time + dönem değişim özeti (eklemeli).

ALTER TABLE "MetaAd" ADD COLUMN "updatedTime" TIMESTAMP(3);
ALTER TABLE "MetaAdSet" ADD COLUMN "updatedTime" TIMESTAMP(3);

ALTER TABLE "MetaAdCreativePeriod" ADD COLUMN "changeSummary" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MetaAdSetPeriod" ADD COLUMN "changeSummary" TEXT NOT NULL DEFAULT '';
