-- The original Xu migration used TEXT. Cast existing values without dropping the column.
ALTER TABLE "MatchStake"
  ALTER COLUMN "game" TYPE "Game" USING ("game"::text::"Game");
