-- Generated from the preceding and current Prisma schemas without a database connection.
ALTER TYPE "Game" ADD VALUE 'XIANGQI';
ALTER TABLE "MatchRecord" ADD COLUMN "xiangqiVariant" TEXT;

CREATE TABLE "XiangqiRating" (
  "id" TEXT NOT NULL, "ownerKey" TEXT NOT NULL, "accountId" TEXT, "botId" TEXT,
  "variant" TEXT NOT NULL, "rating" INTEGER NOT NULL DEFAULT 800,
  "peakRating" INTEGER NOT NULL DEFAULT 800, "placementPlayed" INTEGER NOT NULL DEFAULT 0,
  "played" INTEGER NOT NULL DEFAULT 0, "wins" INTEGER NOT NULL DEFAULT 0,
  "losses" INTEGER NOT NULL DEFAULT 0, "draws" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "XiangqiRating_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "XiangqiRating_identity_check" CHECK (("accountId" IS NOT NULL) <> ("botId" IS NOT NULL)),
  CONSTRAINT "XiangqiRating_variant_check" CHECK ("variant" IN ('OPEN', 'HIDDEN')),
  CONSTRAINT "XiangqiRating_rating_check" CHECK ("rating" >= 0)
);
CREATE TABLE "XiangqiRatingChange" (
  "id" TEXT NOT NULL, "matchId" TEXT NOT NULL, "ownerKey" TEXT NOT NULL,
  "variant" TEXT NOT NULL, "before" INTEGER NOT NULL, "after" INTEGER NOT NULL,
  "k" INTEGER NOT NULL, "expected" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "XiangqiRatingChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "XiangqiRatingChange_variant_check" CHECK ("variant" IN ('OPEN', 'HIDDEN'))
);
CREATE INDEX "XiangqiRating_variant_rating_idx" ON "XiangqiRating"("variant", "rating");
CREATE INDEX "XiangqiRating_accountId_idx" ON "XiangqiRating"("accountId");
CREATE UNIQUE INDEX "XiangqiRating_ownerKey_variant_key" ON "XiangqiRating"("ownerKey", "variant");
CREATE INDEX "XiangqiRatingChange_ownerKey_variant_idx" ON "XiangqiRatingChange"("ownerKey", "variant");
CREATE UNIQUE INDEX "XiangqiRatingChange_matchId_ownerKey_key" ON "XiangqiRatingChange"("matchId", "ownerKey");
CREATE INDEX "MatchRecord_xiangqiVariant_endedAt_idx" ON "MatchRecord"("xiangqiVariant", "endedAt");
ALTER TABLE "XiangqiRating" ADD CONSTRAINT "XiangqiRating_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "XiangqiRating" ADD CONSTRAINT "XiangqiRating_botId_fkey" FOREIGN KEY ("botId") REFERENCES "BotProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
