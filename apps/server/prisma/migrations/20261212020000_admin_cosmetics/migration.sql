-- CreateTable
CREATE TABLE "SkinItem" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "rarity" TEXT NOT NULL DEFAULT 'COMMON',
    "price" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "previewImage" TEXT,
    "collection" TEXT NOT NULL DEFAULT '',
    "theme" JSONB NOT NULL DEFAULT '{}',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkinItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "accountId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnedSkin" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "skinId" TEXT NOT NULL,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnedSkin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquippedSkin" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "skinId" TEXT NOT NULL,

    CONSTRAINT "EquippedSkin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SkinItem_slug_key" ON "SkinItem"("slug");

-- CreateIndex
CREATE INDEX "SkinItem_active_category_sortOrder_idx" ON "SkinItem"("active", "category", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "WalletTransaction_idempotencyKey_key" ON "WalletTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WalletTransaction_accountId_createdAt_id_idx" ON "WalletTransaction"("accountId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "WalletTransaction_kind_createdAt_idx" ON "WalletTransaction"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "OwnedSkin_accountId_acquiredAt_idx" ON "OwnedSkin"("accountId", "acquiredAt");

-- CreateIndex
CREATE UNIQUE INDEX "OwnedSkin_accountId_skinId_key" ON "OwnedSkin"("accountId", "skinId");

-- CreateIndex
CREATE UNIQUE INDEX "EquippedSkin_accountId_category_key" ON "EquippedSkin"("accountId", "category");

-- CreateIndex
CREATE INDEX "Account_createdAt_id_idx" ON "Account"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Account_isGuest_createdAt_idx" ON "Account"("isGuest", "createdAt");

-- CreateIndex
CREATE INDEX "Account_role_createdAt_idx" ON "Account"("role", "createdAt");

-- CreateIndex
CREATE INDEX "Account_bannedUntil_idx" ON "Account"("bannedUntil");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_id_idx" ON "AuditLog"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_targetId_createdAt_idx" ON "AuditLog"("targetId", "createdAt");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnedSkin" ADD CONSTRAINT "OwnedSkin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnedSkin" ADD CONSTRAINT "OwnedSkin_skinId_fkey" FOREIGN KEY ("skinId") REFERENCES "SkinItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquippedSkin" ADD CONSTRAINT "EquippedSkin_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquippedSkin" ADD CONSTRAINT "EquippedSkin_skinId_fkey" FOREIGN KEY ("skinId") REFERENCES "SkinItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

