#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

set -- --env-file /dev/null -f compose.yaml
if [ -n "${VELOCE_DOMAIN:-}" ]; then
  case "$VELOCE_DOMAIN" in
    *[!A-Za-z0-9.-]* | .* | *. | *..* | -* | *-)
      echo 'VELOCE_DOMAIN must be a hostname, e.g. race.example.com' >&2
      exit 1
      ;;
  esac
  set -- "$@" -f deploy/https.yaml
fi

exec docker compose "$@" up -d --build --wait
