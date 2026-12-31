#!/usr/bin/env bash
# Promote one immutable image; restore the previous one if it does not prove itself.
set -euo pipefail
: "${IMAGE:?provide an immutable image reference (name@sha256:...)}"
: "${RELEASE_DIR:?private path on release host}"
: "${RELEASE:?commit identifier expected from /health}"
PROJECT=${PROJECT:-umbra}
mkdir -p "$RELEASE_DIR"
ENV_FILE="$RELEASE_DIR/.env"
previous=$(cat "$RELEASE_DIR/active" 2>/dev/null || true)
dc() { docker compose --env-file "$ENV_FILE" -p "$PROJECT" "$@"; }
launch() { # image release
  IMAGE="$1" RELEASE="$2" dc up -d --no-build --wait --wait-timeout ${WAIT:-150} || return 1
  local seen
  seen=$(curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8080/health) || return 1
  case "$seen" in *"\"release\":\"$2\""*) ;; *) echo "unexpected release: $seen"; return 1 ;; esac
  BASE_URL=http://127.0.0.1:8080 node --env-file="$ENV_FILE" scripts/rehearsal.cjs || return 1
}
[[ "$IMAGE" == *@sha256:* ]] || { echo "IMAGE must be pinned by digest"; exit 1; }
docker pull "$IMAGE"
if [ -n "$previous" ]; then
  dc exec -T db pg_dump -U sky -Fc sky > "$RELEASE_DIR/before-$RELEASE.dump"
fi
if launch "$IMAGE" "$RELEASE"; then
  printf '%s %s\n' "$IMAGE" "$RELEASE" > "$RELEASE_DIR/active"
  echo "released $RELEASE"
else
  echo "release $RELEASE failed; restoring ${previous:-nothing}"
  # Migrations only add, so the previous image runs on the newer schema.
  if [ -n "$previous" ]; then launch ${previous}; fi
  exit 1
fi
