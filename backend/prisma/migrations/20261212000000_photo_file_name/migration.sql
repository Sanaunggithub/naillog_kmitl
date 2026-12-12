-- Readable photo file name, stored with each photo (used for downloads, ZIP
-- exports and backups):
--   {HN}_{Area}-D{digit}_{Mode}_{yyyyMMdd-HHmmss Asia/Bangkok}_{id prefix}.{ext}
--   000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg
-- The application keeps it in step with the HN, area, digit and mode
-- (src/media/photo-file-name.ts). Existing photos are named here with the same
-- rules; storage keys do not change.
ALTER TABLE "photos" ADD COLUMN "file_name" VARCHAR(255);

UPDATE "photos" AS ph
SET "file_name" =
    COALESCE(NULLIF(regexp_replace(regexp_replace(p."patient_hn", '-+', '-', 'g'), '^-|-$', '', 'g'), ''), 'HN')
    || '_' ||
    CASE ph."area"
        WHEN 'left_hand' THEN 'LH'
        WHEN 'right_hand' THEN 'RH'
        WHEN 'left_foot' THEN 'LF'
        WHEN 'right_foot' THEN 'RF'
    END
    || '-D' || ph."digit"
    || '_' ||
    CASE ph."mode" WHEN 'clinical' THEN 'Clinical' WHEN 'dermoscope' THEN 'Dermoscope' END
    || '_' || to_char(ph."taken_at" AT TIME ZONE 'Asia/Bangkok', 'YYYYMMDD-HH24MISS')
    || '_' || left(replace(ph."id"::text, '-', ''), 8)
    || '.' ||
    CASE lower(COALESCE(ph."content_type", ''))
        WHEN 'image/jpeg' THEN 'jpg'
        WHEN 'image/png' THEN 'png'
        WHEN 'image/webp' THEN 'webp'
        WHEN 'image/heic' THEN 'heic'
        WHEN 'image/heif' THEN 'heif'
        ELSE COALESCE(
            substring(lower(ph."original_file_key") FROM '\.(jpe?g|png|webp|heic|heif)$'),
            'bin'
        )
    END
FROM "patients" AS p
WHERE p."hospital_id" = ph."hospital_id" AND p."id" = ph."patient_id";

ALTER TABLE "photos" ALTER COLUMN "file_name" SET NOT NULL;
