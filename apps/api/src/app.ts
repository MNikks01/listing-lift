import type pg from "pg";
import type { Config } from "./config.js";
import { bearerAuth, createBaseApp, finish, perMinute } from "./lib/http.js";
import { idempotency } from "./lib/idempotency.js";
import { createMetrics, type Metrics } from "./lib/metrics.js";
import { ApiKeyRepository } from "./modules/auth/repository.js";
import { CompRepository } from "./modules/comps/repository.js";
import { compRoutes } from "./modules/comps/routes.js";
import { healthRoutes } from "./modules/health/routes.js";
import { ListingRepository } from "./modules/listings/repository.js";
import { listingRoutes } from "./modules/listings/routes.js";

export interface AppDeps {
  config: Config;
  pool: pg.Pool;
  metrics?: Metrics;
  /** True once shutdown has begun, so readiness fails while in-flight requests drain. */
  isShuttingDown?: () => boolean;
}

/** Composition root: wires modules together. HTTP lives in routes, logic in services, SQL in repositories. */
export function buildApp({ config, pool, metrics = createMetrics(), isShuttingDown = () => false }: AppDeps) {
  const app = createBaseApp({
    logLevel: config.LOG_LEVEL,
    trustProxy: config.TRUST_PROXY,
    corsOrigins: config.CORS_ORIGINS,
    httpDuration: metrics.httpDuration,
  });
  const keys = new ApiKeyRepository(pool);
  const authenticate = bearerAuth((k) => keys.findActiveId(k));
  const perKey = (n: number) => perMinute(n, (_req, res) => `key:${res.locals.apiKeyId}`);
  const limit = perKey(config.WRITE_RATE_LIMIT_PER_MINUTE);
  const idempotent = idempotency(pool);
  const comps = new CompRepository(pool);

  app.use(healthRoutes({ metrics, isShuttingDown, checks: { postgres: () => pool.query("SELECT 1") } }));
  app.use(perMinute(config.RATE_LIMIT_PER_MINUTE));
  app.use(
    listingRoutes({
      repo: new ListingRepository(pool),
      comps,
      metrics,
      authenticate,
      limit,
      extractLimit: perKey(config.EXTRACT_RATE_LIMIT_PER_MINUTE),
      idempotent,
      maxPhotoBytes: config.MAX_PHOTO_BYTES,
    }),
  );
  app.use(
    compRoutes({
      repo: comps,
      metrics,
      authenticate,
      limit,
      idempotent,
      maxImportBytes: config.MAX_IMPORT_BYTES,
      maxImportRows: config.MAX_IMPORT_ROWS,
    }),
  );
  return finish(app);
}
