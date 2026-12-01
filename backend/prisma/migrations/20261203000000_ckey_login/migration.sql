-- Website sign-in uses Telegram-issued license credentials. Keep legacy email data nullable.
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
WITH duplicate_names AS (
  SELECT "id", "username", row_number() OVER (PARTITION BY "username" ORDER BY "createdAt", "id") AS position
  FROM "User"
)
UPDATE "User" AS users
SET "username" = left(duplicate_names."username", 23) || '_' || right(duplicate_names."id", 8)
FROM duplicate_names
WHERE users."id" = duplicate_names."id" AND duplicate_names.position > 1;
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
