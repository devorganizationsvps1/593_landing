-- CreateTable
CREATE TABLE "MetaCreativeImage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "mediaKey" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "pinnedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaCreativeImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MetaCreativeImage_tenantId_lastSeenAt_idx" ON "MetaCreativeImage"("tenantId", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "MetaCreativeImage_tenantId_mediaKey_key" ON "MetaCreativeImage"("tenantId", "mediaKey");

-- AddForeignKey
ALTER TABLE "MetaCreativeImage" ADD CONSTRAINT "MetaCreativeImage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
