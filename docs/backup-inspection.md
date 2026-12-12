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

Each completed backup run gets a folder named after the time it started
(Asia/Bangkok) and the first 8 characters of its run ID, for example
`2026-12-12_21-28-36_b56f4669`. Folders therefore sort by date, and the short
ID links the folder to its run on the system-admin **Backups** page, where
**Details** shows the folder name. Backups made before this naming change keep
their old folder name, the full run ID (for example
`b56f4669-3d18-4c85-b77e-24cc197dfc7d`); the app, the verifier, retention and
the off-site copy handle both.

```text
backups/
├── 2026-12-12_21-28-36_b56f4669/
│   ├── naillog-db_2026-12-12_21-28-36_b56f4669.dump
│   │                    PostgreSQL dump of the whole database (pg_dump -Fc),
│   │                    named after its folder (older backups: database.dump)
│   ├── manifest.json    every file with its size and SHA-256 checksum
│   └── objects/         every photo and file, by hospital and HN, readable names
├── .incomplete/<folder>/   runs where only some parts succeeded
└── .tmp/                  work area while a backup is running
```

Open the folder from the repository root:

```bash
open backups
```

In the commands below, replace `<folder>` with a backup folder name, for
example `2026-12-12_21-28-36_b56f4669`, and `<run-id>` with the full run ID
from the Backups page, for example `b56f4669-3d18-4c85-b77e-24cc197dfc7d`. Run
all commands from the repository root with the Compose stack running.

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

1. checks the database dump and every photo against the checksums in
   `manifest.json`;
2. restores the dump into a temporary database named
   `naillog_restore_check_*`;
3. prints the number of `patients`, `photos` and `audit_logs` rows;
4. deletes the temporary database.

A non-zero exit code means the backup failed a check.

## View photos

Open `objects/`. Every stored file is listed by hospital and HN, and named
readable part first, short unique id last: the HN, hand or foot and digit,
mode and the time it was taken (Asia/Bangkok), like photo downloads in the app:

```text
backups/<folder>/objects/
├── Naillog-Hospital-A/
│   ├── 000001-69/
│   │   ├── 000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg
│   │   ├── 000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3_thumbnail.jpg
│   │   ├── 000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3_display.jpg
│   │   ├── 000001-69_consent-signature_20261212-150000_9d4d3658.png
│   │   ├── 000001-69_profile_20261212-150500_2b7c0e11.jpg
│   │   └── deleted/       soft-deleted photos and profile photos
│   └── 000002-69_deleted/ a soft-deleted patient
└── _other/                files of no known patient, e.g. consent-signature_3f2a1b9c.png
```

- LH/RH/LF/RF = left/right hand/foot; D1–D5, where D1 is the thumb or big toe.
- The last 8 characters are the start of the photo's ID, so repeat photos of
  the same digit never share a name.
- Two hospitals with the same name, or two patients with the same HN, get the
  start of their ID added to the folder name, so records are never mixed.
- A stored file that no record points to stays in its patient's folder as
  `<HN>_<name or "file">_<8 characters>`.
- Photos use the name stored with each photo (`photos.file_name`), the same
  name as downloads and ZIP exports; thumbnails and display copies add
  `_thumbnail`/`_display`. Folder names use the hospital name and HN at backup
  time.

`manifest.json` records each file's storage key next to its readable path
(`"key"` and `"file"`), and restores put every file back under its key (see
the restore runbook). Treat backups as read-only: the verifier reports a
changed or extra file. Finder's `.DS_Store` files are ignored.

If the database cannot be read for names, the backup still completes and
files keep their storage paths (`hospitals/<id>/patients/<id>/…`); the backend
logs a warning. Backups made before this change also use storage paths.

## View the manifest

`manifest.json` is plain JSON:

```bash
python3 -m json.tool backups/<folder>/manifest.json
```

## View the database dump

The dump file, `<dump-file>` below, is named after its folder, for example
`naillog-db_2026-12-12_21-28-36_b56f4669.dump`; backups made before this
naming change use `database.dump`. `manifest.json` records the name under
`database.file`. It uses PostgreSQL's custom archive format, so a text editor
cannot read it. Use the PostgreSQL 16 tools inside the containers. A
`pg_restore` installed on your computer may be an older version that cannot
read the file.

### List the tables in the dump

This is read-only:

```bash
docker compose exec backend pg_restore --list /backups/<folder>/<dump-file>
```

### Convert the dump to a readable SQL file

```bash
docker compose exec backend pg_restore \
  --file /backups/<folder>/database.sql \
  /backups/<folder>/<dump-file>
```

Open `backups/<folder>/database.sql` in VS Code. Each table's rows are in a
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
  /backups/<folder>/<dump-file>'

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
