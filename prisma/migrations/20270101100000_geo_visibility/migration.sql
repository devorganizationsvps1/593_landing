-- CreateTable
CREATE TABLE "GeoQuestion" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GeoQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeoCheck" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "platform" TEXT NOT NULL,
    "runs" INTEGER NOT NULL,
    "mentions" INTEGER NOT NULL DEFAULT 0,
    "citations" INTEGER NOT NULL DEFAULT 0,
    "competitors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "authorEmail" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GeoCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeoAction" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GeoAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GeoQuestion_tenantId_text_key" ON "GeoQuestion"("tenantId", "text");

-- CreateIndex
CREATE UNIQUE INDEX "GeoCheck_questionId_month_platform_key" ON "GeoCheck"("questionId", "month", "platform");

-- CreateIndex
CREATE INDEX "GeoAction_tenantId_date_idx" ON "GeoAction"("tenantId", "date");

-- AddForeignKey
ALTER TABLE "GeoQuestion" ADD CONSTRAINT "GeoQuestion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeoCheck" ADD CONSTRAINT "GeoCheck_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "GeoQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeoAction" ADD CONSTRAINT "GeoAction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
