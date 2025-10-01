-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'ISSUED');

-- CreateTable
CREATE TABLE "User" (
    "telegramId" BIGINT NOT NULL,
    "username" VARCHAR(64),
    "confirmedTerms" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("telegramId")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "plans" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "plan" TEXT,
    "duration" TEXT,
    "username" TEXT,
    "password" TEXT,
    "token" TEXT,
    "source" TEXT,
    "status" "AccountStatus" NOT NULL DEFAULT 'AVAILABLE',
    "reservedBy" BIGINT,
    "reservedAt" TIMESTAMP(3),
    "issuedTo" BIGINT,
    "issuedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoryIssue" (
    "id" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "accountId" TEXT NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "managerContact" TEXT NOT NULL,
    "format" TEXT NOT NULL,

    CONSTRAINT "HistoryIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Promocode" (
    "code" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB,
    "usedBy" BIGINT,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "Promocode_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");

-- CreateIndex
CREATE INDEX "Account_serviceId_status_idx" ON "Account"("serviceId", "status");

-- CreateIndex
CREATE INDEX "HistoryIssue_telegramId_serviceId_idx" ON "HistoryIssue"("telegramId", "serviceId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoryIssue" ADD CONSTRAINT "HistoryIssue_telegramId_fkey" FOREIGN KEY ("telegramId") REFERENCES "User"("telegramId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoryIssue" ADD CONSTRAINT "HistoryIssue_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoryIssue" ADD CONSTRAINT "HistoryIssue_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
