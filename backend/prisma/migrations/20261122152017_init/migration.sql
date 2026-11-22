-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "citext" WITH SCHEMA "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "public";

-- CreateTable
CREATE TABLE "hospitals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name_en" VARCHAR(120) NOT NULL,
    "address" VARCHAR(300) NOT NULL,
    "phone_number" VARCHAR(32) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "deleted_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_statement_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "version_number" VARCHAR(30) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "effective_at" TIMESTAMPTZ(6),
    "authored_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "superseded_at" TIMESTAMPTZ(6),

    CONSTRAINT "consent_statement_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_statement_translations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "consent_statement_version_id" UUID NOT NULL,
    "language_code" VARCHAR(5) NOT NULL,
    "statement_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_statement_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "password_hash" VARCHAR(255) NOT NULL,
    "title" VARCHAR(40),
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "gender" VARCHAR(10),
    "phone_number" VARCHAR(32),
    "identity_document_type" VARCHAR(20),
    "identity_document_number_encrypted" BYTEA,
    "identity_document_number_hash" VARCHAR(64),
    "medical_license_number" VARCHAR(30),
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "disabled_by" UUID,
    "disabled_at" TIMESTAMPTZ(6),
    "password_changed_at" TIMESTAMPTZ(6),
    "two_step_enabled" BOOLEAN NOT NULL DEFAULT false,
    "two_step_method" VARCHAR(30),
    "two_step_secret_encrypted" TEXT,
    "terms_version" VARCHAR(30),
    "terms_accepted_at" TIMESTAMPTZ(6),
    "time_zone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Bangkok',
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_email_addresses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "verified_at" TIMESTAMPTZ(6),
    "is_user_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_email_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_change_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "membership_id" UUID,
    "system_admin_grant_id" UUID,
    "new_email" CITEXT NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "requested_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),

    CONSTRAINT "email_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_admin_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "email_address_id" UUID NOT NULL,
    "granted_by" UUID,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "system_admin_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_memberships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "email_address_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospital_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "membership_id" UUID NOT NULL,
    "role" VARCHAR(30) NOT NULL,
    "granted_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "membership_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID,
    "email" CITEXT NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "message" TEXT,
    "token_hash" VARCHAR(255) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "accepted_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invitation_id" UUID NOT NULL,
    "role" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "interface" VARCHAR(30) NOT NULL,
    "refresh_token_hash" VARCHAR(255) NOT NULL,
    "keep_logged_in" BOOLEAN NOT NULL DEFAULT false,
    "current_hospital_id" UUID,
    "current_role" VARCHAR(30),
    "device_label" VARCHAR(255),
    "ip_address" INET,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_active_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(40),

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "sent_to" CITEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "requested_ip" INET,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID,
    "identifier_hash" VARCHAR(64) NOT NULL,
    "interface" VARCHAR(30) NOT NULL,
    "succeeded" BOOLEAN NOT NULL,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" INET,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "two_step_recovery_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "code_hash" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ(6),

    CONSTRAINT "two_step_recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_hospital_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "language" VARCHAR(5),
    "default_imaging_mode" VARCHAR(30),
    "gallery_sort_order" VARCHAR(30),
    "notification_settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_hospital_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_tags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "tag_name" VARCHAR(30) NOT NULL,
    "color" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_tag_assignments" (
    "tag_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_tag_assignments_pkey" PRIMARY KEY ("tag_id","patient_id")
);

-- CreateTable
CREATE TABLE "user_hidden_patients" (
    "user_id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "hidden_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_hidden_patients_pkey" PRIMARY KEY ("user_id","patient_id")
);

