-- AlterEnum
ALTER TYPE "AccountStatus" ADD VALUE 'EXPIRED';

-- CreateTable
CREATE TABLE "PromocodeUsage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload" JSONB,

    CONSTRAINT "PromocodeUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PromocodeUsage_code_usedAt_idx" ON "PromocodeUsage"("code", "usedAt");
