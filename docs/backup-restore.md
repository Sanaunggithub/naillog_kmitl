# Backup restore runbook (FR-SAB-05)

Restores are performed by the hosting team, not through the web interface.
Backups contain unencrypted patient data. Restrict access to the backup volume,
staging directories, database, bucket, logs, and off-host copies. Only restore
trusted backups: PostgreSQL archives can execute SQL during restoration.

## Request and approval

Send a written restore request through the organization's approved incident
or service-request channel. Include the requester and approver, reason,
incident reference, requested backup run ID and timestamp, target environment,
expected data-loss window, required downtime, and desired completion time.
Do not include patient details. Obtain authorization from the responsible
system owner before proceeding; record the approval, actions, verification
results, and completion time in that channel.

## Before a disaster

- Copy completed backup folders and their run/artifact metadata to protected,
  independent off-host storage. Record the `photo_storage` artifact's SHA-256
  checksum of `manifest.json` in a separately protected, trusted location.
- Regularly run the verification command from `backend/` with `DATABASE_URL`
  pointing to the database containing the backup history and `BACKUP_DIR` to
  the backup directory:

  ```sh
  npm run backup:verify -- <run-id>
  ```

  It validates database, manifest, and object checksums, creates a uniquely
  named `naillog_restore_check_*` database, restores into it with
  `pg_restore`, prints the `patients`, `photos`, and `audit_logs` counts, and
  drops the temporary database. The database account needs permission to
  create and drop databases; the PostgreSQL client must match the server
  version. The command exits nonzero on errors. If the process or host is
  forcibly terminated, an operator must check for and remove any orphaned
  `naillog_restore_check_*` database **only after verifying its owner and
  purpose**.

- Backups created before individual SHA-256 object and database entries were
  added to the manifest cannot pass this verifier. Do not treat their ETags as
  SHA-256 checksums; take a new backup and retain the old one according to the
  incident policy.
- The database dump and object copy are taken separately, not as one atomic
  snapshot. A successful verification does not guarantee that the dump and
  bucket represent the same instant or that every database reference has a
  corresponding object. Investigate discrepancies before accepting a restore.

## Restore procedure

1. Select the approved completed run and retrieve its complete folder,
   including the database dump (`naillog-db_<folder>.dump`; `database.dump`
   in backups made before the naming change), `manifest.json`, and `objects/`.
   Compare
   `sha256sum manifest.json` with the separately trusted manifest checksum.
   If it differs or is unavailable, stop and investigate; the checksums in an
   untrusted manifest do not prove authenticity.
2. Verify the local database dump and **every** object against the manifest.
   Run the following from the selected backup directory; it rejects unsafe
   paths, missing checksums, incomplete manifests, size differences, and
   checksum mismatches. Stop on any error.

   ```sh
   node <<'NODE'
   const fs = require('node:fs');
   const fsp = require('node:fs/promises');
   const path = require('node:path');
   const crypto = require('node:crypto');
   async function check(root, name, size, expected) {
     if (typeof name !== 'string' || !name || path.isAbsolute(name) ||
         name.includes('\\') || name.split('/').some(x => !x || x === '.' || x === '..') ||
         typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))
       throw new Error('Invalid manifest entry');
     const file = await fsp.realpath(path.join(root, name));
     const rel = path.relative(root, file);
     if (file !== path.join(root, name) || !rel || rel === '..' ||
         rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
       throw new Error('Path escapes backup directory');
     if (BigInt((await fsp.stat(file)).size) !== BigInt(size))
       throw new Error('Size mismatch');
     const hash = crypto.createHash('sha256');
     for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
     if (hash.digest('hex') !== expected) throw new Error('Checksum mismatch');
   }
   async function main() {
     const root = await fsp.realpath('.');
     const m = JSON.parse(await fsp.readFile(path.join(root, 'manifest.json'), 'utf8'));
     if (!Array.isArray(m.objects) || m.failedCount !== 0 ||
         m.listingFailed !== false || m.copiedCount !== m.objects.length ||
         typeof m.database?.file !== 'string' ||
         !/^(database|naillog-db_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[0-9a-f]{8})\.dump$/.test(m.database.file))
       throw new Error('Incomplete manifest');
     await check(root, m.database.file, m.database.sizeBytes, m.database.sha256);
     const objects = await fsp.realpath(path.join(root, 'objects'));
     const rel = path.relative(root, objects);
     if (objects !== path.join(root, 'objects') || !rel || rel === '..' ||
         rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
       throw new Error('Invalid objects directory');
     // Files are at their readable `file` path (older backups: the key). With
     // BY_KEY=1, objects/ is a bucket download laid out by storage key.
     const names = new Set(), keys = new Set();
     for (const o of m.objects) {
       const name = process.env.BY_KEY ? o.key : (o.file ?? o.key);
       if (o.status !== 'completed' || keys.has(o.key) || names.has(name))
         throw new Error('Invalid object');
       keys.add(o.key);
       names.add(name);
       await check(objects, name, o.sizeBytes, o.sha256);
     }
     async function inventory(dir, prefix = '') {
       for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
         if (entry.name === '.DS_Store' || entry.name.startsWith('._')) continue;
         const name = prefix ? prefix + '/' + entry.name : entry.name;
         if (entry.isDirectory()) await inventory(path.join(dir, entry.name), name);
         else if (!entry.isFile() || !names.has(name)) throw new Error('Unexpected object');
       }
     }
     await inventory(objects);
     console.log('All manifest checksums verified.');
   }
   main().catch(e => { console.error('Verification failed:', e.message); process.exitCode = 1; });
   NODE
   ```

