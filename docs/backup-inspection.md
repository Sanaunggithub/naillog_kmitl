# Inspecting backups (local development)

How to find and view the backups that the backend creates when you run Naillog
with Docker Compose. To restore a backup in a real environment, follow the
[restore runbook](backup-restore.md) instead.

> **Backups contain unencrypted patient data.** Keep everything you extract
> (SQL files, scratch databases, copied photos) inside the git-ignored
> `backups/` folder, never commit or share it, and delete it when you are done.
> Do not move the folder into a cloud-synced location (iCloud, Google Drive,
> Dropbox).

## Where backups are stored

The backend writes backups to `/backups` inside its container. In
`compose.yaml` that path is bind-mounted to the host folder `./backups` in the
repository root, so backups:

- appear as normal files you can open in Finder or VS Code;
- survive `docker compose down -v`, which deletes Docker volumes but not this
  folder.

To store them somewhere else, such as an external drive, set
`BACKUP_HOST_DIR` in `.env` and recreate the backend container:

```bash
docker compose up -d --no-deps backend
```

This folder is still on your own computer. It protects backups from Docker
volume removal, but not from losing the machine. Production copies backups to
a separate server with `scripts/backup-offsite.sh`; see
[deployment.md](deployment.md#backups).

## Folder layout

Each completed backup run gets a folder named after its run ID, the same ID
shown on the system-admin **Backups** page:

```text
backups/
├── <run-id>/
│   ├── database.dump    PostgreSQL dump of the whole database (pg_dump -Fc)
│   ├── manifest.json    every file with its size and SHA-256 checksum
│   └── objects/         copy of the MinIO photo bucket, same key paths
├── .incomplete/<run-id>/  runs where only some parts succeeded
└── .tmp/                  work area while a backup is running
```

Open the folder from the repository root:

```bash
open backups
```

In the commands below, replace `<run-id>` with a folder name, for example
`b56f4669-3d18-4c85-b77e-24cc197dfc7d`. Run all commands from the repository
root with the Compose stack running.

## Check a backup in the app

On **System admin → Backups**, click **Details** on a run to see whether the
database and photo-storage parts completed, with their sizes and checksums.
This tells you the backup ran. It does not prove the backup can be restored;
for that, use the verifier below.

## Verify a backup

```bash
docker compose exec backend npm run backup:verify -- <run-id>
```

The verifier:

1. checks `database.dump` and every photo against the checksums in
   `manifest.json`;
2. restores the dump into a temporary database named
   `naillog_restore_check_*`;
3. prints the number of `patients`, `photos` and `audit_logs` rows;
4. deletes the temporary database.

A non-zero exit code means the backup failed a check.

## View photos

`objects/` mirrors the bucket's key paths. Images open directly in Preview or
VS Code, for example:

```text
backups/<run-id>/objects/seed/hospitals/<hospital-id>/patients/<patient-id>/consent-signature.png
```

## View the manifest

`manifest.json` is plain JSON:

```bash
python3 -m json.tool backups/<run-id>/manifest.json
```

## View the database dump

`database.dump` uses PostgreSQL's custom archive format, so a text editor
cannot read it. Use the PostgreSQL 16 tools inside the containers. A
`pg_restore` installed on your computer may be an older version that cannot
read the file.

### List the tables in the dump

This is read-only:

```bash
docker compose exec backend pg_restore --list /backups/<run-id>/database.dump
```

### Convert the dump to a readable SQL file

```bash
docker compose exec backend pg_restore \
  --file /backups/<run-id>/database.sql \
  /backups/<run-id>/database.dump
```

Open `backups/<run-id>/database.sql` in VS Code. Each table's rows are in a
`COPY … FROM stdin` block. Delete the file when you are done.

### Browse it as a database

Restore the dump into a separate scratch database. **Never restore into the
main `naillog` database**: it would mix or overwrite your development data.

```bash
# 1. Create an empty scratch database.
docker compose exec db createdb -U naillog naillog_backup_view

# 2. Restore the dump into it. /backups is mounted only in the backend container.
docker compose exec backend sh -c 'pg_restore --no-owner --no-acl \
  --dbname="postgresql://naillog:naillog@db:5432/naillog_backup_view" \
  /backups/<run-id>/database.dump'

# 3. Query it.
docker compose exec db psql -U naillog -d naillog_backup_view \
  -c 'select count(*) from patients;'
```

You can also connect a GUI client such as TablePlus, DBeaver or pgAdmin:

| Setting  | Value                 |
|----------|-----------------------|
| Host     | `localhost`           |
| Port     | `5434`                |
| User     | `naillog`             |
| Password | `naillog`             |
| Database | `naillog_backup_view` |

These are the development defaults from `compose.yaml`. If you changed
`POSTGRES_USER`, `POSTGRES_PASSWORD` or `DB_HOST_PORT` in `.env`, use your
values instead.

Delete the scratch database when you are finished:

```bash
docker compose exec db dropdb -U naillog naillog_backup_view
```
