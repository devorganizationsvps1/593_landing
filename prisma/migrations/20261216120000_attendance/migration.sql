-- CreateTable
CREATE TABLE "AttendancePrompt" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "seq" INTEGER NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "openedAt" TIMESTAMP(3),
    "closesAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendancePrompt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceResponse" (
    "id" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ackedAt" TIMESTAMP(3),

    CONSTRAINT "AttendanceResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AttendancePrompt_date_seq_key" ON "AttendancePrompt"("date", "seq");

-- CreateIndex
CREATE INDEX "AttendanceResponse_userId_idx" ON "AttendanceResponse"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceResponse_promptId_userId_key" ON "AttendanceResponse"("promptId", "userId");

-- AddForeignKey
ALTER TABLE "AttendanceResponse" ADD CONSTRAINT "AttendanceResponse_promptId_fkey" FOREIGN KEY ("promptId") REFERENCES "AttendancePrompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceResponse" ADD CONSTRAINT "AttendanceResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

