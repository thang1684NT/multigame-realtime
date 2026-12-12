-- Preserve existing game ratings. New chess pools start their own placements.
ALTER TABLE "MatchRecord" ADD COLUMN "chessPool" TEXT;

CREATE TABLE "BotProfile" (
  "id" TEXT NOT NULL, "name" TEXT NOT NULL, "engineElo" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "BotProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChessRating" (
  "id" TEXT NOT NULL, "ownerKey" TEXT NOT NULL, "accountId" TEXT, "botId" TEXT,
  "pool" TEXT NOT NULL, "rating" INTEGER NOT NULL DEFAULT 800,
  "peakRating" INTEGER NOT NULL DEFAULT 800, "placementPlayed" INTEGER NOT NULL DEFAULT 0,
  "played" INTEGER NOT NULL DEFAULT 0, "wins" INTEGER NOT NULL DEFAULT 0,
  "losses" INTEGER NOT NULL DEFAULT 0, "draws" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChessRating_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ChessRating_identity_check" CHECK (("accountId" IS NOT NULL) <> ("botId" IS NOT NULL)),
  CONSTRAINT "ChessRating_pool_check" CHECK ("pool" IN ('BLITZ', 'RAPID', 'LONG')),
  CONSTRAINT "ChessRating_rating_check" CHECK ("rating" >= 0)
);

CREATE TABLE "ChessRatingChange" (
  "id" TEXT NOT NULL, "matchId" TEXT NOT NULL, "ownerKey" TEXT NOT NULL,
  "pool" TEXT NOT NULL, "before" INTEGER NOT NULL, "after" INTEGER NOT NULL,
  "k" INTEGER NOT NULL, "expected" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChessRatingChange_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChessSeasonRating" (
  "id" TEXT NOT NULL, "seasonId" TEXT NOT NULL, "ownerKey" TEXT NOT NULL,
  "pool" TEXT NOT NULL, "rating" INTEGER NOT NULL, "played" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ChessSeasonRating_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChessRating_pool_rating_idx" ON "ChessRating"("pool", "rating");
CREATE INDEX "ChessRating_accountId_idx" ON "ChessRating"("accountId");
CREATE UNIQUE INDEX "ChessRating_ownerKey_pool_key" ON "ChessRating"("ownerKey", "pool");
CREATE INDEX "ChessRatingChange_ownerKey_pool_idx" ON "ChessRatingChange"("ownerKey", "pool");
CREATE UNIQUE INDEX "ChessRatingChange_matchId_ownerKey_key" ON "ChessRatingChange"("matchId", "ownerKey");
CREATE INDEX "ChessSeasonRating_seasonId_pool_rating_idx" ON "ChessSeasonRating"("seasonId", "pool", "rating");
CREATE UNIQUE INDEX "ChessSeasonRating_seasonId_ownerKey_pool_key" ON "ChessSeasonRating"("seasonId", "ownerKey", "pool");
CREATE INDEX "MatchRecord_chessPool_endedAt_idx" ON "MatchRecord"("chessPool", "endedAt");
ALTER TABLE "ChessRating" ADD CONSTRAINT "ChessRating_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChessRating" ADD CONSTRAINT "ChessRating_botId_fkey" FOREIGN KEY ("botId") REFERENCES "BotProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
