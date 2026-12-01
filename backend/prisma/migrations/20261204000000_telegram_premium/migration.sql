-- CreateTable
CREATE TABLE "TelegramPremium" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "telegramId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramPremium_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TelegramPremium_botId_telegramId_key" ON "TelegramPremium"("botId", "telegramId");

-- CreateIndex
CREATE INDEX "TelegramPremium_botId_expiresAt_idx" ON "TelegramPremium"("botId", "expiresAt");

-- AddForeignKey
ALTER TABLE "TelegramPremium" ADD CONSTRAINT "TelegramPremium_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
