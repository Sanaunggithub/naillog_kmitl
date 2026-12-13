# Production deployment

This guide is for a small Linux server. Use fake patient data only until HTTPS,
encryption at rest, and a PDPA review are complete.

## Requirements

- A Linux server with Docker Engine and the Docker Compose plugin.
- One public address: a DNS name pointing to the server (for example
  `app.example.com`) or, without a domain, the server's IP address. The app,
  the API (`/api`) and photo files (`/<MINIO_BUCKET>`) are all served from this
  address, so the browser and the Next.js server share the same host-only login
  cookies and no other DNS records are needed.
- An SMTP account (username/password over STARTTLS or implicit TLS), or a
  trusted internal relay.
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
   `PUBLIC_HOST`, `SMTP_HOST`, `SMTP_PORT`, and `MAIL_FROM` to your real values.
   Set `SMTP_USER` and `SMTP_PASSWORD` to the relay credentials. For implicit
   TLS (commonly port 465), set `SMTP_SECURE=true`; otherwise keep
   `SMTP_SECURE=false` and `SMTP_REQUIRE_TLS=true` for STARTTLS. Leave both
   credentials blank only if the SMTP server is a trusted internal relay, and
   then explicitly set `ALLOW_UNAUTHENTICATED_SMTP=true`.
   Set `FRONTEND_URL` and `ADMIN_WEB_URL` (the `/hospital-admin` page) to the
   same address. Presigned photo URLs use `FRONTEND_URL` automatically.
   `MINIO_ROOT_USER` must be at most 20 characters; generate it with
   `openssl rand -hex 10`. Do not commit `.env.production`.
3. Validate and start the services:

   ```bash
   docker compose -f compose.prod.yaml --env-file .env.production config
   scripts/check-prod-compose.sh .env.production
   docker compose -f compose.prod.yaml --env-file .env.production up -d --build
   docker compose -f compose.prod.yaml --env-file .env.production ps
   ```

   Caddy obtains HTTPS certificates automatically when the DNS record points
   to this server and ports 80/443 are reachable. It accepts a 30 MB
   request body so multipart overhead fits around the API's 25 MiB per-photo
   limit.
4. Create the first system administrator. The command prompts for name, email,
   and password; enter a strong password twice:

   ```bash
   docker compose -f compose.prod.yaml --env-file .env.production run --rm -it backend npm run bootstrap:admin
   ```

5. Open `<FRONTEND_URL>/system-admin` and sign in. Create a hospital,
   invite its hospital administrator, then sign in as that administrator and
   create and publish the hospital's consent statement before adding patients.

> **MinIO console:** Port 9001 is not published or proxied. When needed, obtain
> the MinIO container IP on the server with
> `docker inspect "$(docker compose -f compose.prod.yaml --env-file .env.production ps -q minio)" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'`.
> From your workstation, open an SSH tunnel with
> `ssh -N -L 9001:<MINIO_CONTAINER_IP>:9001 <SERVER_USER>@<SERVER_HOST>`, then
> visit `http://localhost:9001`. Close the tunnel when finished.

## Campus or VPN-only server, or no domain yet

Let's Encrypt can only issue certificates for DNS names the internet can reach.
For a server reachable only on campus or through a VPN, or before a domain
exists:

1. Find the server's IP with `hostname -I` (the first address; `172.17.x.x`
   and `172.18.x.x` are Docker's own networks).
2. In `.env.production`, set `PUBLIC_HOST` to that IP and
   `CADDY_LOCAL_CERTS=local_certs`, then set `FRONTEND_URL` and `ADMIN_WEB_URL`
   to `https://<IP>` (plus the port, see below). Caddy then issues
   certificates from its own local certificate authority (CA).
3. If another web server on the host already uses port 80 or 443 (Docker
   reports `failed to bind host port ... address already in use`), set free
   ports such as `HTTP_PORT=8080` and `HTTPS_PORT=8443` and include the HTTPS
   port in the URLs, for example `FRONTEND_URL=https://10.20.30.40:8443`.
   Check that the campus firewall allows the chosen HTTPS port.
4. After the first start, copy Caddy's root certificate off the server:

   ```bash
   docker compose -f compose.prod.yaml --env-file .env.production exec caddy cat /data/caddy/pki/authorities/local/root.crt > naillog-root.crt
   ```

   Install `naillog-root.crt` as a trusted root on every device that uses
   Naillog (macOS: Keychain Access, System, "Always Trust"; Windows: "Trusted
   Root Certification Authorities"; iOS/Android: install the profile, then
   enable full trust). Without it, browsers show a warning. Keep this file; it
   stays valid while the `caddy_data` volume exists.

### Behind another web server

If an existing web server on the host (for example a university proxy on
ports 80/443) receives the domain and forwards it to Caddy's `HTTPS_PORT`:

- keep `PUBLIC_HOST` set to the address that proxy connects to (often the
  server IP) and keep `HTTP_PORT`/`HTTPS_PORT`;
- set `FRONTEND_URL` and `ADMIN_WEB_URL` to the domain users open;
- set `PUBLIC_URL_HOST` to that domain (host[:port] of `FRONTEND_URL`).
  Photo links are signed for it, and the proxy may forward a different host
  name, which MinIO would otherwise reject with 403.

Rebuild after changing `FRONTEND_URL`. Audit IP addresses show the proxy's
address unless it forwards the client IP and Caddy is configured to trust it.

### Moving to a domain later

When a DNS name (for example `naillog.kmitl.ac.th`) points to the server, set
`PUBLIC_HOST` to it and update `FRONTEND_URL` and `ADMIN_WEB_URL`. If the
server is reachable from the internet on ports 80/443, also set
`HTTP_PORT=80`, `HTTPS_PORT=443` and an empty `CADDY_LOCAL_CERTS` to switch to
Let's Encrypt. Then rebuild, because the frontend embeds its API address at
build time:

```bash
docker compose -f compose.prod.yaml --env-file .env.production up -d --build
```

Data, photos and accounts are unchanged. Users who signed in at the old
address sign in again at the new one.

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
