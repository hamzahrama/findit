CREATE TYPE "AuditAction" AS ENUM (
    'REPORT_STATUS_CHANGED',
    'REPORT_MODERATION_APPROVED',
    'REPORT_MODERATION_REJECTED',
    'CLAIM_APPROVED',
    'CLAIM_REJECTED',
    'REPORT_UPDATED',
    'REPORT_SOFT_DELETED'
);

CREATE TYPE "AuditEntityType" AS ENUM ('REPORT', 'CLAIM');

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" "AuditAction" NOT NULL,
    "entityType" "AuditEntityType" NOT NULL,
    "entityId" UUID NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_logs_actorId_createdAt_idx"
ON "audit_logs"("actorId", "createdAt");

CREATE INDEX "audit_logs_entityType_entityId_createdAt_idx"
ON "audit_logs"("entityType", "entityId", "createdAt");

ALTER TABLE "audit_logs"
ADD CONSTRAINT "audit_logs_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
