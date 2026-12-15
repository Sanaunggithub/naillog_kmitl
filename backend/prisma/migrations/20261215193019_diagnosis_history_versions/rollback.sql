DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "patient_diagnosis_history_versions") THEN
        RAISE EXCEPTION 'Cannot roll back diagnosis versions while version rows exist';
    END IF;
END $$;

DROP TABLE "patient_diagnosis_history_versions";
DROP INDEX "patient_diagnosis_history_hospital_id_id_key";
