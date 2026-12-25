#!/usr/bin/env bash
# Smoke test a deployed stack: health, readiness, auth, and (with an API key) the main flow: import a small sales sheet
# twice, create a listing with a photo, read it, check its estimate, publish it and open its public page. Use a key
# made for this test, so its listings and sales stay apart. With no ANTHROPIC_API_KEY the rules read the listing.
# Usage: scripts/smoke.sh <base-url> [api-key]
set -euo pipefail
BASE="${1:?usage: smoke.sh <base-url> [api-key]}"
KEY="${2:-}"
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

[ "$(status "$BASE/healthz")" = 200 ] || fail "healthz"
[ "$(status "$BASE/readyz")" = 200 ] || fail "readyz"
[ "$(status "$BASE/v1/listings")" = 401 ] || fail "listings were shown without a key"
[ "$(status "$BASE/v1/public/listings/not-a-real-listing")" = 404 ] || fail "an unknown public listing was found"

if [ -n "$KEY" ]; then
  AUTH=(-H "authorization: Bearer $KEY")
  JSON=(-H "content-type: application/json")
  CSV="Stock No,Type,Make,Model,Year,Hours,Sold Price (INR)
SMK-1,Backhoe Loader,JCB,3DX,2019,6000,18 lakh
SMK-2,Backhoe Loader,JCB,3DX,2019,6000,20 lakh
SMK-3,Backhoe Loader,JCB,3DX,2019,6000,22 lakh"
  curl -sf "$BASE/v1/comps" "${AUTH[@]}" -H 'content-type: text/csv' --data-binary "$CSV" | grep -q '"added":3' || fail "comps import"
  curl -sf "$BASE/v1/comps" "${AUTH[@]}" -H 'content-type: text/csv' --data-binary "$CSV" | grep -q '"duplicates":3' || fail "comps were imported twice"

  MADE=$(curl -sf "$BASE/v1/listings" "${AUTH[@]}" "${JSON[@]}" -d '{"specText":"JCB 3DX backhoe loader, 2019 model, 6,000 hrs, Pune. Good condition."}') || fail "create"
  ID=$(echo "$MADE" | sed -E 's/.*"listing":\{"id":([0-9]+).*/\1/')
  PNG="$(mktemp)"; trap 'rm -f "$PNG"' EXIT
  printf '\x89PNG\r\n\x1a\nsmoke' > "$PNG"
  [ "$(status -X PUT "$BASE/v1/listings/$ID/photos" "${AUTH[@]}" -H 'content-type: image/png' --data-binary "@$PNG")" = 201 ] || fail "photo"
  [ "$(status -X POST "$BASE/v1/listings/$ID/extract" "${AUTH[@]}")" = 202 ] || fail "extract"
  for _ in $(seq 1 60); do
    curl -sf "$BASE/v1/listings/$ID" "${AUTH[@]}" | grep -q '"status":"ready"' && break
    sleep 1
  done
  READ=$(curl -sf "$BASE/v1/listings/$ID" "${AUTH[@]}")
  echo "$READ" | grep -q '"status":"ready"' || fail "the listing was not read: $READ"
  echo "$READ" | grep -q '"midPaise":200000000' || fail "the estimate is not 20 lakh: $READ"
  PUB=$(curl -sf "$BASE/v1/listings/$ID/publish" "${AUTH[@]}" "${JSON[@]}" -d '{"pricePaise":195000000}') || fail "publish"
  SLUG=$(echo "$PUB" | sed -E 's/.*"slug":"([a-z0-9-]+)".*/\1/')
  [ "$(status -X POST "$BASE/v1/listings/$ID/publish" "${AUTH[@]}" "${JSON[@]}" -d '{"pricePaise":195000000}')" = 409 ] || fail "published twice"
  curl -sf "$BASE/v1/public/listings/$SLUG" | grep -q '"verdict":"within"' || fail "the public page"
  [ "$(status "$BASE/v1/public/listings/$SLUG/photos/1")" = 200 ] || fail "the public photo"
fi
echo "smoke ok: $BASE"
