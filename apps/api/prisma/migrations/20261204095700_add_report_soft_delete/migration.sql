ALTER TABLE "reports" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "reports_status_deletedAt_idx" ON "reports"("status", "deletedAt");
CREATE INDEX "reports_userId_deletedAt_idx" ON "reports"("userId", "deletedAt");
