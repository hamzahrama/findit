CREATE TYPE "ReportModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "reports"
ADD COLUMN "moderationStatus" "ReportModerationStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "moderationReason" TEXT,
ADD COLUMN "moderatedAt" TIMESTAMP(3),
ADD COLUMN "moderatedById" UUID;

ALTER TABLE "reports"
ALTER COLUMN "moderationStatus" SET DEFAULT 'PENDING';

CREATE INDEX "reports_moderationStatus_createdAt_idx"
ON "reports"("moderationStatus", "createdAt");

ALTER TABLE "reports"
ADD CONSTRAINT "reports_moderatedById_fkey"
FOREIGN KEY ("moderatedById") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
