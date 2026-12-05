CREATE INDEX "users_full_name_trgm_idx"
    ON "users" USING GIN (("first_name" || ' ' || "last_name") gin_trgm_ops);

CREATE INDEX "patients_nationality_trgm_idx"
    ON "patients" USING GIN (("nationality"::text) gin_trgm_ops);

CREATE INDEX "photo_logs_search_scope_idx"
    ON "photo_logs" ("hospital_id", "status", "deleted_at", "captured_at" DESC);
