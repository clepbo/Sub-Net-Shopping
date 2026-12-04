-- CreateEnum
CREATE TYPE "InventoryMode" AS ENUM ('MANUAL', 'POS');

-- CreateEnum
CREATE TYPE "StockReason" AS ENUM ('RESTOCK', 'SOLD_IN_STORE', 'DAMAGED', 'COUNT', 'ONLINE_ORDER', 'ORDER_RETURNED', 'OTHER');

-- AlterTable
ALTER TABLE "Supermarket" ADD COLUMN     "inventoryMode" "InventoryMode" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "inventoryId" TEXT NOT NULL,
    "change" INTEGER NOT NULL,
    "quantityAfter" INTEGER NOT NULL,
    "reason" "StockReason" NOT NULL,
    "note" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockMovement_inventoryId_createdAt_idx" ON "StockMovement"("inventoryId", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Stores that already told us about a POS start in POS mode.
UPDATE "Supermarket" SET "inventoryMode" = 'POS' WHERE "posProvider" IS NOT NULL OR "posApiKeyHash" IS NOT NULL OR "posFeedUrl" IS NOT NULL;
