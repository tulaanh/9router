#!/bin/sh
set -e

if [ -n "$BACKUP_GIST_ID" ] && [ -n "$BACKUP_GITHUB_TOKEN" ]; then
  node /app/backup-sync.mjs restore || true

  BACKUP_INTERVAL="${BACKUP_INTERVAL_SEC:-300}"

  /entrypoint.sh "$@" &
  CHILD_PID=$!

  (
    while kill -0 "$CHILD_PID" 2>/dev/null; do
      sleep "$BACKUP_INTERVAL"
      if kill -0 "$CHILD_PID" 2>/dev/null; then
        node /app/backup-sync.mjs backup || true
      fi
    done
  ) &
  SYNC_PID=$!

  shutdown() {
    echo "[render-entrypoint] Caught signal, shutting down 9Router..."
    kill -TERM "$CHILD_PID" 2>/dev/null || true
    wait "$CHILD_PID" 2>/dev/null || true
    kill "$SYNC_PID" 2>/dev/null || true
    echo "[render-entrypoint] Running final backup..."
    node /app/backup-sync.mjs backup || true
    exit 0
  }

  trap shutdown TERM INT
  wait "$CHILD_PID"
  EXIT_CODE=$?
  kill "$SYNC_PID" 2>/dev/null || true
  node /app/backup-sync.mjs backup || true
  exit "$EXIT_CODE"
else
  exec /entrypoint.sh "$@"
fi