3. Stop the backend and all other writers. For the standard Compose
   deployment, from the repository root:

   ```sh
   docker compose stop backend
   ```

   Confirm it and any workers or other database/bucket writers are stopped.
   Do not restart them until verification is complete.
4. Have the database administrator create a **new, empty** destination
   database on the approved server (for example with
   `createdb --template=template0 <approved-new-database>`). Do not drop,
   overwrite, or use the development or test databases. Set `PGHOST`,
   `PGPORT`, `PGUSER`, and `PGDATABASE` to the approved destination using the
   organization's credential mechanism. Verify the destination identity and
   that it has no application tables, then, from the backup folder:

   ```sh
   DUMP_FILE="$(node -p "require('./manifest.json').database.file")"
   pg_restore --exit-on-error --no-owner --no-acl --dbname="$PGDATABASE" "$DUMP_FILE"
   ```

   Stop on any restore error. Review the restored table counts and application
   schema before proceeding.
5. Restore the objects to a **new empty bucket** on the approved MinIO
   deployment. Files in `objects/` have readable names (hospital, HN, digit,
   time); `manifest.json` gives each file's storage `key`. First rebuild the
   bucket layout in a new protected staging directory next to the backup
   folder (hard links, so no copy on the same disk), then upload it. For
   example, with a preconfigured `mc` alias and approved target bucket, from
   the backup folder:

   ```sh
   STAGE="$(mktemp -d "$PWD/../bucket-layout.XXXXXX")"
   node - "$STAGE" <<'NODE'
   const fs = require('node:fs');
   const path = require('node:path');
   const stage = path.resolve(process.argv[2]);
   for (const o of JSON.parse(fs.readFileSync('manifest.json', 'utf8')).objects) {
     const target = path.resolve(stage, o.key);
     if (!target.startsWith(stage + path.sep)) throw new Error('Unsafe key');
     fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
     const source = path.join('objects', o.file ?? o.key);
     try { fs.linkSync(source, target); } catch { fs.copyFileSync(source, target); }
   }
   console.log('Bucket layout ready.');
   NODE
   mc cp --recursive "$STAGE"/ <alias>/<empty-bucket>/
   ```

   Delete `$STAGE` afterwards. Verify all remote object bytes against
   `manifest.json`: download the target bucket into a separate protected empty
   staging directory's `objects/`, copy the same verified `manifest.json` and
   database dump there, and rerun step 2 from that directory as
   `BY_KEY=1 node <<'NODE' …`. Do not switch to a bucket with missing, extra,
   or mismatched objects. Check database-to-object references with the
   application's storage verification procedure.
6. Configure the backend to use the restored database and bucket, verify the
   intended endpoints and credentials, then start the backend:

   ```sh
   docker compose up -d backend
   ```

   Check health, expected table counts, representative authorized application
   access, and logs. Have the system owner accept the result and document the
   actual recovery point and any discrepancies. Remove temporary staging
   copies according to the organization's patient-data handling policy.
