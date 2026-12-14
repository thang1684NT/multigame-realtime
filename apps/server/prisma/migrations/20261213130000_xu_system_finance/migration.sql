-- System Xu wallet: collects the rake from settled casual stakes and pays house grants.
-- Additive only. Historical stakes keep their rakeAmount snapshot; the system balance
-- starts at 0 and accumulates RAKE_INCOME from new settlements (admin backfill is a
-- separate audited decision, not part of this migration).

CREATE TABLE "SystemWallet" (
    "id" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemWallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SystemXuLedger" (
    "id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "accountId" TEXT,
    "matchStakeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemXuLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SystemXuLedger_idempotencyKey_key" ON "SystemXuLedger"("idempotencyKey");
CREATE INDEX "SystemXuLedger_kind_createdAt_idx" ON "SystemXuLedger"("kind", "createdAt");
CREATE INDEX "SystemXuLedger_accountId_createdAt_idx" ON "SystemXuLedger"("accountId", "createdAt");
CREATE INDEX "SystemXuLedger_matchStakeId_idx" ON "SystemXuLedger"("matchStakeId");

ALTER TABLE "SystemXuLedger" ADD CONSTRAINT "SystemXuLedger_matchStakeId_fkey" FOREIGN KEY ("matchStakeId") REFERENCES "MatchStake"("id") ON DELETE SET NULL ON UPDATE CASCADE;
