# Listing Lift

Turn a used-machinery dealer's notes and photos into a listing a buyer can trust, with a price from the dealer's own sales. Paste what you would tell a buyer ("JCB 3DX Super, 2019 model, 6,450 hrs, Pune, new rear tyres, small leak at the boom") and add up to six photos. Claude reads the photos and notes into make, model, year, hours, condition, good points and known issues. The listing is priced against comparable sales, each adjusted to this machine's year and hours. The dealer fixes anything that was misread, sets the asking price and publishes a public page. Built for Indian dealers of backhoes, excavators and tractors, whose listings today are a WhatsApp photo and a phone number.

![listing-lift demo](docs/demo.gif)

## Features

- **Upload:** notes up to 5,000 characters and up to 6 JPEG, PNG or WebP photos of 5 MB each. The type is read from each file's first bytes, not from what the client claims. The same photo twice is kept once.
- **Reading:** a worker reads each listing. Claude (vision, structured output checked against a schema) gets every photo and the notes, which it treats as data, never as instructions. It is told to give null rather than guess a year or hours. A failed call is retried with backoff; after the last attempt, or with no `ANTHROPIC_API_KEY`, rules read the notes instead (make, model, year, hours, city, condition, good points, issues) and the page says the photos were not read.
- **Comps:** import a CSV of past sales with header aliases (Stock No, Type, Make, Model, Year, Hours, Sold Price, City, Sold On). Prices can be "18,50,000", "₹18.5 lakh" or "1.2 crore". Makes are normalised ("caterpillar" is CAT). Bad rows are skipped with a reason, and a sale imported twice is kept once.
- **Estimate:** comps of the same model if there are at least 3, else the same make, else the same type. Each is adjusted to this machine: 8% a year of age and 3% per 1,000 hours, never more than half either way. The estimate is the median, the range the middle half, and the nearest five comps are shown with their adjusted prices. Edits re-price at once.
- **Publish:** an asking price, then a public page at an unguessable address (`/l/2019-jcb-3dx-super-backhoe-loader-k3x9q2ab7m`). It shows the facts, photos, good points and known issues, and whether the price is below, within or above the market range. The dealer's notes and the estimate itself stay private.

| Method | Path                                  | Auth | What it does                                                                           |
| ------ | ------------------------------------- | ---- | -------------------------------------------------------------------------------------- |
| POST   | `/v1/listings`                        | key  | `{specText}`: a draft listing. `Idempotency-Key` supported                             |
| PUT    | `/v1/listings/:id/photos`             | key  | a photo as the body (201, or 200 if already there); 409 past 6 or while reading        |
| POST   | `/v1/listings/:id/extract`            | key  | queue it to be read (202); 409 while reading or once published                         |
| GET    | `/v1/listings`                        | key  | your listings, by `status`, `limit` (up to 100) and `offset`                           |
| GET    | `/v1/listings/:id`                    | key  | the listing and its estimate, or why it cannot be priced                               |
| GET    | `/v1/listings/:id/photos/:photoId`    | key  | a photo                                                                                |
| PUT    | `/v1/listings/:id`                    | key  | corrections (type, make, model, year, hours, condition, city, text, points); re-priced |
| POST   | `/v1/listings/:id/publish`            | key  | `{pricePaise}`: publish it. `Idempotency-Key` supported                                |
| POST   | `/v1/comps`                           | key  | a `text/csv` sales sheet: added, already imported, skipped with reasons                |
| GET    | `/v1/comps`                           | key  | your sales, by `category`, with counts per type                                        |
| GET    | `/v1/public/listings/:slug`           | none | a published listing as buyers see it, with where its price sits                        |
| GET    | `/v1/public/listings/:slug/photos/:n` | none | its photos                                                                             |
| GET    | `/healthz`, `/readyz`, `/metrics`     | none | liveness, readiness (Postgres reachable, not draining), Prometheus                     |

The web app (port 3001) has the listings, a new-listing form with photos, a page per listing to correct, price and publish it, the sales import, and the public pages `/l/<slug>`. It calls the API server-side with `WEB_API_KEY` and serves photos through its own routes, so the key never reaches a browser.

**Frontend:** built, because the dealer has to check what was read, compare it with the comps and see the listing as a buyer will; the public page is what the buyer opens.

## Run

```bash
cp .env.example .env           # set POSTGRES_PASSWORD; ANTHROPIC_API_KEY to read photos with Claude
docker compose up -d --wait    # Postgres, API :3000, worker, web :3001
echo "WEB_API_KEY=$(docker compose exec -T api node dist/keys.js web)" >> .env
docker compose up -d --wait web
node apps/api/demo/make-comps.mjs comps.csv     # a made-up dealer's 640 sales to import at http://localhost:3001/comps
node apps/api/demo/make-photos.mjs photos       # two drawn photos of a backhoe loader to list
```

`scripts/smoke.sh http://localhost:3000 <key>` runs the whole flow from the command line. For development: `pnpm install`, `pnpm test` (integration tests need `DATABASE_URL`), `pnpm --filter @listing-lift/web e2e` against a running stack.

## Tech

