-- CreateTable
CREATE TABLE "SocialInsightProfile" (
    "socialAccountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "followers" INTEGER,
    "following" INTEGER,
    "postCount" INTEGER,
    "audience" JSONB NOT NULL DEFAULT '[]',
    "traffic" JSONB NOT NULL DEFAULT '[]',
    "details" JSONB NOT NULL DEFAULT '{}',
    "syncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialInsightProfile_pkey" PRIMARY KEY ("socialAccountId")
);

-- CreateTable
CREATE TABLE "SocialInsightDay" (
    "id" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "followers" INTEGER,
    "gained" INTEGER,
    "views" INTEGER,
    "reach" INTEGER,

    CONSTRAINT "SocialInsightDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialInsightPost" (
    "id" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "caption" TEXT NOT NULL DEFAULT '',
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "likes" INTEGER,
    "comments" INTEGER,
    "views" INTEGER,
    "saves" INTEGER,
    "shares" INTEGER,
    "totalLikes" INTEGER,
    "totalComments" INTEGER,
    "reach" INTEGER,
    "follows" INTEGER,
    "profileVisits" INTEGER,
    "avgWatchSec" DOUBLE PRECISION,
    "skipRate" DOUBLE PRECISION,
    "durationSec" INTEGER,
    "permalink" TEXT,
    "thumbUrl" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialInsightPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SocialInsightDay_socialAccountId_date_key" ON "SocialInsightDay"("socialAccountId", "date");

-- CreateIndex
CREATE INDEX "SocialInsightPost_socialAccountId_publishedAt_idx" ON "SocialInsightPost"("socialAccountId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialInsightPost_socialAccountId_externalId_key" ON "SocialInsightPost"("socialAccountId", "externalId");

-- AddForeignKey
ALTER TABLE "SocialInsightProfile" ADD CONSTRAINT "SocialInsightProfile_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialInsightDay" ADD CONSTRAINT "SocialInsightDay_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialInsightPost" ADD CONSTRAINT "SocialInsightPost_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

