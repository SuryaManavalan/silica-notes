# Deploying silicanotes.com

```
./deploy/deploy.sh
```

Builds the Docker image locally, opens SSH on the Lightsail box to your IP only, ships the image,
restarts, waits for health, and closes SSH again. Needs docker + AWS CLI credentials.

## How it's wired

```
browser ─▶ CloudFront (EXOHPIXQRC0NV, ACM cert for silicanotes.com + www)
             │  adds X-Origin-Secret header
             ▼
           origin.silicanotes.com ─▶ Lightsail cant-web-1 (1 GB, static IP 184.194.21.174)
             Caddy (Let's Encrypt, 404s anything without the secret) ─▶ app:3000 (Next standalone)
             SQLite at /data/silicanotes.db in the `silica_silicadata` Docker volume
```

- DNS: Route 53 zone `silicanotes.com` (registrar GoDaddy points at its nameservers).
- `/_next/static/*` is cached at the edge; everything else passes through uncached.
- The origin secret lives in `/opt/silica/.env.edge` on the box and in the CloudFront origin config.
  To rotate: change both.
- Backup the DB: `docker exec silica-app-1 node -e "require('better-sqlite3')('/data/silicanotes.db').backup('/data/backup.db')"`,
  or snapshot the instance in Lightsail.
- The box previously ran cantreader; its archive is in `~/archives/cantreader-2026-12-08/` and its
  stopped config remains at `/opt/cant` (cron disabled, volumes kept).
