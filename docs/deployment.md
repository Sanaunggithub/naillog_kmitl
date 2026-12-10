# Production deployment

This guide is for a small Linux server. Use fake patient data only until HTTPS,
encryption at rest, and a PDPA review are complete.

## Requirements

- A Linux server with Docker Engine and the Docker Compose plugin.
- A domain you control, with `app`, `api`, and `files` DNS records pointing to
  the server's public IP (for example, `app.example.com`).
- An SMTP account or relay. The current backend sends SMTP without SMTP AUTH;
  use a relay that accepts mail from the server and supports your network policy.
- A firewall that allows only SSH (22), HTTP (80), and HTTPS (443). With UFW:

  ```bash
  sudo ufw default deny incoming
  sudo ufw default allow outgoing
  sudo ufw allow 22/tcp
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  sudo ufw enable
  sudo ufw status
  ```

  Set the same rules in the hosting provider's firewall. Docker-published ports
  can bypass UFW rules, so verify from outside that no other ports are reachable.

## First start

1. Clone the repository on the server and enter the project directory.
2. Create and edit the production environment file:

   ```bash
   cp .env.production.example .env.production
   openssl rand -hex 32
   chmod 600 .env.production
   ```

   Replace every `REPLACE_` value with a separately generated secret. Set
   `DOMAIN`, `SMTP_HOST`, `SMTP_PORT`, and `MAIL_FROM` to your real values.
   Set `SMTP_USER` and `SMTP_PASSWORD` to the relay credentials. For implicit
   TLS (commonly port 465), set `SMTP_SECURE=true`; otherwise keep
   `SMTP_SECURE=false` and `SMTP_REQUIRE_TLS=true` for STARTTLS. Leave both
   credentials blank only if the SMTP server is a trusted internal relay, and
   then explicitly set `ALLOW_UNAUTHENTICATED_SMTP=true`.
   Update `FRONTEND_URL`, `ADMIN_WEB_URL`, and `MINIO_PUBLIC_ENDPOINT` to use
   the same domain.
   `MINIO_ROOT_USER` must be at most 20 characters; generate it with
   `openssl rand -hex 10`. Do not commit `.env.production`.
3. Before the first build, ask the frontend team to make the build-time API
   setting work. `frontend/src/lib/api-client.ts` reads
   `NEXT_PUBLIC_API_URL` in browser code, but the current `frontend/Dockerfile`
   does not declare the build argument. In its `builder` stage, add
   `ARG NEXT_PUBLIC_API_URL` before `RUN npm run build`. Compose already passes
   `https://api.${DOMAIN}` as that argument. Do not set a public browser API URL
   to `backend:3001`; browsers cannot resolve Docker service names.
4. Validate and start the services:

   ```bash
   docker compose -f compose.prod.yaml --env-file .env.production config
   scripts/check-prod-compose.sh .env.production
   docker compose -f compose.prod.yaml --env-file .env.production up -d --build
   docker compose -f compose.prod.yaml --env-file .env.production ps
   ```

   Caddy obtains HTTPS certificates automatically when all three DNS records
   point to this server and ports 80/443 are reachable. It accepts a 30 MB
   request body so multipart overhead fits around the API's 25 MiB per-photo
   limit.
5. Create the first system administrator. The command prompts for name, email,
   and password; enter a strong password twice:

   ```bash
   docker compose -f compose.prod.yaml --env-file .env.production run --rm -it backend npm run bootstrap:admin
   ```

6. Open `https://app.<your-domain>/system-admin` and sign in. Create a hospital,
   invite its hospital administrator, then sign in as that administrator and
   create and publish the hospital's consent statement before adding patients.

> **MinIO console:** Port 9001 is not published or proxied. When needed, obtain
> the MinIO container IP on the server with
> `docker inspect "$(docker compose -f compose.prod.yaml --env-file .env.production ps -q minio)" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'`.
> From your workstation, open an SSH tunnel with
> `ssh -N -L 9001:<MINIO_CONTAINER_IP>:9001 <SERVER_USER>@<SERVER_HOST>`, then
> visit `http://localhost:9001`. Close the tunnel when finished.

## Backups

The backend writes a database and photo-storage backup every day at 02:00
Asia/Bangkok time to the Docker `backups` volume. Backups contain unencrypted
patient data; restrict host and off-site access.

Copy completed run folders to a separate machine. Install `rsync` and SSH on
the server, create a restricted SSH key for the remote backup account, and run:

```bash
export OFFSITE_HOST=backup-user@backup.example.com
export OFFSITE_PATH=/srv/naillog/backups
export OFFSITE_KEY=/root/.ssh/naillog-backup
scripts/backup-offsite.sh
```

The script reads the host path from Docker volume `naillog_backups`, uses a
local lock to prevent overlapping copies, and never deletes remote files. If
the Compose project or backup volume has a different name, set `BACKUP_VOLUME`
to the actual name shown by `docker volume ls`; confirm its path with
`docker volume inspect <volume-name>`.

Run the off-site copy at 03:00 Asia/Bangkok time (one hour after the scheduled
backup). Example crontab entry:

```cron
CRON_TZ=Asia/Bangkok
0 3 * * * OFFSITE_HOST=backup-user@backup.example.com OFFSITE_PATH=/srv/naillog/backups OFFSITE_KEY=/root/.ssh/naillog-backup /path/to/naillog/scripts/backup-offsite.sh
```

Set a weekly calendar reminder (for example, every Monday) to choose a completed
run ID from the system-admin backup history and run:

```bash
docker compose -f compose.prod.yaml --env-file .env.production exec backend npm run backup:verify -- <runId>
```

## Updates and rollback

Before updating, confirm a recent off-site copy exists. Pull the intended
release, rebuild, and recreate services:

```bash
git pull
docker compose -f compose.prod.yaml --env-file .env.production up -d --build
docker compose -f compose.prod.yaml --env-file .env.production ps
```

To roll back application images, check out the previous known-good commit and
run the same `up -d --build` command. Do not roll back database migrations
manually; take a backup first and follow the restore runbook if data recovery is
needed.

## Logs and data

Read recent service logs with:

```bash
docker compose -f compose.prod.yaml --env-file .env.production logs --tail=100 backend
docker compose -f compose.prod.yaml --env-file .env.production logs -f caddy
```

Docker named volumes hold the PostgreSQL database (`pgdata`), photos (`minio_data`),
backup runs (`backups`), and Caddy certificates/configuration (`caddy_data`,
`caddy_config`). Find the host path for a volume with
`docker volume inspect naillog_backups`. Back up these volumes before host
maintenance; off-site copies of backup runs are separate from the live volumes.

> **WARNINGS**
>
> - Never run the development seed in production.
> - Never run `docker compose down -v`: it deletes the database, photos, and
>   backups.
> - Use fake data only until HTTPS, encryption at rest, and a PDPA review are
>   complete.
