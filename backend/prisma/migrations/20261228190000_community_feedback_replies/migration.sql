ALTER TABLE "community_feedback"
    ADD COLUMN "admin_reply" VARCHAR(2000),
    ADD COLUMN "replied_by_id" UUID,
    ADD COLUMN "replied_at" TIMESTAMPTZ(3);

ALTER TABLE "community_feedback"
    ADD CONSTRAINT "community_feedback_replied_by_id_fkey"
    FOREIGN KEY ("replied_by_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
