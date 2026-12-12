#!/bin/sh
# Runs database migrations (waiting for the DB to accept connections), then starts the
# given command (default: uvicorn, see the Dockerfile CMD).
#
# Env knobs:
#   RUN_MIGRATIONS=false   skip `alembic upgrade head`
#   DB_WAIT_RETRIES=30     attempts before giving up
#   DB_WAIT_INTERVAL=2     seconds between attempts
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  retries="${DB_WAIT_RETRIES:-30}"
  interval="${DB_WAIT_INTERVAL:-2}"
  attempt=1
  until alembic upgrade head; do
    if [ "$attempt" -ge "$retries" ]; then
      echo "entrypoint: alembic upgrade head failed after ${attempt} attempts, giving up" >&2
      exit 1
    fi
    echo "entrypoint: database not ready or migration failed (attempt ${attempt}/${retries}); retrying in ${interval}s" >&2
    attempt=$((attempt + 1))
    sleep "$interval"
  done
  echo "entrypoint: migrations applied"
fi

exec "$@"
