CREATE TABLE api_keys (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL,
  key_hash    char(64) NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);

-- Machines a dealer sold, or market prices it trusts: what an estimate is worked out from. One set per API key.
CREATE TABLE comps (
  id           bigserial PRIMARY KEY,
  api_key_id   bigint NOT NULL REFERENCES api_keys(id),
  category     text NOT NULL,
  make         text NOT NULL,
  model        text NOT NULL,
  year         int NOT NULL CHECK (year BETWEEN 1950 AND 2100),
  hours        int CHECK (hours >= 0),
  price_paise  bigint NOT NULL CHECK (price_paise > 0),
  city         text,
  sold_on      date,
  -- The same sale imported twice is one comp.
  ref          text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_key_id, ref)
);
-- An estimate looks comps up by model, then make, then type, ignoring case.
CREATE INDEX comps_match_idx ON comps (api_key_id, category, lower(make), lower(model));

-- A machine for sale: a dealer's notes and photos, what was read from them, and, once published, its public page.
CREATE TABLE listings (
  id              bigserial PRIMARY KEY,
  api_key_id      bigint NOT NULL REFERENCES api_keys(id),
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'extracting', 'ready', 'failed', 'published')),
  spec_text       text NOT NULL,
  category        text,
  make            text,
  model           text,
  year            int CHECK (year BETWEEN 1950 AND 2100),
  hours           int CHECK (hours >= 0),
  condition       text CHECK (condition IN ('excellent', 'good', 'fair', 'needs_work')),
  city            text,
  title           text,
  description     text,
  features        jsonb NOT NULL DEFAULT '[]',
  issues          jsonb NOT NULL DEFAULT '[]',
  extracted_by    text CHECK (extracted_by IN ('claude', 'rules')),
  -- Why Claude was not used, when the rules read the listing instead.
  extract_note    text,
  error           text,
  attempts        int NOT NULL DEFAULT 0,
  run_after       timestamptz NOT NULL DEFAULT now(),
  locked_until    timestamptz,
  price_paise     bigint CHECK (price_paise > 0),
  slug            text UNIQUE,
  published_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listings_owner_idx ON listings (api_key_id, id DESC);
CREATE INDEX listings_queue_idx ON listings (run_after) WHERE status = 'extracting';

CREATE TABLE photos (
  id          bigserial PRIMARY KEY,
  listing_id  bigint NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  mime        text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes       bytea NOT NULL,
  size        int NOT NULL,
  -- The same photo uploaded twice to one listing is kept once.
  sha256      char(64) NOT NULL,
  position    int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, sha256),
  UNIQUE (listing_id, position)
);
CREATE TABLE idempotency_keys (
  api_key_id    bigint NOT NULL REFERENCES api_keys(id),
  key           text NOT NULL,
  request_hash  char(64) NOT NULL,
  status_code   int,
  response      jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (api_key_id, key)
);
