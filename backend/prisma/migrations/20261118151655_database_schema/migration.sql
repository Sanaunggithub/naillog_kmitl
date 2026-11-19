-- CreateEnum
CREATE TYPE "hospital_status" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "consent_statement_status" AS ENUM ('DRAFT', 'PUBLISHED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "hospital_role" AS ENUM ('HOSPITAL_ADMIN', 'HOSPITAL_STAFF', 'DOCTOR');

-- CreateEnum
CREATE TYPE "invitation_role" AS ENUM ('SYSTEM_ADMIN', 'HOSPITAL_ADMIN', 'HOSPITAL_STAFF', 'DOCTOR');

-- CreateEnum
CREATE TYPE "invitation_status" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "patient_consent_language" AS ENUM ('TH', 'EN');

-- CreateEnum
CREATE TYPE "consent_signer_role" AS ENUM ('PATIENT', 'LEGAL_REPRESENTATIVE');

-- CreateEnum
CREATE TYPE "patient_consent_status" AS ENUM ('VALID', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "actor_role" AS ENUM ('SYSTEM_ADMIN', 'HOSPITAL_ADMIN', 'HOSPITAL_STAFF', 'DOCTOR');

-- CreateEnum
CREATE TYPE "photo_area" AS ENUM ('LEFT_HAND', 'RIGHT_HAND', 'LEFT_FOOT', 'RIGHT_FOOT');

-- CreateEnum
CREATE TYPE "photo_mode" AS ENUM ('CLINICAL', 'DERMOSCOPE');

-- CreateEnum
CREATE TYPE "photo_source" AS ENUM ('CAMERA', 'GALLERY');

-- CreateEnum
CREATE TYPE "access_action" AS ENUM ('VIEW', 'PRINT', 'EXPORT');

-- CreateEnum
CREATE TYPE "backup_type" AS ENUM ('SCHEDULED', 'ON_DEMAND');

-- CreateEnum
CREATE TYPE "backup_status" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "hospital" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "address" TEXT,
    "phone" VARCHAR(50),
    "status" "hospital_status" NOT NULL DEFAULT 'ACTIVE',
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_statement_version" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "consent_statement_status" NOT NULL DEFAULT 'DRAFT',
    "text_th" TEXT NOT NULL,
    "text_en" TEXT NOT NULL,
    "effective_date" DATE,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_statement_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_account" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(150) NOT NULL,
    "last_name" VARCHAR(150) NOT NULL,
    "title" VARCHAR(50),
    "gender" VARCHAR(50),
    "phone" VARCHAR(50),
    "national_id" VARCHAR(100),
    "medical_license_number" VARCHAR(100),
    "password_hash" TEXT NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'ACTIVE',
    "two_step_enabled" BOOLEAN NOT NULL DEFAULT false,
    "two_step_method" VARCHAR(30),
    "two_step_secret" TEXT,
    "terms_version" VARCHAR(100),
    "terms_accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_email" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_email_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_admin" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "user_email_id" UUID NOT NULL,
    "granted_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_membership" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "user_email_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospital_membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_role" (
    "id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role" "hospital_role" NOT NULL,
    "granted_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "hospital_id" UUID,
    "roles" "invitation_role"[] DEFAULT ARRAY[]::"invitation_role"[],
    "sender_id" UUID NOT NULL,
    "message" TEXT,
    "token_hash" VARCHAR(255) NOT NULL,
    "status" "invitation_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "hn" VARCHAR(100) NOT NULL,
    "first_name" VARCHAR(150) NOT NULL,
    "last_name" VARCHAR(150) NOT NULL,
    "gender" VARCHAR(50),
    "date_of_birth" DATE,
    "nationality" VARCHAR(100),
    "phone" VARCHAR(50),
    "email" VARCHAR(320),
    "photo_key" TEXT,
    "diagnosis_label" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" TEXT,

    CONSTRAINT "patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_photo_history" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "photo_key" TEXT NOT NULL,
    "changed_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_photo_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_consent" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "statement_version_id" UUID NOT NULL,
    "language" "patient_consent_language" NOT NULL,
    "exact_text_copy" TEXT NOT NULL,
    "signature_key" TEXT NOT NULL,
    "signer_name" VARCHAR(255) NOT NULL,
    "signer_role" "consent_signer_role" NOT NULL,
    "relationship" VARCHAR(100),
    "signed_at" TIMESTAMPTZ(6) NOT NULL,
    "obtained_by" UUID NOT NULL,
    "status" "patient_consent_status" NOT NULL DEFAULT 'VALID',
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawn_reason" TEXT,

    CONSTRAINT "patient_consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo_log" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_by_role" "actor_role" NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" TEXT,

    CONSTRAINT "photo_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo" (
    "id" UUID NOT NULL,
    "photo_log_id" UUID NOT NULL,
    "area" "photo_area" NOT NULL,
    "digit" SMALLINT NOT NULL,
    "mode" "photo_mode" NOT NULL,
    "taken_at" TIMESTAMPTZ(6) NOT NULL,
    "source" "photo_source" NOT NULL,
    "captured_by" UUID NOT NULL,
    "captured_by_role" "actor_role" NOT NULL,
    "device_type" VARCHAR(100),
    "original_key" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "crop_settings" JSONB,
    "rotation_degrees" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" TEXT,

    CONSTRAINT "photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note" (
    "id" UUID NOT NULL,
    "photo_log_id" UUID NOT NULL,
    "photo_id" UUID,
    "author_id" UUID NOT NULL,
    "author_role" "actor_role" NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" TEXT,

    CONSTRAINT "note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note_version" (
    "id" UUID NOT NULL,
    "note_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "editor_id" UUID NOT NULL,
    "edited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "note_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tag" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "name" VARCHAR(30) NOT NULL,
    "colour" VARCHAR(20) NOT NULL,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_tag" (
    "id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,

    CONSTRAINT "patient_tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_patient_pref" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "user_patient_pref_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "role" "actor_role" NOT NULL,
    "hospital_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "item_type" VARCHAR(100) NOT NULL,
    "item_id" UUID,
    "patient_id" UUID,
    "changes" JSONB,
    "interface" VARCHAR(100),
    "device" VARCHAR(255),
    "ip_address" INET,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_log" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "role" "actor_role" NOT NULL,
    "hospital_id" UUID,
    "action" "access_action" NOT NULL,
    "patient_id" UUID,
    "item_type" VARCHAR(100) NOT NULL,
    "item_id" UUID,
    "ip_address" INET,

    CONSTRAINT "access_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_job" (
    "id" UUID NOT NULL,
    "type" "backup_type" NOT NULL,
    "status" "backup_status" NOT NULL DEFAULT 'PENDING',
    "size_bytes" BIGINT,
    "started_by" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "backup_job_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "consent_statement_version_hospital_id_version_number_key" ON "consent_statement_version"("hospital_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "system_admin_account_id_key" ON "system_admin"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "hospital_membership_account_id_hospital_id_key" ON "hospital_membership"("account_id", "hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "membership_role_membership_id_role_key" ON "membership_role"("membership_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "invitation_token_hash_key" ON "invitation"("token_hash");

-- CreateIndex
CREATE INDEX "patient_hospital_id_last_name_first_name_idx" ON "patient"("hospital_id", "last_name", "first_name");

-- CreateIndex
CREATE INDEX "patient_hospital_id_hn_idx" ON "patient"("hospital_id", "hn");

-- CreateIndex
CREATE INDEX "photo_log_patient_id_captured_at_idx" ON "photo_log"("patient_id", "captured_at");

-- CreateIndex
CREATE INDEX "photo_photo_log_id_area_digit_idx" ON "photo"("photo_log_id", "area", "digit");

-- CreateIndex
CREATE UNIQUE INDEX "tag_owner_id_hospital_id_name_key" ON "tag"("owner_id", "hospital_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "patient_tag_tag_id_patient_id_key" ON "patient_tag"("tag_id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_patient_pref_account_id_hospital_id_patient_id_key" ON "user_patient_pref"("account_id", "hospital_id", "patient_id");

-- CreateIndex
CREATE INDEX "audit_log_hospital_id_occurred_at_idx" ON "audit_log"("hospital_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_patient_id_occurred_at_idx" ON "audit_log"("patient_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "consent_statement_version" ADD CONSTRAINT "consent_statement_version_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_statement_version" ADD CONSTRAINT "consent_statement_version_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_email" ADD CONSTRAINT "user_email_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "user_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_admin" ADD CONSTRAINT "system_admin_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_admin" ADD CONSTRAINT "system_admin_user_email_id_fkey" FOREIGN KEY ("user_email_id") REFERENCES "user_email"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_admin" ADD CONSTRAINT "system_admin_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_membership" ADD CONSTRAINT "hospital_membership_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_membership" ADD CONSTRAINT "hospital_membership_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_membership" ADD CONSTRAINT "hospital_membership_user_email_id_fkey" FOREIGN KEY ("user_email_id") REFERENCES "user_email"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role" ADD CONSTRAINT "membership_role_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "hospital_membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role" ADD CONSTRAINT "membership_role_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient" ADD CONSTRAINT "patient_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient" ADD CONSTRAINT "patient_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_photo_history" ADD CONSTRAINT "patient_photo_history_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_photo_history" ADD CONSTRAINT "patient_photo_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consent" ADD CONSTRAINT "patient_consent_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consent" ADD CONSTRAINT "patient_consent_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consent" ADD CONSTRAINT "patient_consent_statement_version_id_fkey" FOREIGN KEY ("statement_version_id") REFERENCES "consent_statement_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_consent" ADD CONSTRAINT "patient_consent_obtained_by_fkey" FOREIGN KEY ("obtained_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo_log" ADD CONSTRAINT "photo_log_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo_log" ADD CONSTRAINT "photo_log_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo_log" ADD CONSTRAINT "photo_log_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo" ADD CONSTRAINT "photo_photo_log_id_fkey" FOREIGN KEY ("photo_log_id") REFERENCES "photo_log"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo" ADD CONSTRAINT "photo_captured_by_fkey" FOREIGN KEY ("captured_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note" ADD CONSTRAINT "note_photo_log_id_fkey" FOREIGN KEY ("photo_log_id") REFERENCES "photo_log"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note" ADD CONSTRAINT "note_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note" ADD CONSTRAINT "note_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_version" ADD CONSTRAINT "note_version_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "note"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_version" ADD CONSTRAINT "note_version_editor_id_fkey" FOREIGN KEY ("editor_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag" ADD CONSTRAINT "tag_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag" ADD CONSTRAINT "tag_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_tag" ADD CONSTRAINT "patient_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_tag" ADD CONSTRAINT "patient_tag_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_patient_pref" ADD CONSTRAINT "user_patient_pref_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "user_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_patient_pref" ADD CONSTRAINT "user_patient_pref_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_patient_pref" ADD CONSTRAINT "user_patient_pref_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_log" ADD CONSTRAINT "access_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_log" ADD CONSTRAINT "access_log_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_log" ADD CONSTRAINT "access_log_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backup_job" ADD CONSTRAINT "backup_job_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BR-05: Active identifiers are unique; removed or disabled rows do not reserve them.
CREATE UNIQUE INDEX "user_email_active_lower_email_key"
    ON "user_email" (LOWER("email"))
    WHERE "is_active" = TRUE;

CREATE UNIQUE INDEX "user_email_account_lower_email_key"
    ON "user_email" ("account_id", LOWER("email"));

CREATE UNIQUE INDEX "user_account_active_national_id_key"
    ON "user_account" ("national_id")
    WHERE "status" = 'ACTIVE' AND "national_id" IS NOT NULL;

CREATE UNIQUE INDEX "user_account_active_medical_license_number_key"
    ON "user_account" ("medical_license_number")
    WHERE "status" = 'ACTIVE' AND "medical_license_number" IS NOT NULL;

-- BR-07: Deleted hospital names may be reused.
CREATE UNIQUE INDEX "hospital_active_name_key"
    ON "hospital" ("name")
    WHERE "deleted_at" IS NULL;

-- BR-12: Hospital numbers may repeat at another hospital or after soft deletion.
CREATE UNIQUE INDEX "patient_active_hospital_hn_key"
    ON "patient" ("hospital_id", "hn")
    WHERE "deleted_at" IS NULL;

-- BR-17: Each hospital has at most one currently published consent statement.
CREATE UNIQUE INDEX "consent_statement_one_published_per_hospital_key"
    ON "consent_statement_version" ("hospital_id")
    WHERE "status" = 'PUBLISHED';

-- BR-07/BR-09: Database checks preserve photo digit and tag-name constraints.
ALTER TABLE "photo"
    ADD CONSTRAINT "photo_digit_check" CHECK ("digit" BETWEEN 1 AND 5);

ALTER TABLE "tag"
    ADD CONSTRAINT "tag_name_length_check" CHECK (char_length("name") <= 30);

-- BR-09: Reject mutation of audit and access records at the database boundary.
CREATE FUNCTION reject_log_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION '% is append-only; % is not permitted', TG_TABLE_NAME, TG_OP
        USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_log_append_only"
    BEFORE UPDATE OR DELETE ON "audit_log"
    FOR EACH ROW EXECUTE FUNCTION reject_log_mutation();

CREATE TRIGGER "access_log_append_only"
    BEFORE UPDATE OR DELETE ON "access_log"
    FOR EACH ROW EXECUTE FUNCTION reject_log_mutation();

-- BR-17: A published statement may only transition to SUPERSEDED, without other edits.
CREATE FUNCTION protect_published_consent_statement() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."status" = 'PUBLISHED' THEN
            RAISE EXCEPTION 'published consent statement versions cannot be deleted'
                USING ERRCODE = '55000';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD."status" = 'PUBLISHED'
       AND NOT (
           NEW."status" = 'SUPERSEDED'
           AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status')
       ) THEN
        RAISE EXCEPTION 'published consent statement versions are immutable'
            USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "published_consent_statement_immutable"
    BEFORE UPDATE OR DELETE ON "consent_statement_version"
    FOR EACH ROW EXECUTE FUNCTION protect_published_consent_statement();

-- BR-05: Keep email activity synchronized with its owning account status.
CREATE FUNCTION sync_user_email_activity() RETURNS TRIGGER AS $$
BEGIN
    UPDATE "user_email"
       SET "is_active" = (NEW."status" = 'ACTIVE')
     WHERE "account_id" = NEW."id"
       AND "is_active" IS DISTINCT FROM (NEW."status" = 'ACTIVE');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "user_account_sync_email_activity"
    AFTER INSERT OR UPDATE OF "status" ON "user_account"
    FOR EACH ROW EXECUTE FUNCTION sync_user_email_activity();

CREATE FUNCTION set_user_email_activity() RETURNS TRIGGER AS $$
DECLARE
    account_status "user_status";
BEGIN
    SELECT "status" INTO account_status
      FROM "user_account"
     WHERE "id" = NEW."account_id";
    NEW."is_active" := (account_status = 'ACTIVE');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "user_email_set_activity"
    BEFORE INSERT OR UPDATE OF "account_id", "is_active" ON "user_email"
    FOR EACH ROW EXECUTE FUNCTION set_user_email_activity();
