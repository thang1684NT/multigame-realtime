-- Xu casual-play currency: second wallet, stake escrows for casual CARO/CHESS/XIANGQI,
-- and an optional Xu price on skins. Additive only: Vang wallet (Wallet.balance) is untouched.
-- Display rename: the old top-up coin "xu" becomes "Vang" (1 Vang = 1000 Xu) in the UI;
-- stored TopupPackage display names are updated in app code seeds, amounts stay identical.

ALTER TABLE "SkinItem" ADD COLUMN "acceptsXu" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SkinItem" ADD COLUMN "xuPrice" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "XuWallet" (
    "accountId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XuWallet_pkey" PRIMARY KEY ("accountId")
);

CREATE TABLE "MatchStake" (
    "id" TEXT NOT NULL,
    "roomCode" TEXT NOT NULL,
    "matchId" TEXT,
    "game" TEXT NOT NULL,
    "stake" INTEGER NOT NULL,
    "rakeBps" INTEGER NOT NULL DEFAULT 500,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "playerAId" TEXT NOT NULL,
    "playerBId" TEXT NOT NULL,
    "winnerId" TEXT,
    "payout" INTEGER,
    "rakeAmount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "MatchStake_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "XuTransaction" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "matchStakeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XuTransaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "XuTransaction_idempotencyKey_key" ON "XuTransaction"("idempotencyKey");
CREATE INDEX "XuTransaction_accountId_createdAt_id_idx" ON "XuTransaction"("accountId", "createdAt", "id");
CREATE INDEX "XuTransaction_kind_createdAt_idx" ON "XuTransaction"("kind", "createdAt");
CREATE INDEX "XuTransaction_matchStakeId_idx" ON "XuTransaction"("matchStakeId");

CREATE UNIQUE INDEX "MatchStake_matchId_key" ON "MatchStake"("matchId");
CREATE INDEX "MatchStake_roomCode_status_createdAt_idx" ON "MatchStake"("roomCode", "status", "createdAt");
CREATE INDEX "MatchStake_status_createdAt_idx" ON "MatchStake"("status", "createdAt");
CREATE INDEX "MatchStake_playerAId_idx" ON "MatchStake"("playerAId");
CREATE INDEX "MatchStake_playerBId_idx" ON "MatchStake"("playerBId");

ALTER TABLE "XuWallet" ADD CONSTRAINT "XuWallet_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "XuTransaction" ADD CONSTRAINT "XuTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "XuTransaction" ADD CONSTRAINT "XuTransaction_matchStakeId_fkey" FOREIGN KEY ("matchStakeId") REFERENCES "MatchStake"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MatchStake" ADD CONSTRAINT "MatchStake_playerAId_fkey" FOREIGN KEY ("playerAId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchStake" ADD CONSTRAINT "MatchStake_playerBId_fkey" FOREIGN KEY ("playerBId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
