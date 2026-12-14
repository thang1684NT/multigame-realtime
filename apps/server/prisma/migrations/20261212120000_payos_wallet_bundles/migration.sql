-- PayOS top-up wallet + skin bundles per game.
-- Additive only: existing wallets, ledger entries, ownership and equipments are kept.

-- SkinItem: owning game + retail flag
ALTER TABLE "SkinItem" ADD COLUMN "game" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SkinItem" ADD COLUMN "sellIndividually" BOOLEAN NOT NULL DEFAULT true;
-- Known seeded collections are assigned to their game from category prefix / slug.
UPDATE "SkinItem" SET "game" = 'XIANGQI' WHERE "category" LIKE 'XQ\_%' ESCAPE '\';
UPDATE "SkinItem" SET "game" = 'CHESS' WHERE "game" = '' AND "slug" LIKE 'sakura-%';

CREATE INDEX "SkinItem_game_active_idx" ON "SkinItem"("game", "active");

-- EquippedSkin: per-game loadout. Legacy rows get their game from the item/category.
ALTER TABLE "EquippedSkin" ADD COLUMN "game" TEXT NOT NULL DEFAULT '';
UPDATE "EquippedSkin" e SET "game" = CASE
  WHEN s."game" <> '' THEN s."game"
  WHEN e."category" LIKE 'XQ\_%' ESCAPE '\' THEN 'XIANGQI'
  ELSE 'CHESS' END
FROM "SkinItem" s WHERE s."id" = e."skinId";
DROP INDEX "EquippedSkin_accountId_category_key";
CREATE UNIQUE INDEX "EquippedSkin_accountId_game_category_key" ON "EquippedSkin"("accountId", "game", "category");
CREATE INDEX "EquippedSkin_accountId_game_idx" ON "EquippedSkin"("accountId", "game");

-- WalletTransaction: unique source links (one credit per top-up, one charge per bundle purchase)
ALTER TABLE "WalletTransaction" ADD COLUMN "topupOrderId" TEXT;
ALTER TABLE "WalletTransaction" ADD COLUMN "bundlePurchaseId" TEXT;
CREATE UNIQUE INDEX "WalletTransaction_topupOrderId_key" ON "WalletTransaction"("topupOrderId");
CREATE UNIQUE INDEX "WalletTransaction_bundlePurchaseId_key" ON "WalletTransaction"("bundlePurchaseId");

-- Top-up packages / orders / payment events
CREATE TABLE "TopupPackage" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TopupPackage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TopupPackage_slug_key" ON "TopupPackage"("slug");

CREATE TABLE "TopupOrder" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "packageId" TEXT,
    "amountVnd" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL,
    "packageVersion" INTEGER NOT NULL DEFAULT 1,
    "orderCode" BIGINT NOT NULL,
    "paymentLinkId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CREATING',
    "providerStatus" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "checkoutUrl" TEXT,
    "qrCode" TEXT,
    "expiresAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "creditedAt" TIMESTAMP(3),
    "bankReference" TEXT,
    "failureReason" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "reconcileNextAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TopupOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TopupOrder_orderCode_key" ON "TopupOrder"("orderCode");
CREATE UNIQUE INDEX "TopupOrder_paymentLinkId_key" ON "TopupOrder"("paymentLinkId");
CREATE UNIQUE INDEX "TopupOrder_accountId_requestId_key" ON "TopupOrder"("accountId", "requestId");
CREATE INDEX "TopupOrder_accountId_createdAt_id_idx" ON "TopupOrder"("accountId", "createdAt", "id");
CREATE INDEX "TopupOrder_status_reconcileNextAt_idx" ON "TopupOrder"("status", "reconcileNextAt");
ALTER TABLE "TopupOrder" ADD CONSTRAINT "TopupOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TopupOrder" ADD CONSTRAINT "TopupOrder_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "TopupPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_topupOrderId_fkey" FOREIGN KEY ("topupOrderId") REFERENCES "TopupOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PaymentEvent" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "orderCode" BIGINT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "result" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentEvent_fingerprint_key" ON "PaymentEvent"("fingerprint");
CREATE INDEX "PaymentEvent_orderCode_createdAt_idx" ON "PaymentEvent"("orderCode", "createdAt");

