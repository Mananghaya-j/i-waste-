ALTER TABLE "users"
    ADD COLUMN "mfa_secret_encrypted" TEXT,
    ADD COLUMN "mfa_enabled_at" TIMESTAMPTZ(3),
    ADD COLUMN "mfa_last_totp_counter" BIGINT;

CREATE TABLE "admin_mfa_recovery_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_mfa_recovery_codes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "admin_mfa_recovery_codes_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "admin_mfa_recovery_codes_code_hash_key"
    ON "admin_mfa_recovery_codes"("code_hash");
CREATE INDEX "admin_mfa_recovery_codes_user_id_used_at_idx"
    ON "admin_mfa_recovery_codes"("user_id", "used_at");
