# Naillog database ER diagram

Generated from [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma),
which follows the professor-approved [`naillog_20261119.dbml`](./naillog_20261119.dbml).

```mermaid
erDiagram
    hospitals {
        uuid id PK
        string name_en
        string address
        string phone_number
        string status
        uuid created_by FK
        uuid deleted_by FK
        timestamptz deleted_at
    }
    consent_statement_versions {
        uuid id PK
        uuid hospital_id FK
        string version_number
        string status
        timestamptz effective_at
        uuid authored_by FK
        uuid published_by FK
        timestamptz published_at
        timestamptz superseded_at
    }
    consent_statement_translations {
        uuid id PK
        uuid consent_statement_version_id FK
        string language_code
        text statement_text
    }
    users {
        uuid id PK
        string first_name
        string last_name
        string identity_document_number_hash
        string medical_license_number
        string status
        uuid disabled_by FK
    }
    user_email_addresses {
        uuid id PK
        uuid user_id FK
        citext email
        timestamptz verified_at
        boolean is_user_active
    }
    email_change_requests {
        uuid id PK
        uuid user_id FK
        uuid membership_id FK
        uuid system_admin_grant_id FK
        citext new_email
        string token_hash
        uuid requested_by FK
    }
    system_admin_grants {
        uuid id PK
        uuid user_id FK
        uuid email_address_id FK
        uuid granted_by FK
        uuid revoked_by FK
        timestamptz revoked_at
    }
    hospital_memberships {
        uuid id PK
        uuid user_id FK
        uuid hospital_id FK
        uuid email_address_id FK
        string status
    }
    membership_roles {
        uuid id PK
        uuid membership_id FK
        string role
        uuid granted_by FK
        uuid revoked_by FK
        timestamptz revoked_at
    }
    invitations {
        uuid id PK
        uuid hospital_id FK
        citext email
        uuid sender_user_id FK
        string token_hash
        string status
        uuid accepted_by FK
        uuid revoked_by FK
    }
    invitation_roles {
        uuid id PK
        uuid invitation_id FK
        string role
    }
    user_sessions {
        uuid id PK
        uuid user_id FK
        string interface
        uuid current_hospital_id FK
        string current_role
        inet ip_address
        timestamptz expires_at
        timestamptz revoked_at
    }
    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        string token_hash
        citext sent_to
        timestamptz expires_at
        timestamptz used_at
    }
    login_attempts {
        bigint id PK
        uuid user_id FK
        string identifier_hash
        boolean succeeded
        timestamptz attempted_at
    }
    two_step_recovery_codes {
        uuid id PK
        uuid user_id FK
        string code_hash
        timestamptz used_at
    }
    user_hospital_preferences {
        uuid id PK
        uuid user_id FK
        uuid hospital_id FK
        string language
        string default_imaging_mode
        string gallery_sort_order
        jsonb notification_settings
    }
    user_tags {
        uuid id PK
        uuid user_id FK
        uuid hospital_id FK
        string tag_name
        string color
    }
    user_tag_assignments {
        uuid tag_id PK, FK
        uuid patient_id PK, FK
        uuid user_id FK
        uuid hospital_id FK
        timestamptz assigned_at
    }
    user_hidden_patients {
        uuid user_id PK, FK
        uuid patient_id PK, FK
        uuid hospital_id FK
        timestamptz hidden_at
    }
    user_notifications {
        uuid id PK
        uuid user_id FK
        uuid hospital_id FK
        string type
        jsonb payload
        timestamptz read_at
    }
    patients {
        uuid id PK
        uuid hospital_id FK
        string patient_hn
        string first_name
        string last_name
        date date_of_birth
        citext email
        string status
        uuid created_by FK
        uuid deleted_by FK
        timestamptz deleted_at
    }
    patient_photos {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        string file_key
        boolean is_current
        uuid uploaded_by FK
        timestamptz deleted_at
    }
    patient_diagnosis_history {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        string diagnosis_label
        uuid created_by FK
        timestamptz ended_at
        uuid superseded_by FK
    }
    patient_consents {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        uuid consent_statement_version_id FK
        string language_code
        string status
        string signature_file_key
        uuid obtained_by FK
        uuid withdrawn_by FK
    }
    photo_logs {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        timestamptz captured_at
        uuid captured_by FK
        string status
        uuid client_session_id
    }
    photos {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        uuid photo_log_id FK
        string area
        smallint digit
        string mode
        uuid captured_by FK
        string original_file_key
        string file_name
        string status
    }
    notes {
        uuid id PK
        uuid hospital_id FK
        uuid photo_log_id FK
        uuid photo_id FK
        uuid author_id FK
        string current_text
        string status
    }
    note_versions {
        uuid id PK
        uuid note_id FK
        int version_number
        text text_content
        uuid edited_by FK
    }
    audit_logs {
        bigint id PK
        timestamptz occurred_at
        uuid user_id
        string role_at_time
        uuid hospital_id
        uuid session_id
        string action
        uuid patient_id
        jsonb changes
    }
    backup_runs {
        uuid id PK
        string backup_type
        string trigger_type
        string retention_class
        string status
        uuid started_by FK
        timestamptz started_at
    }
    backup_artifacts {
        uuid id PK
        uuid backup_run_id FK
        string component
        string status
        string storage_location
    }
    backup_retention_policies {
        uuid id PK
        string retention_class
        int keep_count
        uuid updated_by FK
    }
    backup_notifications {
        uuid id PK
        uuid backup_run_id FK
        uuid recipient_user_id FK
        citext recipient_email
        string status
    }

    users ||--o{ user_email_addresses : has
    users ||--o{ users : disables
    users ||--o{ hospital_memberships : joins
    hospitals ||--o{ hospital_memberships : has
    user_email_addresses ||--o{ hospital_memberships : identifies
    hospital_memberships ||--o{ membership_roles : grants
    users ||--o{ membership_roles : grants_or_revokes
    users ||--o{ system_admin_grants : receives_or_grants
    user_email_addresses ||--o{ system_admin_grants : identifies
    users ||--o{ email_change_requests : requests
    hospital_memberships o|--o{ email_change_requests : changes_email
    system_admin_grants o|--o{ email_change_requests : changes_email
    hospitals ||--o{ consent_statement_versions : publishes
    users ||--o{ consent_statement_versions : authors_or_publishes
    consent_statement_versions ||--o{ consent_statement_translations : translates
    hospitals o|--o{ invitations : scopes
    users ||--o{ invitations : sends_or_accepts
    invitations ||--o{ invitation_roles : grants
    users ||--o{ user_sessions : opens
    hospital_memberships o|--o{ user_sessions : selects
    users ||--o{ password_reset_tokens : resets
    users o|--o{ login_attempts : attempts
    users ||--o{ two_step_recovery_codes : receives
    hospital_memberships ||--o{ user_hospital_preferences : configures
    hospital_memberships ||--o{ user_tags : owns
    user_tags ||--o{ user_tag_assignments : labels
    patients ||--o{ user_tag_assignments : receives
    hospital_memberships ||--o{ user_hidden_patients : hides
    patients ||--o{ user_hidden_patients : hidden_for
    users ||--o{ user_notifications : receives
    hospitals o|--o{ user_notifications : relates_to
    hospitals ||--o{ patients : owns
    users ||--o{ patients : creates_or_deletes
    patients ||--o{ patient_photos : has
    users ||--o{ patient_photos : uploads_or_deletes
    patients ||--o{ patient_diagnosis_history : records
    users ||--o{ patient_diagnosis_history : creates
    patients ||--o{ patient_consents : has
    consent_statement_versions ||--o{ patient_consents : records
    users ||--o{ patient_consents : obtains_or_withdraws
    patients ||--o{ photo_logs : has
    users ||--o{ photo_logs : captures_or_deletes
    photo_logs ||--o{ photos : contains
    users ||--o{ photos : captures_or_deletes
    photo_logs ||--o{ notes : has
    photos o|--o{ notes : annotates
    users ||--o{ notes : authors_or_deletes
    notes ||--o{ note_versions : versions
    users ||--o{ note_versions : edits
    users o|--o{ backup_runs : starts
    backup_runs ||--o{ backup_artifacts : contains
    users ||--o{ backup_retention_policies : updates
    backup_runs ||--o{ backup_notifications : notifies
    users o|--o{ backup_notifications : receives
```

`audit_logs` intentionally has no foreign keys so audit history survives
deletion of the referenced records. The DBML does not define a separate
`access_logs` table.
