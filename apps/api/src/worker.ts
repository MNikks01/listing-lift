import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import pino from "pino";
import { loadConfig } from "./config.js";
import { initErrorTracking } from "./lib/errors.js";
import { closeServer, installShutdown } from "./lib/lifecycle.js";
import { createMetrics } from "./lib/metrics.js";
import { migrate } from "./lib/migrate.js";
import { createPool } from "./lib/pool.js";
import { ClaudeExtractor, noExtractor } from "./modules/listings/claude.js";
import { ListingRepository } from "./modules/listings/repository.js";
import { extractListing } from "./modules/listings/service.js";

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
initErrorTracking({ dsn: config.SENTRY_DSN, environment: config.APP_ENV, release: config.GIT_SHA });
const pool = createPool(config, log, "listing-lift-worker");
await migrate(pool);
const metrics = createMetrics();
const stop = new AbortController();
const listings = new ListingRepository(pool);
const extractor = config.ANTHROPIC_API_KEY
  ? new ClaudeExtractor(config.ANTHROPIC_API_KEY, config.MODEL, config.LLM_TIMEOUT_MS)
  : noExtractor;
if (!extractor.enabled) log.warn("ANTHROPIC_API_KEY is not set: listings are read from their notes by rules, and photos are not read");
const deps = { listings, extractor, metrics, log, maxAttempts: config.JOB_MAX_ATTEMPTS };
// Longer than one call can take with the SDK's own retries; a listing still claimed after it is claimed again.
const leaseMs = config.LLM_TIMEOUT_MS * 4;

let lastLoop = Date.now();
const health = createServer((req, res) => {
  void (async () => {
    if (req.url === "/metrics") {
      res.writeHead(200, { "content-type": metrics.registry.contentType }).end(await metrics.registry.metrics());
      return;
    }
    if (req.url !== "/healthz") return void res.writeHead(404).end();
    const stalled = Date.now() - lastLoop > Math.max(60_000, config.POLL_INTERVAL_MS * 20);
    res.writeHead(stalled ? 503 : 200, { "content-type": "application/json" }).end(JSON.stringify({ status: stalled ? "stalled" : "ok" }));
  })();
});
health.on("error", (err) => {
  log.fatal({ err }, "worker health server failed to start");
  process.exit(1);
});
health.listen(config.WORKER_PORT, config.HOST);

let loopDone: Promise<void> = Promise.resolve();
installShutdown(log, config.SHUTDOWN_TIMEOUT_MS, [
  // Stop claiming and let the batch in flight finish; one cut off by the deadline is claimed again after its lease.
  async () => {
    stop.abort();
    await loopDone;
  },
  () => closeServer(health),
  () => pool.end(),
]);

/** Reads one batch of listings. Returns how many it claimed. */
async function tick(): Promise<number> {
  metrics.queueBacklog.set({ queue: "extractions" }, await listings.backlog());
  const batch = await listings.claim(config.WORKER_CONCURRENCY, leaseMs);
  await Promise.all(
    batch.map((job) =>
      extractListing(job, deps).catch((err: unknown) =>
        log.error({ err, listingId: job.id }, "extraction crashed; claimed again after its lease"),
      ),
    ),
  );
  return batch.length;
}

async function loop() {
  while (!stop.signal.aborted) {
    let done = 0;
    try {
      done = await tick();
    } catch (err) {
      log.error({ err }, "worker tick failed");
    }
    lastLoop = Date.now();
    metrics.workerLastLoop.set(lastLoop / 1000);
    if (done === 0) await sleep(config.POLL_INTERVAL_MS, undefined, { signal: stop.signal }).catch(() => {});
  }
}

loopDone = loop();
await loopDone;
