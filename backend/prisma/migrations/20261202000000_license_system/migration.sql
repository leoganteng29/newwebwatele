-- Telegram private-chat registration, secure license issuance and activation.
ALTER TABLE "TelegramSession" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "TelegramSession" ADD COLUMN "botUsername" TEXT;
CREATE TABLE "TelegramSubscriber" (
  "id" TEXT NOT NULL,
  "telegramId" TEXT NOT NULL,
  "telegramUsername" TEXT,
  "firstName" TEXT,
  "privateChatId" TEXT NOT NULL,
  "botId" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramSubscriber_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "License" (
  "id" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "telegramId" TEXT NOT NULL,
  "botId" TEXT NOT NULL,
  "websiteUserId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_DELIVERY',
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "activatedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TelegramCommandExecution" (
  "id" TEXT NOT NULL,
  "botId" TEXT NOT NULL,
  "chatId" TEXT NOT NULL,
  "messageId" INTEGER NOT NULL,
  "telegramId" TEXT NOT NULL,
  "command" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PROCESSING',
  "licenseId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramCommandExecution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TelegramSubscriber_telegramId_botId_key" ON "TelegramSubscriber"("telegramId", "botId");
CREATE INDEX "TelegramSubscriber_botId_startedAt_idx" ON "TelegramSubscriber"("botId", "startedAt");
CREATE INDEX "TelegramSubscriber_telegramId_idx" ON "TelegramSubscriber"("telegramId");
CREATE UNIQUE INDEX "License_username_key" ON "License"("username");
CREATE UNIQUE INDEX "License_keyHash_key" ON "License"("keyHash");
CREATE UNIQUE INDEX "License_websiteUserId_key" ON "License"("websiteUserId");
CREATE INDEX "License_telegramId_botId_createdAt_idx" ON "License"("telegramId", "botId", "createdAt");
CREATE INDEX "License_status_expiresAt_idx" ON "License"("status", "expiresAt");
CREATE UNIQUE INDEX "TelegramCommandExecution_botId_chatId_messageId_key" ON "TelegramCommandExecution"("botId", "chatId", "messageId");
CREATE INDEX "TelegramCommandExecution_botId_telegramId_createdAt_idx" ON "TelegramCommandExecution"("botId", "telegramId", "createdAt");
ALTER TABLE "TelegramSubscriber" ADD CONSTRAINT "TelegramSubscriber_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "License" ADD CONSTRAINT "License_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "License" ADD CONSTRAINT "License_subscriber_fkey" FOREIGN KEY ("telegramId", "botId") REFERENCES "TelegramSubscriber"("telegramId", "botId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "License" ADD CONSTRAINT "License_websiteUserId_fkey" FOREIGN KEY ("websiteUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TelegramCommandExecution" ADD CONSTRAINT "TelegramCommandExecution_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
