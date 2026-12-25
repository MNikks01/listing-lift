-- Load-test data on a scratch database: one dealer (key ll_load_test_key) with 6,000 comps over 3 categories and
-- 20,000 listings, every other one published at a known slug: 'load-listing-' and its number, padded to 6 digits.
INSERT INTO api_keys (name, key_hash) VALUES ('load', encode(sha256('ll_load_test_key'::bytea), 'hex'));
INSERT INTO comps (api_key_id, ref, category, make, model, year, hours, price_paise, city, sold_on)
SELECT k.id, 'L' || g, (ARRAY['backhoe_loader', 'excavator', 'tractor'])[1 + g % 3], (ARRAY['JCB', 'CAT', 'Mahindra', 'Komatsu'])[1 + g % 4],
       'M' || (g % 10), 2012 + g % 14, 1000 + (g * 37) % 12000, (10 + g % 30) * 1e5 * 100, 'Pune', date '2025-01-01' + g % 600
FROM api_keys k, generate_series(1, 6000) g WHERE k.name = 'load';
INSERT INTO listings (api_key_id, status, spec_text, category, make, model, year, hours, condition, city, title, description,
                      extracted_by, price_paise, slug, published_at)
SELECT k.id, CASE WHEN g % 2 = 0 THEN 'published' ELSE 'ready' END, 'Load listing ' || g,
       (ARRAY['backhoe_loader', 'excavator', 'tractor'])[1 + g % 3], (ARRAY['JCB', 'CAT', 'Mahindra', 'Komatsu'])[1 + g % 4], 'M' || (g % 10),
       2012 + g % 14, 1000 + (g * 53) % 12000, 'good', 'Pune', 'Load listing ' || g, 'A machine for the load test.', 'rules',
       CASE WHEN g % 2 = 0 THEN (12 + g % 25) * 1e5 * 100 END, CASE WHEN g % 2 = 0 THEN 'load-listing-' || lpad(g::text, 6, '0') END,
       CASE WHEN g % 2 = 0 THEN now() END
FROM api_keys k, generate_series(1, 20000) g WHERE k.name = 'load';
INSERT INTO photos (listing_id, mime, bytes, size, sha256, position)
SELECT l.id, 'image/jpeg', decode(repeat('ffd8ffe0', 5000), 'hex'), 20000, encode(sha256(l.id::text::bytea), 'hex'), 1 FROM listings l;
ANALYZE;
