-- CreateTable
CREATE TABLE "BanAppeal" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "bannedUntil" TIMESTAMP(3) NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewerId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "BanAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BanAppeal_status_createdAt_idx" ON "BanAppeal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BanAppeal_accountId_createdAt_idx" ON "BanAppeal"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BanAppeal_accountId_bannedUntil_key" ON "BanAppeal"("accountId", "bannedUntil");

