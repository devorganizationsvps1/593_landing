-- Yoklama saatleri kişi başına; WhatsApp yalnızca onaylamayana gecikmeli gider.
ALTER TABLE "AttendanceResponse" ADD COLUMN "scheduledAt" TIMESTAMP(3),
ADD COLUMN "openedAt" TIMESTAMP(3),
ADD COLUMN "closesAt" TIMESTAMP(3),
ADD COLUMN "notifiedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "AttendanceResponse_scheduledAt_idx" ON "AttendanceResponse"("scheduledAt");
