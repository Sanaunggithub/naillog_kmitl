# Naillog database ER diagram

```mermaid
erDiagram
    hospital {
        uuid id PK
        string name
        string status
        timestamptz deleted_at
    }
    consent_statement_version {
        uuid id PK
        uuid hospital_id FK
        int version_number
        string status
        uuid author_id FK
    }
    user_account {
        uuid id PK
        string first_name
        string last_name
        string national_id
        string medical_license_number
        string status
    }
    user_email {
        uuid id PK
        uuid account_id FK
        string email
        boolean is_active
    }
    system_admin {
        uuid id PK
        uuid account_id FK
        uuid user_email_id FK
        uuid granted_by FK
    }
    hospital_membership {
        uuid id PK
        uuid account_id FK
        uuid hospital_id FK
        uuid user_email_id FK
    }
    membership_role {
        uuid id PK
        uuid membership_id FK
        string role
        uuid granted_by FK
    }
    invitation {
        uuid id PK
        string email
        uuid hospital_id FK
        string roles
        uuid sender_id FK
        string token_hash
        string status
    }
    patient {
        uuid id PK
        uuid hospital_id FK
        string hn
        uuid created_by FK
        timestamptz deleted_at
    }
    patient_photo_history {
        uuid id PK
        uuid patient_id FK
        string photo_key
        uuid changed_by FK
    }
    patient_consent {
        uuid id PK
        uuid patient_id FK
        uuid hospital_id FK
        uuid statement_version_id FK
        string status
        uuid obtained_by FK
    }
    photo_log {
        uuid id PK
        uuid hospital_id FK
        uuid patient_id FK
        timestamptz captured_at
        uuid created_by FK
    }
    photo {
        uuid id PK
        uuid photo_log_id FK
        string area
        smallint digit
        string original_key
        timestamptz deleted_at
    }
    note {
        uuid id PK
        uuid photo_log_id FK
        uuid photo_id FK
        uuid author_id FK
        string text
        timestamptz deleted_at
    }
    note_version {
        uuid id PK
        uuid note_id FK
        string text
        uuid editor_id FK
        timestamptz edited_at
    }
    tag {
        uuid id PK
        uuid owner_id FK
        uuid hospital_id FK
        string name
        string colour
    }
    patient_tag {
        uuid id PK
        uuid tag_id FK
        uuid patient_id FK
    }
    user_patient_pref {
        uuid id PK
        uuid account_id FK
        uuid hospital_id FK
        uuid patient_id FK
        boolean hidden
    }
    audit_log {
        uuid id PK
        timestamptz occurred_at
        uuid user_id FK
        uuid hospital_id FK
        uuid patient_id FK
        json changes
    }
    access_log {
        uuid id PK
        timestamptz occurred_at
        uuid user_id FK
        uuid hospital_id FK
        uuid patient_id FK
    }
    backup_job {
        uuid id PK
        string type
        string status
        uuid started_by FK
        timestamptz started_at
    }

    hospital ||--o{ consent_statement_version : publishes
    user_account ||--o{ consent_statement_version : authors
    user_account ||--o{ user_email : has
    user_account ||--o| system_admin : is
    user_email ||--o{ system_admin : identifies
    user_account ||--o{ system_admin : grants
    user_account ||--o{ hospital_membership : joins
    hospital ||--o{ hospital_membership : has
    user_email ||--o{ hospital_membership : identifies
    hospital_membership ||--o{ membership_role : grants
    user_account ||--o{ membership_role : grants
    hospital o|--o{ invitation : receives
    user_account ||--o{ invitation : sends
    hospital ||--o{ patient : owns
    user_account ||--o{ patient : creates
    patient ||--o{ patient_photo_history : tracks
    user_account ||--o{ patient_photo_history : changes
    patient ||--o{ patient_consent : has
    hospital ||--o{ patient_consent : scopes
    consent_statement_version ||--o{ patient_consent : records
    user_account ||--o{ patient_consent : obtains
    hospital ||--o{ photo_log : scopes
    patient ||--o{ photo_log : has
    user_account ||--o{ photo_log : creates
    photo_log ||--o{ photo : contains
    user_account ||--o{ photo : captures
    photo_log ||--o{ note : has
    photo o|--o{ note : annotates
    user_account ||--o{ note : authors
    note ||--o{ note_version : versions
    user_account ||--o{ note_version : edits
    user_account ||--o{ tag : owns
    hospital ||--o{ tag : scopes
    tag ||--o{ patient_tag : labels
    patient ||--o{ patient_tag : tagged
    user_account ||--o{ user_patient_pref : configures
    hospital ||--o{ user_patient_pref : scopes
    patient ||--o{ user_patient_pref : hidden_for
    user_account o|--o{ audit_log : acts
    hospital o|--o{ audit_log : scopes
    patient o|--o{ audit_log : concerns
    user_account o|--o{ access_log : accesses
    hospital o|--o{ access_log : scopes
    patient o|--o{ access_log : concerns
    user_account ||--o{ backup_job : starts
```
