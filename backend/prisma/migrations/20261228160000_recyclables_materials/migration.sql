ALTER TABLE "recyclables_requests"
    ADD COLUMN "materials" JSONB,
    ALTER COLUMN "pickup_address" DROP NOT NULL;
