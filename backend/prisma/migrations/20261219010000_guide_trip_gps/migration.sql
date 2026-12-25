ALTER TYPE "UserRole" ADD VALUE 'GUIDE';

ALTER TABLE "trip_tickets"
    ADD COLUMN "guide_id" UUID,
    ADD COLUMN "latitude" DECIMAL(9,6),
    ADD COLUMN "longitude" DECIMAL(9,6),
    ADD COLUMN "location_updated_at" TIMESTAMPTZ(3),
    ADD COLUMN "estimated_arrival_at" TIMESTAMPTZ(3);

CREATE INDEX "trip_tickets_guide_id_status_idx" ON "trip_tickets"("guide_id", "status");

CREATE UNIQUE INDEX "trip_tickets_active_guide_id_key"
    ON "trip_tickets"("guide_id")
    WHERE "status" = 'ACTIVE' AND "guide_id" IS NOT NULL;

ALTER TABLE "trip_tickets"
    ADD CONSTRAINT "trip_tickets_guide_id_fkey"
    FOREIGN KEY ("guide_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
