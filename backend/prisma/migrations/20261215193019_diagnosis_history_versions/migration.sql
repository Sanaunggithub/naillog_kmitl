-- Create a composite target for the tenant-scoped version foreign key.
CREATE UNIQUE INDEX "patient_diagnosis_history_hospital_id_id_key"
    ON "patient_diagnosis_history" ("hospital_id", "id");

CREATE TABLE "patient_diagnosis_history_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hospital_id" UUID NOT NULL,
    "diagnosis_record_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "diagnosis_label" VARCHAR(100) NOT NULL,
    "edited_by" UUID NOT NULL,
    "edited_by_role" VARCHAR(30) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_diagnosis_history_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "patient_diagnosis_history_versions_version_check" CHECK ("version" >= 2),
    CONSTRAINT "patient_diagnosis_history_versions_record_version_key"
        UNIQUE ("hospital_id", "diagnosis_record_id", "version")
);

ALTER TABLE "patient_diagnosis_history_versions"
    ADD CONSTRAINT "patient_diagnosis_history_versions_hospital_id_fkey"
    FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "patient_diagnosis_history_versions"
    ADD CONSTRAINT "patient_diagnosis_history_versions_record_fkey"
    FOREIGN KEY ("hospital_id", "diagnosis_record_id")
    REFERENCES "patient_diagnosis_history"("hospital_id", "id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "patient_diagnosis_history_versions"
    ADD CONSTRAINT "patient_diagnosis_history_versions_editor_fkey"
    FOREIGN KEY ("edited_by") REFERENCES "users"("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;