-- Skin bundles
CREATE TABLE "SkinBundle" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "rarity" TEXT NOT NULL DEFAULT 'COMMON',
    "price" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "previewImage" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SkinBundle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SkinBundle_slug_key" ON "SkinBundle"("slug");
CREATE INDEX "SkinBundle_game_active_sortOrder_idx" ON "SkinBundle"("game", "active", "sortOrder");

CREATE TABLE "SkinBundleItem" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "skinId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "SkinBundleItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SkinBundleItem_bundleId_category_key" ON "SkinBundleItem"("bundleId", "category");
CREATE UNIQUE INDEX "SkinBundleItem_bundleId_skinId_key" ON "SkinBundleItem"("bundleId", "skinId");
ALTER TABLE "SkinBundleItem" ADD CONSTRAINT "SkinBundleItem_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "SkinBundle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkinBundleItem" ADD CONSTRAINT "SkinBundleItem_skinId_fkey" FOREIGN KEY ("skinId") REFERENCES "SkinItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OwnedBundle" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'PURCHASE',
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OwnedBundle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OwnedBundle_accountId_bundleId_key" ON "OwnedBundle"("accountId", "bundleId");
CREATE INDEX "OwnedBundle_accountId_acquiredAt_idx" ON "OwnedBundle"("accountId", "acquiredAt");
ALTER TABLE "OwnedBundle" ADD CONSTRAINT "OwnedBundle_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OwnedBundle" ADD CONSTRAINT "OwnedBundle_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "SkinBundle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BundlePurchase" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "bundleVersion" INTEGER NOT NULL DEFAULT 1,
    "requestId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "listPrice" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL DEFAULT 0,
    "paidAmount" INTEGER NOT NULL,
    "alreadyOwnedCount" INTEGER NOT NULL DEFAULT 0,
    "snapshot" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BundlePurchase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BundlePurchase_accountId_requestId_key" ON "BundlePurchase"("accountId", "requestId");
CREATE INDEX "BundlePurchase_accountId_createdAt_id_idx" ON "BundlePurchase"("accountId", "createdAt", "id");
ALTER TABLE "BundlePurchase" ADD CONSTRAINT "BundlePurchase_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BundlePurchase" ADD CONSTRAINT "BundlePurchase_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "SkinBundle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_bundlePurchaseId_fkey" FOREIGN KEY ("bundlePurchaseId") REFERENCES "BundlePurchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Fixed top-up packages: 10.000đ = 80 xu (xu = VND / 125). Seeded in app code too (idempotent upsert).
INSERT INTO "TopupPackage" ("id","slug","name","amountVnd","coins","version","active","sortOrder","updatedAt")
VALUES
  ('pkg_vnd_10000','vnd-10000','10.000đ · 80 xu',10000,80,1,true,0,CURRENT_TIMESTAMP),
  ('pkg_vnd_20000','vnd-20000','20.000đ · 160 xu',20000,160,1,true,1,CURRENT_TIMESTAMP),
  ('pkg_vnd_50000','vnd-50000','50.000đ · 400 xu',50000,400,1,true,2,CURRENT_TIMESTAMP),
  ('pkg_vnd_100000','vnd-100000','100.000đ · 800 xu',100000,800,1,true,3,CURRENT_TIMESTAMP),
  ('pkg_vnd_200000','vnd-200000','200.000đ · 1.600 xu',200000,1600,1,true,4,CURRENT_TIMESTAMP),
  ('pkg_vnd_500000','vnd-500000','500.000đ · 4.000 xu',500000,4000,1,true,5,CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
