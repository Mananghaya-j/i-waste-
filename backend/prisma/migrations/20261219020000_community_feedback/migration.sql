CREATE TYPE "CommunityFeedbackType" AS ENUM ('SUGGESTION', 'PRAISE');

CREATE TABLE "community_feedback" (
    "id" UUID NOT NULL,
    "type" "CommunityFeedbackType" NOT NULL,
    "message" VARCHAR(2000) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_feedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "community_feedback_user_id_created_at_idx"
    ON "community_feedback"("user_id", "created_at");

CREATE INDEX "community_feedback_type_created_at_idx"
    ON "community_feedback"("type", "created_at");

ALTER TABLE "community_feedback"
    ADD CONSTRAINT "community_feedback_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
