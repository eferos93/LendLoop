#!/bin/sh
# One-shot provisioning for the LendLoop n8n instance. Runs (as the n8n-provision
# service) once the n8n server is healthy, on every `docker compose up`:
#   1. builds the credential records from env vars into a private temp file,
#   2. imports them (n8n encrypts them with N8N_ENCRYPTION_KEY),
#   3. imports the workflow JSON from ./workflows (fixed ids: re-running overwrites),
#   4. publishes the workflows; the running server activates their webhook,
#      schedule and error triggers within seconds.
# The repository's workflow files are the source of truth: edit in the UI, then
# run `npm run n8n:export` to write your changes back.
set -eu

WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT INT TERM
umask 077

echo "[provision] importing credentials"
node /provision/build-credentials.mjs > "$WORKDIR/credentials.json"
n8n import:credentials --input="$WORKDIR/credentials.json"

echo "[provision] importing workflows"
n8n import:workflow --separate --input=/workflows

# The error handler first, so the workflows that reference it find it published.
for id in lendloopErrors01 lendloopNotify01 lendloopRemind01; do
  echo "[provision] publishing $id"
  n8n publish:workflow --id="$id"
done

echo "[provision] done"