```
apps/api/   Express 5: TypeScript (ESM, strict), Postgres 17 via pg, zod, pino, prom-client, Sentry, Anthropic SDK
  src/modules/listings/  machine.ts (types, makes, cities, the extraction schema), rules.ts (notes without a model),
                         claude.ts (vision extraction), service.ts (reading with retries and fallback, pricing),
                         repository, routes (with image sniffing)
  src/modules/comps/     estimate.ts (pure pricing), read.ts (sales sheets, rupees in lakh and crore), repository, routes
  src/modules/auth/, health/
  src/worker.ts          claims and reads listings
  demo/                  seeded made-up sales, and drawn photos
apps/web/   Next.js 16 (App Router, React 19, Tailwind 4); writes via server actions
ops/prometheus/  scrape config, p95/p99 recording rules, alerts
scripts/    smoke.sh, backup.sh, restore.sh, backup-restore-test.sh
```

**Type safety:** TypeScript strict with `noUncheckedIndexedAccess`, and typescript-eslint's type-checked rules. Every SQL query has a typed row. zod validates env, requests, Claude's reply and every API response the web app reads.

**Operations:**

- **Queue:** listings are claimed with `FOR UPDATE SKIP LOCKED` under a lease of 4 × `LLM_TIMEOUT_MS`. Reading has no side effects, so a listing whose worker died is simply claimed again. 3 attempts, with backoff, before the rules take over, so no listing is left stuck.
- **Photos:** kept in Postgres (`bytea`), up to 30 MB a listing. Fine for a dealer's stock; move them to object storage before listings run into the hundreds of thousands.
- **Time limits:** Claude 60 s per call with 2 SDK retries; Postgres has a statement timeout; the web app's API calls have 15 s.
- **Database pool:** `DB_POOL_MAX` is 10 for the API and 3 for the worker. Keep API replicas × 10 + worker replicas × 3 below Postgres `max_connections` (100 by default).
- **Shutdown:** SIGTERM fails readiness, drains requests, lets the listings being read finish, then closes the pool under `SHUTDOWN_TIMEOUT_MS`. `docker compose stop` exits 0 for every service.
- **What to watch:** `ops/prometheus/alerts.yml` covers the API or worker down, 5xx rate, p99 latency, Postgres unreachable, Claude failing for 10 minutes, a stalled worker, over 50 listings waiting, and over 20% of listings read by rules after Claude failed. `docker compose --profile monitoring up` starts Prometheus on :9090. Errors go to Sentry when `SENTRY_DSN` is set.
- **Rollback:** images are tagged with the git SHA, so a rollback redeploys the previous tag. Migrations only add (expand, then contract in a later release), so the previous image still runs.
- **Backups:** `backup.sh` and `restore.sh` use `pg_dump` and `pg_restore`, and `backup-restore-test.sh` restores into a scratch database and compares row counts, photos included.

**Security:** API keys are random, stored as SHA-256 hashes and shown once. Every listing, photo and comp is scoped to its key: another key gets a 404. A photo must be a real JPEG, PNG or WebP by its bytes, and is served with `default-src 'none'`, so an uploaded file cannot run script. Public pages show only published listings, by an address with about 52 random bits, and never the dealer's notes or comps. Notes and photos are untrusted input to Claude. Rate limits apply per IP, per key on writes, and separately on starting a read (20 a minute), since each may be a paid vision call. CORS allows only `CORS_ORIGINS` (none by default). Credential headers stay out of the logs, and clients never see 5xx details. Containers run as non-root, read-only, with all capabilities dropped.

**Measured** (API on the host, Postgres in Docker, MacBook, k6 for 45 s): one dealer with 6,000 comps and 20,000 listings, half published, each with a photo. 40 buyers open public listings and their photos while 10 dealers page through listings and open one (priced each time), and 5 listings are created a second. That is 72,082 requests at 1,602 req/s with 0 failures. p95 was 76 ms for a public listing, 47 ms for a photo, 87 ms for a page of listings, 99 ms for a priced listing and 123 ms to create one. Three fixes got there: comps are fetched by model, then make, then type, instead of every comp of the type (a public listing was 395 ms); a case-insensitive index covers that lookup; and a page of listings gathers photos only for its own rows, not for every row its offset skips (`EXPLAIN ANALYZE` showed 475 ms at offset 15,000).

## Tradeoffs

- **The demo runs without Claude:** with no API key here, the rules read the notes and the photos are not read. The vision path is tested against a stand-in for the Anthropic API, not against Claude itself.
- **Comps are the dealer's own:** there is no shared market price feed. A dealer with few sales gets a wider basis (make or type) or no estimate, and the page says which.
- **A simple depreciation model:** fixed rates for age and hours suit backhoes and excavators; tractors and cranes would do better with their own, fitted from the data.
- **Photos in Postgres:** simple and backed up with everything else; object storage with signed URLs is the step for scale.
- **No unpublish, enquiries or marketplace feed:** a published listing stays up, buyers have no way to contact the dealer through the app, and there is no export to OLX, IndiaMART or a dealer's site yet.
- **One dealer per web app:** the web app acts with one API key and has no sign-in of its own; put it behind the dealer's SSO or VPN. The public pages are the part meant to be open.
- **No pgvector or Redis:** comps are matched on exact type, make and model; the Postgres queue with `SKIP LOCKED` is enough for reads that take seconds.
