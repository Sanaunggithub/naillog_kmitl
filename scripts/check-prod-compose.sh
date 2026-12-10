#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
compose_file="$root_dir/compose.prod.yaml"
compose_file="${COMPOSE_FILE:-$compose_file}"
env_file="${1:-$root_dir/.env.production.example}"

[[ -f "$env_file" ]] || {
  printf 'Environment file not found: %s\n' "$env_file" >&2
  exit 1
}

docker compose -f "$compose_file" --env-file "$env_file" config |
  awk '
    /^services:[[:space:]]*$/ {
      in_services = 1
      next
    }
    in_services && /^[^[:space:]]/ {
      in_services = 0
    }
    in_services && /^  [A-Za-z0-9_-]+:[[:space:]]*$/ {
      service = $0
      sub(/^  /, "", service)
      sub(/:$/, "", service)
      next
    }
    in_services && /^    ports:[[:space:]]*$/ {
      if (service != "caddy") {
        printf "ERROR: service %s has a published ports: entry\n", service > "/dev/stderr"
        failed = 1
      } else {
        caddy_ports = 1
      }
    }
    END {
      if (!caddy_ports) {
        print "ERROR: caddy must publish ports." > "/dev/stderr"
        failed = 1
      }
      if (failed) exit 1
      print "Production Compose port check passed: only caddy publishes ports."
    }
  '
