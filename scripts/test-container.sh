#!/bin/sh
set -eu

# Use the image ID and a fresh memory-backed mount. No Compose data or
# host ports are needed for this check.
image=$(docker build --quiet .)
container=$(docker run --detach --rm --network none \
  --tmpfs /app/data:rw,uid=1000,gid=1000,mode=0700 \
  --health-interval=2s "$image")
trap 'docker stop "$container" >/dev/null' EXIT

for attempt in 1 2 3 4 5 6 7 8 9 10; do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$container")
  if [ "$status" = healthy ]; then
    docker exec -i "$container" node < scripts/check-runtime.cjs
    exit 0
  fi
  sleep 1
done
echo "Container did not become healthy" >&2
exit 1
