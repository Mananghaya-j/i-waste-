ALTER TABLE "users"
    ADD COLUMN "password_change_required" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "attachments"
    ADD COLUMN "announcement_id" UUID;

CREATE UNIQUE INDEX "attachments_announcement_id_key"
    ON "attachments"("announcement_id");

ALTER TABLE "attachments"
    ADD CONSTRAINT "attachments_announcement_id_fkey"
    FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "personnel" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "position" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "personnel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "request_personnel_assignments" (
    "id" UUID NOT NULL,
    "request_kind" VARCHAR(32) NOT NULL,
    "request_id" UUID NOT NULL,
    "personnel_id" UUID NOT NULL,
    "assigned_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_personnel_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "request_personnel_assignments_request_kind_request_id_personnel_id_key"
    ON "request_personnel_assignments"("request_kind", "request_id", "personnel_id");
CREATE INDEX "request_personnel_assignments_request_kind_request_id_idx"
    ON "request_personnel_assignments"("request_kind", "request_id");
CREATE INDEX "request_personnel_assignments_personnel_id_created_at_idx"
    ON "request_personnel_assignments"("personnel_id", "created_at");
CREATE INDEX "personnel_is_active_full_name_idx"
    ON "personnel"("is_active", "full_name");

ALTER TABLE "personnel"
    ADD CONSTRAINT "personnel_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "request_personnel_assignments"
    ADD CONSTRAINT "request_personnel_assignments_personnel_id_fkey"
    FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "request_personnel_assignments_assigned_by_id_fkey"
    FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