-- CreateTable
CREATE TABLE "user_notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "hospital_id" UUID,
    "type" VARCHAR(40) NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(6),
    "emailed_at" TIMESTAMPTZ(6),

    CONSTRAINT "user_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_hn" VARCHAR(20) NOT NULL,
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "gender" VARCHAR(10),
    "date_of_birth" DATE,
    "nationality" CHAR(2),
    "mobile_phone" VARCHAR(32),
    "email" CITEXT,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_by" UUID NOT NULL,
    "created_by_role" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deletion_reason" TEXT,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_photos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "file_key" VARCHAR(500) NOT NULL,
    "content_type" VARCHAR(100),
    "file_size_bytes" BIGINT,
    "width_pixels" INTEGER,
    "height_pixels" INTEGER,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "patient_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_diagnosis_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "diagnosis_label" VARCHAR(100) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_by_role" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "superseded_by" UUID,

    CONSTRAINT "patient_diagnosis_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_consents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "consent_statement_version_id" UUID NOT NULL,
    "language_code" VARCHAR(5) NOT NULL,
    "exact_statement_text" TEXT NOT NULL,
    "statement_text_sha256" CHAR(64) NOT NULL,
    "signature_file_key" VARCHAR(500),
    "signer_name" VARCHAR(120) NOT NULL,
    "signer_role" VARCHAR(30) NOT NULL,
    "signer_relationship" VARCHAR(80),
    "obtained_by" UUID NOT NULL,
    "obtained_by_role" VARCHAR(30) NOT NULL,
    "consented_at" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'valid',
    "withdrawal_reason" TEXT,
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawn_by" UUID,
    "withdrawn_by_role" VARCHAR(30),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "captured_by" UUID NOT NULL,
    "captured_by_role" VARCHAR(30) NOT NULL,
    "client_session_id" UUID,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "deleted_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deletion_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photo_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "photo_log_id" UUID NOT NULL,
    "area" VARCHAR(20) NOT NULL,
    "digit" SMALLINT NOT NULL,
    "mode" VARCHAR(20) NOT NULL,
    "taken_at" TIMESTAMPTZ(6) NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "captured_by" UUID NOT NULL,
    "captured_by_role" VARCHAR(30) NOT NULL,
    "device_type" VARCHAR(100),
    "client_photo_id" UUID,
    "upload_status" VARCHAR(20) NOT NULL DEFAULT 'uploaded',
    "original_file_key" VARCHAR(500) NOT NULL,
    "display_file_key" VARCHAR(500),
    "thumbnail_file_key" VARCHAR(500),
    "content_type" VARCHAR(100),
    "file_size_bytes" BIGINT,
    "original_width_pixels" INTEGER,
    "original_height_pixels" INTEGER,
    "crop_settings" JSONB,
    "rotation_degrees" SMALLINT NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "deleted_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deletion_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "photo_log_id" UUID NOT NULL,
    "photo_id" UUID,
    "author_id" UUID NOT NULL,
    "author_role" VARCHAR(30) NOT NULL,
    "current_text" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "note_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "text_content" TEXT NOT NULL,
    "edited_by" UUID NOT NULL,
    "editor_role" VARCHAR(30) NOT NULL,
    "edited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "note_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "role_at_time" VARCHAR(30),
    "hospital_id" UUID,
    "session_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "item_type" VARCHAR(40) NOT NULL,
    "item_id" UUID,
    "patient_id" UUID,
    "changes" JSONB,
    "interface" VARCHAR(40) NOT NULL,
    "device" VARCHAR(255),
    "ip_address" INET,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "backup_type" VARCHAR(30) NOT NULL,
    "trigger_type" VARCHAR(20) NOT NULL,
    "retention_class" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'queued',
    "started_by" UUID,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "total_size_bytes" BIGINT,
    "error_summary" TEXT,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_artifacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "backup_run_id" UUID NOT NULL,
    "component" VARCHAR(30) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "storage_provider" VARCHAR(40),
    "storage_location" TEXT,
    "size_bytes" BIGINT,
    "checksum" VARCHAR(128),
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "error_summary" TEXT,

    CONSTRAINT "backup_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_retention_policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "retention_class" VARCHAR(20) NOT NULL,
    "keep_count" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_retention_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "backup_run_id" UUID NOT NULL,
    "notification_type" VARCHAR(40) NOT NULL DEFAULT 'backup_failed',
    "recipient_user_id" UUID,
    "recipient_email" CITEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "sent_at" TIMESTAMPTZ(6),
    "error_summary" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consent_statement_versions_hospital_id_status_idx" ON "consent_statement_versions"("hospital_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "consent_statement_versions_hospital_id_version_number_key" ON "consent_statement_versions"("hospital_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "consent_statement_versions_hospital_id_id_key" ON "consent_statement_versions"("hospital_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "consent_statement_translations_consent_statement_version_id_key" ON "consent_statement_translations"("consent_statement_version_id", "language_code");

-- CreateIndex
CREATE INDEX "user_email_addresses_email_idx" ON "user_email_addresses"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_addresses_user_id_email_key" ON "user_email_addresses"("user_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_addresses_user_id_id_key" ON "user_email_addresses"("user_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "email_change_requests_token_hash_key" ON "email_change_requests"("token_hash");

-- CreateIndex
CREATE INDEX "system_admin_grants_user_id_revoked_at_idx" ON "system_admin_grants"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "system_admin_grants_user_id_email_address_id_idx" ON "system_admin_grants"("user_id", "email_address_id");

-- CreateIndex
CREATE INDEX "hospital_memberships_hospital_id_status_idx" ON "hospital_memberships"("hospital_id", "status");

-- CreateIndex
CREATE INDEX "hospital_memberships_user_id_email_address_id_idx" ON "hospital_memberships"("user_id", "email_address_id");

-- CreateIndex
CREATE UNIQUE INDEX "hospital_memberships_user_id_hospital_id_key" ON "hospital_memberships"("user_id", "hospital_id");

-- CreateIndex
CREATE INDEX "membership_roles_membership_id_role_revoked_at_idx" ON "membership_roles"("membership_id", "role", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_hospital_id_email_status_idx" ON "invitations"("hospital_id", "email", "status");

-- CreateIndex
CREATE INDEX "invitations_email_status_idx" ON "invitations"("email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invitation_roles_invitation_id_role_key" ON "invitation_roles"("invitation_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_created_at_idx" ON "password_reset_tokens"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "login_attempts_user_id_attempted_at_idx" ON "login_attempts"("user_id", "attempted_at");

-- CreateIndex
CREATE INDEX "login_attempts_identifier_hash_attempted_at_idx" ON "login_attempts"("identifier_hash", "attempted_at");

-- CreateIndex
CREATE INDEX "two_step_recovery_codes_user_id_used_at_idx" ON "two_step_recovery_codes"("user_id", "used_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_hospital_preferences_user_id_hospital_id_key" ON "user_hospital_preferences"("user_id", "hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_tags_user_id_hospital_id_tag_name_key" ON "user_tags"("user_id", "hospital_id", "tag_name");

-- CreateIndex
CREATE UNIQUE INDEX "user_tags_id_user_id_hospital_id_key" ON "user_tags"("id", "user_id", "hospital_id");

-- CreateIndex
CREATE INDEX "user_tag_assignments_user_id_hospital_id_patient_id_idx" ON "user_tag_assignments"("user_id", "hospital_id", "patient_id");

-- CreateIndex
CREATE INDEX "user_hidden_patients_user_id_hospital_id_idx" ON "user_hidden_patients"("user_id", "hospital_id");

-- CreateIndex
CREATE INDEX "user_notifications_user_id_read_at_created_at_idx" ON "user_notifications"("user_id", "read_at", "created_at");

-- CreateIndex
CREATE INDEX "patients_hospital_id_status_idx" ON "patients"("hospital_id", "status");

-- CreateIndex
CREATE INDEX "patients_hospital_id_last_name_first_name_idx" ON "patients"("hospital_id", "last_name", "first_name");

-- CreateIndex
CREATE INDEX "patients_hospital_id_created_by_idx" ON "patients"("hospital_id", "created_by");

-- CreateIndex
CREATE UNIQUE INDEX "patients_hospital_id_id_key" ON "patients"("hospital_id", "id");

-- CreateIndex
CREATE INDEX "patient_photos_hospital_id_patient_id_idx" ON "patient_photos"("hospital_id", "patient_id");

-- CreateIndex
CREATE INDEX "patient_diagnosis_history_hospital_id_patient_id_created_at_idx" ON "patient_diagnosis_history"("hospital_id", "patient_id", "created_at");

-- CreateIndex
CREATE INDEX "patient_consents_hospital_id_patient_id_consented_at_idx" ON "patient_consents"("hospital_id", "patient_id", "consented_at");

-- CreateIndex
CREATE INDEX "patient_consents_consent_statement_version_id_idx" ON "patient_consents"("consent_statement_version_id");

-- CreateIndex
CREATE INDEX "photo_logs_hospital_id_patient_id_captured_at_idx" ON "photo_logs"("hospital_id", "patient_id", "captured_at");

-- CreateIndex
CREATE INDEX "photo_logs_hospital_id_status_idx" ON "photo_logs"("hospital_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "photo_logs_hospital_id_id_key" ON "photo_logs"("hospital_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "photo_logs_hospital_id_patient_id_id_key" ON "photo_logs"("hospital_id", "patient_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "photo_logs_captured_by_client_session_id_key" ON "photo_logs"("captured_by", "client_session_id");

-- CreateIndex
CREATE INDEX "photos_hospital_id_photo_log_id_idx" ON "photos"("hospital_id", "photo_log_id");

-- CreateIndex
CREATE INDEX "photos_hospital_id_status_idx" ON "photos"("hospital_id", "status");

-- CreateIndex
CREATE INDEX "photos_hospital_id_patient_id_area_digit_mode_taken_at_idx" ON "photos"("hospital_id", "patient_id", "area", "digit", "mode", "taken_at");

-- CreateIndex
CREATE UNIQUE INDEX "photos_photo_log_id_id_key" ON "photos"("photo_log_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "photos_captured_by_client_photo_id_key" ON "photos"("captured_by", "client_photo_id");

-- CreateIndex
CREATE INDEX "notes_hospital_id_photo_log_id_idx" ON "notes"("hospital_id", "photo_log_id");

-- CreateIndex
CREATE INDEX "notes_photo_id_idx" ON "notes"("photo_id");

-- CreateIndex
CREATE INDEX "notes_hospital_id_author_id_idx" ON "notes"("hospital_id", "author_id");

-- CreateIndex
CREATE INDEX "note_versions_note_id_edited_at_idx" ON "note_versions"("note_id", "edited_at");

-- CreateIndex
CREATE UNIQUE INDEX "note_versions_note_id_version_number_key" ON "note_versions"("note_id", "version_number");

-- CreateIndex
CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_hospital_id_occurred_at_idx" ON "audit_logs"("hospital_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_occurred_at_idx" ON "audit_logs"("user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_item_type_item_id_idx" ON "audit_logs"("item_type", "item_id");

-- CreateIndex
CREATE INDEX "audit_logs_patient_id_occurred_at_idx" ON "audit_logs"("patient_id", "occurred_at");

-- CreateIndex
CREATE INDEX "backup_runs_started_at_idx" ON "backup_runs"("started_at");

-- CreateIndex
CREATE INDEX "backup_runs_status_started_at_idx" ON "backup_runs"("status", "started_at");

-- CreateIndex
CREATE INDEX "backup_runs_trigger_type_started_at_idx" ON "backup_runs"("trigger_type", "started_at");

-- CreateIndex
CREATE INDEX "backup_runs_retention_class_started_at_idx" ON "backup_runs"("retention_class", "started_at");

-- CreateIndex
CREATE INDEX "backup_artifacts_component_status_idx" ON "backup_artifacts"("component", "status");

-- CreateIndex
CREATE UNIQUE INDEX "backup_artifacts_backup_run_id_component_key" ON "backup_artifacts"("backup_run_id", "component");

-- CreateIndex
CREATE UNIQUE INDEX "backup_retention_policies_retention_class_key" ON "backup_retention_policies"("retention_class");

-- CreateIndex
CREATE INDEX "backup_notifications_backup_run_id_created_at_idx" ON "backup_notifications"("backup_run_id", "created_at");

-- CreateIndex
CREATE INDEX "backup_notifications_status_created_at_idx" ON "backup_notifications"("status", "created_at");

-- AddForeignKey
ALTER TABLE "hospitals" ADD CONSTRAINT "hospitals_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hospitals" ADD CONSTRAINT "hospitals_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "consent_statement_versions" ADD CONSTRAINT "consent_statement_versions_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "consent_statement_versions" ADD CONSTRAINT "consent_statement_versions_authored_by_fkey" FOREIGN KEY ("authored_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "consent_statement_versions" ADD CONSTRAINT "consent_statement_versions_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "consent_statement_translations" ADD CONSTRAINT "consent_statement_translations_consent_statement_version_i_fkey" FOREIGN KEY ("consent_statement_version_id") REFERENCES "consent_statement_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_disabled_by_fkey" FOREIGN KEY ("disabled_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_email_addresses" ADD CONSTRAINT "user_email_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "hospital_memberships"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_system_admin_grant_id_fkey" FOREIGN KEY ("system_admin_grant_id") REFERENCES "system_admin_grants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "system_admin_grants" ADD CONSTRAINT "system_admin_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "system_admin_grants" ADD CONSTRAINT "system_admin_grants_user_id_email_address_id_fkey" FOREIGN KEY ("user_id", "email_address_id") REFERENCES "user_email_addresses"("user_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "system_admin_grants" ADD CONSTRAINT "system_admin_grants_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "system_admin_grants" ADD CONSTRAINT "system_admin_grants_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hospital_memberships" ADD CONSTRAINT "hospital_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hospital_memberships" ADD CONSTRAINT "hospital_memberships_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hospital_memberships" ADD CONSTRAINT "hospital_memberships_user_id_email_address_id_fkey" FOREIGN KEY ("user_id", "email_address_id") REFERENCES "user_email_addresses"("user_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "hospital_memberships"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_by_fkey" FOREIGN KEY ("accepted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invitation_roles" ADD CONSTRAINT "invitation_roles_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_current_hospital_id_fkey" FOREIGN KEY ("user_id", "current_hospital_id") REFERENCES "hospital_memberships"("user_id", "hospital_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "two_step_recovery_codes" ADD CONSTRAINT "two_step_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_hospital_preferences" ADD CONSTRAINT "user_hospital_preferences_user_id_hospital_id_fkey" FOREIGN KEY ("user_id", "hospital_id") REFERENCES "hospital_memberships"("user_id", "hospital_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_tags" ADD CONSTRAINT "user_tags_user_id_hospital_id_fkey" FOREIGN KEY ("user_id", "hospital_id") REFERENCES "hospital_memberships"("user_id", "hospital_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_tag_assignments" ADD CONSTRAINT "user_tag_assignments_tag_id_user_id_hospital_id_fkey" FOREIGN KEY ("tag_id", "user_id", "hospital_id") REFERENCES "user_tags"("id", "user_id", "hospital_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_tag_assignments" ADD CONSTRAINT "user_tag_assignments_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_hidden_patients" ADD CONSTRAINT "user_hidden_patients_user_id_hospital_id_fkey" FOREIGN KEY ("user_id", "hospital_id") REFERENCES "hospital_memberships"("user_id", "hospital_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_hidden_patients" ADD CONSTRAINT "user_hidden_patients_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_photos" ADD CONSTRAINT "patient_photos_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_photos" ADD CONSTRAINT "patient_photos_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_photos" ADD CONSTRAINT "patient_photos_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_diagnosis_history" ADD CONSTRAINT "patient_diagnosis_history_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_diagnosis_history" ADD CONSTRAINT "patient_diagnosis_history_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_diagnosis_history" ADD CONSTRAINT "patient_diagnosis_history_superseded_by_fkey" FOREIGN KEY ("superseded_by") REFERENCES "patient_diagnosis_history"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_hospital_id_consent_statement_version_id_fkey" FOREIGN KEY ("hospital_id", "consent_statement_version_id") REFERENCES "consent_statement_versions"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_obtained_by_fkey" FOREIGN KEY ("obtained_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_withdrawn_by_fkey" FOREIGN KEY ("withdrawn_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photo_logs" ADD CONSTRAINT "photo_logs_hospital_id_patient_id_fkey" FOREIGN KEY ("hospital_id", "patient_id") REFERENCES "patients"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photo_logs" ADD CONSTRAINT "photo_logs_captured_by_fkey" FOREIGN KEY ("captured_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photo_logs" ADD CONSTRAINT "photo_logs_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_hospital_id_patient_id_photo_log_id_fkey" FOREIGN KEY ("hospital_id", "patient_id", "photo_log_id") REFERENCES "photo_logs"("hospital_id", "patient_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_captured_by_fkey" FOREIGN KEY ("captured_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_hospital_id_photo_log_id_fkey" FOREIGN KEY ("hospital_id", "photo_log_id") REFERENCES "photo_logs"("hospital_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_photo_log_id_photo_id_fkey" FOREIGN KEY ("photo_log_id", "photo_id") REFERENCES "photos"("photo_log_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "note_versions" ADD CONSTRAINT "note_versions_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "note_versions" ADD CONSTRAINT "note_versions_edited_by_fkey" FOREIGN KEY ("edited_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "backup_artifacts" ADD CONSTRAINT "backup_artifacts_backup_run_id_fkey" FOREIGN KEY ("backup_run_id") REFERENCES "backup_runs"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "backup_retention_policies" ADD CONSTRAINT "backup_retention_policies_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "backup_notifications" ADD CONSTRAINT "backup_notifications_backup_run_id_fkey" FOREIGN KEY ("backup_run_id") REFERENCES "backup_runs"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "backup_notifications" ADD CONSTRAINT "backup_notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Partial unique indexes and constraints not expressible in Prisma.
CREATE UNIQUE INDEX "user_email_addresses_active_email_key"
    ON "user_email_addresses" ("email")
    WHERE "is_user_active" = TRUE;

CREATE UNIQUE INDEX "users_active_identity_document_hash_key"
    ON "users" ("identity_document_number_hash")
    WHERE "status" = 'active' AND "identity_document_number_hash" IS NOT NULL;

CREATE UNIQUE INDEX "users_active_medical_license_key"
    ON "users" (UPPER("medical_license_number"))
    WHERE "status" = 'active' AND "medical_license_number" IS NOT NULL;

CREATE UNIQUE INDEX "hospitals_active_name_en_key"
    ON "hospitals" (LOWER("name_en"))
    WHERE "status" = 'active';

CREATE UNIQUE INDEX "system_admin_grants_current_user_key"
    ON "system_admin_grants" ("user_id")
    WHERE "revoked_at" IS NULL;

CREATE UNIQUE INDEX "membership_roles_current_role_key"
    ON "membership_roles" ("membership_id", "role")
    WHERE "revoked_at" IS NULL;

CREATE UNIQUE INDEX "invitations_pending_hospital_email_key"
    ON "invitations" (COALESCE("hospital_id", '00000000-0000-0000-0000-000000000000'::uuid), "email")
    WHERE "status" = 'pending';

CREATE UNIQUE INDEX "patients_active_hospital_hn_key"
    ON "patients" ("hospital_id", UPPER("patient_hn"))
    WHERE "status" = 'active' AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX "consent_statement_versions_published_per_hospital_key"
    ON "consent_statement_versions" ("hospital_id")
    WHERE "status" = 'published';

CREATE UNIQUE INDEX "patient_photos_current_patient_key"
    ON "patient_photos" ("patient_id")
    WHERE "is_current" = TRUE AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX "patient_diagnosis_history_current_patient_key"
    ON "patient_diagnosis_history" ("patient_id")
    WHERE "ended_at" IS NULL;

CREATE UNIQUE INDEX "patient_consents_valid_patient_key"
    ON "patient_consents" ("patient_id")
    WHERE "status" = 'valid';

CREATE UNIQUE INDEX "user_tags_case_insensitive_name_key"
    ON "user_tags" ("user_id", "hospital_id", LOWER("tag_name"));

-- Checks represented in DBML table notes and enum-like value declarations.
ALTER TABLE "hospitals"
    ADD CONSTRAINT "hospitals_status_check"
        CHECK ("status" IN ('active', 'deleted')),
    ADD CONSTRAINT "hospitals_deleted_fields_check"
        CHECK (("status" = 'deleted') = ("deleted_at" IS NOT NULL AND "deleted_by" IS NOT NULL));

ALTER TABLE "consent_statement_versions"
    ADD CONSTRAINT "consent_statement_versions_status_check"
        CHECK ("status" IN ('draft', 'published', 'superseded'));

ALTER TABLE "consent_statement_translations"
    ADD CONSTRAINT "consent_statement_translations_language_check"
        CHECK ("language_code" IN ('th', 'en'));

ALTER TABLE "users"
    ADD CONSTRAINT "users_status_check"
        CHECK ("status" IN ('active', 'disabled')),
    ADD CONSTRAINT "users_gender_check"
        CHECK ("gender" IS NULL OR "gender" IN ('male', 'female', 'other')),
    ADD CONSTRAINT "users_identity_document_type_check"
        CHECK ("identity_document_type" IS NULL OR "identity_document_type" IN ('thai_national_id', 'passport'));

ALTER TABLE "hospital_memberships"
    ADD CONSTRAINT "hospital_memberships_status_check"
        CHECK ("status" IN ('active', 'suspended', 'revoked'));

ALTER TABLE "membership_roles"
    ADD CONSTRAINT "membership_roles_role_check"
        CHECK ("role" IN ('hospital_admin', 'hospital_staff', 'doctor'));

ALTER TABLE "email_change_requests"
    ADD CONSTRAINT "email_change_requests_target_check"
        CHECK (("membership_id" IS NULL) <> ("system_admin_grant_id" IS NULL));

ALTER TABLE "invitations"
    ADD CONSTRAINT "invitations_status_check"
        CHECK ("status" IN ('pending', 'accepted', 'expired', 'revoked')),
    ADD CONSTRAINT "invitations_expiry_check"
        CHECK ("expires_at" > "created_at");

ALTER TABLE "invitation_roles"
    ADD CONSTRAINT "invitation_roles_role_check"
        CHECK ("role" IN ('hospital_admin', 'hospital_staff', 'doctor', 'system_admin'));

ALTER TABLE "user_sessions"
    ADD CONSTRAINT "user_sessions_interface_check"
        CHECK ("interface" IN ('app', 'hospital_admin_web', 'system_admin_web')),
    ADD CONSTRAINT "user_sessions_role_check"
        CHECK ("current_role" IS NULL OR "current_role" IN ('hospital_admin', 'hospital_staff', 'doctor', 'system_admin')),
    ADD CONSTRAINT "user_sessions_hospital_role_check"
        CHECK (("current_hospital_id" IS NULL) = ("current_role" IS NULL)),
    ADD CONSTRAINT "user_sessions_expiry_check"
        CHECK ("expires_at" <= "created_at" + INTERVAL '30 days');

ALTER TABLE "user_hospital_preferences"
    ADD CONSTRAINT "user_hospital_preferences_language_check"
        CHECK ("language" IS NULL OR "language" IN ('th', 'en')),
    ADD CONSTRAINT "user_hospital_preferences_imaging_mode_check"
        CHECK ("default_imaging_mode" IS NULL OR "default_imaging_mode" IN ('clinical', 'dermoscope')),
    ADD CONSTRAINT "user_hospital_preferences_sort_order_check"
        CHECK ("gallery_sort_order" IS NULL OR "gallery_sort_order" IN ('newest_first', 'oldest_first'));

ALTER TABLE "user_tags"
    ADD CONSTRAINT "user_tags_color_check"
        CHECK ("color" IN ('orange', 'red', 'yellow', 'green', 'teal', 'blue', 'purple', 'grey')),
    ADD CONSTRAINT "user_tags_name_length_check"
        CHECK (char_length("tag_name") <= 30);

ALTER TABLE "patients"
    ADD CONSTRAINT "patients_status_check"
        CHECK ("status" IN ('active', 'deleted')),
    ADD CONSTRAINT "patients_gender_check"
        CHECK ("gender" IS NULL OR "gender" IN ('male', 'female', 'other')),
    ADD CONSTRAINT "patients_hn_format_check"
        CHECK ("patient_hn" ~ '^[A-Za-z0-9-]{1,20}$');

ALTER TABLE "patient_consents"
    ADD CONSTRAINT "patient_consents_language_check"
        CHECK ("language_code" IN ('th', 'en')),
    ADD CONSTRAINT "patient_consents_signer_role_check"
        CHECK ("signer_role" IN ('patient', 'legal_representative')),
    ADD CONSTRAINT "patient_consents_status_check"
        CHECK ("status" IN ('pending', 'valid', 'withdrawn', 'superseded')),
    ADD CONSTRAINT "patient_consents_valid_signature_check"
        CHECK ("status" <> 'valid' OR "signature_file_key" IS NOT NULL),
    ADD CONSTRAINT "patient_consents_signer_relationship_check"
        CHECK ("signer_role" <> 'legal_representative' OR "signer_relationship" IS NOT NULL),
    ADD CONSTRAINT "patient_consents_withdrawn_fields_check"
        CHECK (("status" = 'withdrawn') = ("withdrawn_at" IS NOT NULL));

ALTER TABLE "photo_logs"
    ADD CONSTRAINT "photo_logs_status_check"
        CHECK ("status" IN ('active', 'deleted')),
    ADD CONSTRAINT "photo_logs_captured_by_role_check"
        CHECK ("captured_by_role" IN ('system_admin', 'hospital_admin', 'hospital_staff', 'doctor'));

ALTER TABLE "photos"
    ADD CONSTRAINT "photos_area_check"
        CHECK ("area" IN ('left_hand', 'right_hand', 'left_foot', 'right_foot')),
    ADD CONSTRAINT "photos_digit_check"
        CHECK ("digit" BETWEEN 1 AND 5),
    ADD CONSTRAINT "photos_mode_check"
        CHECK ("mode" IN ('clinical', 'dermoscope')),
    ADD CONSTRAINT "photos_source_check"
        CHECK ("source" IN ('camera', 'gallery')),
    ADD CONSTRAINT "photos_upload_status_check"
        CHECK ("upload_status" IN ('uploading', 'uploaded', 'failed')),
    ADD CONSTRAINT "photos_status_check"
        CHECK ("status" IN ('active', 'deleted')),
    ADD CONSTRAINT "photos_captured_by_role_check"
        CHECK ("captured_by_role" IN ('system_admin', 'hospital_admin', 'hospital_staff', 'doctor')),
    ADD CONSTRAINT "photos_dimensions_and_size_check"
        CHECK (
            ("file_size_bytes" IS NULL OR "file_size_bytes" >= 0)
            AND ("original_width_pixels" IS NULL OR "original_width_pixels" > 0)
            AND ("original_height_pixels" IS NULL OR "original_height_pixels" > 0)
            AND "rotation_degrees" IN (0, 90, 180, 270)
        );

ALTER TABLE "notes"
    ADD CONSTRAINT "notes_status_check"
        CHECK ("status" IN ('active', 'deleted')),
    ADD CONSTRAINT "notes_author_role_check"
        CHECK ("author_role" IN ('system_admin', 'hospital_admin', 'hospital_staff', 'doctor'));

ALTER TABLE "note_versions"
    ADD CONSTRAINT "note_versions_editor_role_check"
        CHECK ("editor_role" IN ('system_admin', 'hospital_admin', 'hospital_staff', 'doctor'));

ALTER TABLE "audit_logs"
    ADD CONSTRAINT "audit_logs_interface_check"
        CHECK ("interface" IN ('app', 'hospital_admin_web', 'system_admin_web'));

ALTER TABLE "backup_runs"
    ADD CONSTRAINT "backup_runs_type_check"
        CHECK ("backup_type" IN ('full', 'database', 'photo_storage')),
    ADD CONSTRAINT "backup_runs_trigger_check"
        CHECK ("trigger_type" IN ('scheduled', 'on_demand')),
    ADD CONSTRAINT "backup_runs_retention_class_check"
        CHECK ("retention_class" IN ('daily', 'monthly')),
    ADD CONSTRAINT "backup_runs_status_check"
        CHECK ("status" IN ('queued', 'running', 'completed', 'failed', 'partially_failed', 'cancelled')),
    ADD CONSTRAINT "backup_runs_trigger_user_check"
        CHECK ("trigger_type" = 'scheduled' OR "started_by" IS NOT NULL);

ALTER TABLE "backup_artifacts"
    ADD CONSTRAINT "backup_artifacts_component_check"
        CHECK ("component" IN ('database', 'photo_storage')),
    ADD CONSTRAINT "backup_artifacts_status_check"
        CHECK ("status" IN ('pending', 'running', 'completed', 'failed')),
    ADD CONSTRAINT "backup_artifacts_size_check"
        CHECK ("size_bytes" IS NULL OR "size_bytes" >= 0);

ALTER TABLE "backup_retention_policies"
    ADD CONSTRAINT "backup_retention_policies_class_check"
        CHECK ("retention_class" IN ('daily', 'monthly')),
    ADD CONSTRAINT "backup_retention_policies_keep_count_check"
        CHECK ("keep_count" > 0);

ALTER TABLE "backup_notifications"
    ADD CONSTRAINT "backup_notifications_status_check"
        CHECK ("status" IN ('pending', 'sent', 'failed'));

-- Search indexes from the DBML notes and hot-query indexes in the prior migration.
CREATE INDEX "patients_hospital_id_patient_hn_idx"
    ON "patients" ("hospital_id", "patient_hn");
CREATE INDEX "patients_name_trgm_idx"
    ON "patients" USING GIN ((("first_name" || ' ' || "last_name")) gin_trgm_ops);
CREATE INDEX "patients_hn_trgm_idx"
    ON "patients" USING GIN ("patient_hn" gin_trgm_ops);
CREATE INDEX "patients_mobile_phone_trgm_idx"
    ON "patients" USING GIN ("mobile_phone" gin_trgm_ops);
CREATE INDEX "patients_email_trgm_idx"
    ON "patients" USING GIN (("email"::text) gin_trgm_ops);
CREATE INDEX "users_first_name_trgm_idx"
    ON "users" USING GIN ("first_name" gin_trgm_ops);
CREATE INDEX "users_last_name_trgm_idx"
    ON "users" USING GIN ("last_name" gin_trgm_ops);
CREATE INDEX "users_phone_number_trgm_idx"
    ON "users" USING GIN ("phone_number" gin_trgm_ops);
CREATE INDEX "user_email_addresses_email_trgm_idx"
    ON "user_email_addresses" USING GIN (("email"::text) gin_trgm_ops);
CREATE INDEX "patient_diagnosis_history_label_trgm_idx"
    ON "patient_diagnosis_history" USING GIN ("diagnosis_label" gin_trgm_ops);
CREATE INDEX "user_tags_name_trgm_idx"
    ON "user_tags" USING GIN ("tag_name" gin_trgm_ops);
CREATE INDEX "notes_current_text_trgm_idx"
    ON "notes" USING GIN ("current_text" gin_trgm_ops);
CREATE INDEX "photos_photo_log_area_digit_idx"
    ON "photos" ("photo_log_id", "area", "digit");

-- Synchronize the denormalized email activity flag with account status (BR-05).
CREATE FUNCTION sync_user_email_activity() RETURNS TRIGGER AS $$
BEGIN
    UPDATE "user_email_addresses"
       SET "is_user_active" = (NEW."status" = 'active')
     WHERE "user_id" = NEW."id"
       AND "is_user_active" IS DISTINCT FROM (NEW."status" = 'active');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_sync_email_activity"
    AFTER INSERT OR UPDATE OF "status" ON "users"
    FOR EACH ROW EXECUTE FUNCTION sync_user_email_activity();

CREATE FUNCTION set_user_email_activity() RETURNS TRIGGER AS $$
DECLARE
    account_status VARCHAR(20);
BEGIN
    SELECT "status" INTO account_status
      FROM "users"
     WHERE "id" = NEW."user_id";
    NEW."is_user_active" := (account_status = 'active');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "user_email_addresses_set_activity"
    BEFORE INSERT OR UPDATE OF "user_id", "is_user_active" ON "user_email_addresses"
    FOR EACH ROW EXECUTE FUNCTION set_user_email_activity();

-- Keep hospital ownership immutable and reject future dates of birth.
CREATE FUNCTION validate_patient_update() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."hospital_id" IS DISTINCT FROM OLD."hospital_id" THEN
        RAISE EXCEPTION 'a patient cannot be moved to another hospital'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."date_of_birth" IS NOT NULL AND NEW."date_of_birth" > CURRENT_DATE THEN
        RAISE EXCEPTION 'patient date_of_birth cannot be in the future'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "patients_validate_update"
    BEFORE INSERT OR UPDATE OF "hospital_id", "date_of_birth" ON "patients"
    FOR EACH ROW EXECUTE FUNCTION validate_patient_update();

-- Validate role type against invitation scope.
CREATE FUNCTION validate_invitation_role_scope() RETURNS TRIGGER AS $$
DECLARE
    invitation_hospital_id UUID;
BEGIN
    SELECT "hospital_id" INTO invitation_hospital_id
      FROM "invitations"
     WHERE "id" = NEW."invitation_id";
    IF (NEW."role" = 'system_admin') <> (invitation_hospital_id IS NULL) THEN
        RAISE EXCEPTION 'invitation role does not match invitation hospital scope'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invitation_roles_validate_scope"
    BEFORE INSERT OR UPDATE OF "invitation_id", "role" ON "invitation_roles"
    FOR EACH ROW EXECUTE FUNCTION validate_invitation_role_scope();

-- Require both consent translations before publication and protect published versions.
CREATE FUNCTION protect_consent_statement_version() RETURNS TRIGGER AS $$
DECLARE
    translation_count INTEGER;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."status" = 'published' THEN
            RAISE EXCEPTION 'published consent statement versions cannot be deleted'
                USING ERRCODE = '55000';
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW."status" = 'published' THEN
            RAISE EXCEPTION 'create consent statement versions as draft before publication'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW."status" = 'published' AND OLD."status" <> 'published' THEN
        SELECT COUNT(DISTINCT "language_code") INTO translation_count
          FROM "consent_statement_translations"
         WHERE "consent_statement_version_id" = NEW."id"
           AND "language_code" IN ('th', 'en');
        IF translation_count <> 2 THEN
            RAISE EXCEPTION 'both Thai and English consent translations are required'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF OLD."status" = 'published'
       AND NOT (
           NEW."status" = 'superseded'
           AND (to_jsonb(NEW) - 'status' - 'superseded_at')
               = (to_jsonb(OLD) - 'status' - 'superseded_at')
       ) THEN
        RAISE EXCEPTION 'published consent statement versions are immutable'
            USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "consent_statement_versions_immutable"
    BEFORE INSERT OR UPDATE OR DELETE ON "consent_statement_versions"
    FOR EACH ROW EXECUTE FUNCTION protect_consent_statement_version();

CREATE FUNCTION protect_published_consent_translation() RETURNS TRIGGER AS $$
DECLARE
    version_id UUID;
BEGIN
    version_id := CASE WHEN TG_OP = 'DELETE'
        THEN OLD."consent_statement_version_id"
        ELSE NEW."consent_statement_version_id"
    END;
    IF EXISTS (
        SELECT 1
          FROM "consent_statement_versions"
         WHERE "id" = version_id
           AND "status" = 'published'
    ) THEN
        RAISE EXCEPTION 'translations of published consent statements are immutable'
            USING ERRCODE = '55000';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "consent_statement_translations_immutable"
    BEFORE INSERT OR UPDATE OR DELETE ON "consent_statement_translations"
    FOR EACH ROW EXECUTE FUNCTION protect_published_consent_translation();

-- A consent record is immutable except for withdrawal/supersession fields.
CREATE FUNCTION protect_patient_consent() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'patient consent records cannot be deleted'
            USING ERRCODE = '55000';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'withdrawal_reason' - 'withdrawn_at'
                    - 'withdrawn_by' - 'withdrawn_by_role')
       <> (to_jsonb(OLD) - 'status' - 'withdrawal_reason' - 'withdrawn_at'
                    - 'withdrawn_by' - 'withdrawn_by_role') THEN
        RAISE EXCEPTION 'patient consent records are immutable'
            USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "patient_consents_immutable"
    BEFORE UPDATE OR DELETE ON "patient_consents"
    FOR EACH ROW EXECUTE FUNCTION protect_patient_consent();

-- Audit events are append-only (BR-09). The DBML no longer defines access_logs.
CREATE FUNCTION reject_log_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION '% is append-only; % is not permitted', TG_TABLE_NAME, TG_OP
        USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only"
    BEFORE UPDATE OR DELETE ON "audit_logs"
    FOR EACH ROW EXECUTE FUNCTION reject_log_mutation();

CREATE FUNCTION reject_note_version_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'note_versions is append-only; % is not permitted', TG_OP
        USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "note_versions_append_only"
    BEFORE UPDATE OR DELETE ON "note_versions"
    FOR EACH ROW EXECUTE FUNCTION reject_note_version_mutation();
