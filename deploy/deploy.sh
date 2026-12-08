#!/bin/bash
# Deploy Silica Notes to its Lightsail box.
#
#   ./deploy/deploy.sh
#
# Builds the Docker image locally, opens SSH on the box to *this machine's IP only*, ships the
# image and compose files over SSH, restarts the app, waits for it to be healthy, and closes
# SSH again (even on failure). Uses short-lived Lightsail SSH credentials: no keys are stored.
#
# Requires: docker, aws cli (credentials for the account), python3, curl.
set -euo pipefail

INSTANCE="${SILICA_INSTANCE:-cant-web-1}"
REGION="${AWS_REGION:-us-east-1}"
REMOTE_DIR=/opt/silica
cd "$(dirname "$0")/.."

echo "▸ Building image"
docker build --platform linux/amd64 -t silica-notes:latest .

TMP=$(mktemp -d)
MYIP=$(curl -fsS https://checkip.amazonaws.com | tr -d '\n')
close_ssh() {
  aws lightsail close-instance-public-ports --region "$REGION" --instance-name "$INSTANCE" \
    --port-info "fromPort=22,toPort=22,protocol=tcp,cidrs=$MYIP/32" >/dev/null 2>&1 || true
  rm -rf "$TMP"
  echo "▸ SSH closed"
}
trap close_ssh EXIT

echo "▸ Opening SSH for $MYIP"
aws lightsail open-instance-public-ports --region "$REGION" --instance-name "$INSTANCE" \
  --port-info "fromPort=22,toPort=22,protocol=tcp,cidrs=$MYIP/32" >/dev/null

aws lightsail get-instance-access-details --region "$REGION" --instance-name "$INSTANCE" \
  --protocol ssh --output json > "$TMP/access.json"
python3 - "$TMP" <<'EOF'
import json, os, sys
d = sys.argv[1]
a = json.load(open(f"{d}/access.json"))["accessDetails"]
open(f"{d}/key", "w").write(a["privateKey"]); os.chmod(f"{d}/key", 0o600)
open(f"{d}/key-cert.pub", "w").write(a["certKey"])
open(f"{d}/target", "w").write(f'{a["username"]}@{a["ipAddress"]}')
os.remove(f"{d}/access.json")
EOF
TARGET=$(cat "$TMP/target")
HOST=${TARGET#*@}

# Pin the box's host key on first use (kept in ~/.ssh/known_hosts_silica).
KNOWN=~/.ssh/known_hosts_silica
for i in $(seq 1 10); do nc -z -w 3 "$HOST" 22 2>/dev/null && break; sleep 2; done
if ! ssh-keygen -F "$HOST" -f "$KNOWN" >/dev/null 2>&1; then
  ssh-keyscan -T 10 -t ed25519 "$HOST" 2>/dev/null >> "$KNOWN"
fi
SSH=(ssh -i "$TMP/key" -o CertificateFile="$TMP/key-cert.pub" -o UserKnownHostsFile="$KNOWN"
     -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20 "$TARGET")

echo "▸ Shipping compose files"
"${SSH[@]}" "sudo mkdir -p $REMOTE_DIR && sudo chmod 700 $REMOTE_DIR"
for f in Caddyfile docker-compose.yml; do
  "${SSH[@]}" "sudo tee $REMOTE_DIR/$f >/dev/null" < "deploy/$f"
done
"${SSH[@]}" "sudo test -f $REMOTE_DIR/.env.edge" || {
  echo "✗ $REMOTE_DIR/.env.edge (ORIGIN_SECRET) is missing on the box. See deploy/README.md."; exit 1; }

echo "▸ Shipping image ($(docker image inspect silica-notes:latest --format '{{.Size}}' | awk '{printf "%d MB", $1/1e6}'))"
docker save silica-notes:latest | gzip -1 | "${SSH[@]}" "gunzip | sudo docker load -q"

echo "▸ Restarting"
"${SSH[@]}" "sudo docker compose -f $REMOTE_DIR/docker-compose.yml --project-directory $REMOTE_DIR -p silica up -d --remove-orphans && sudo docker image prune -f >/dev/null"

echo "▸ Waiting for health"
for i in $(seq 1 40); do
  if "${SSH[@]}" "curl -fsS -o /dev/null http://127.0.0.1:3000/login"; then
    echo "✓ Deployed: https://silicanotes.com"
    exit 0
  fi
  sleep 3
done
echo "✗ App did not become healthy"
"${SSH[@]}" "sudo docker compose -f $REMOTE_DIR/docker-compose.yml --project-directory $REMOTE_DIR -p silica logs --tail 40 app"
exit 1
