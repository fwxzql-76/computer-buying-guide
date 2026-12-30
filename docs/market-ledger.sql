-- Independent, local research ledger. Never attach to the personal workbench.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS hardware_sku(
 sku_id TEXT PRIMARY KEY, cat TEXT NOT NULL, brand_std TEXT NOT NULL, model_code TEXT NOT NULL,
 mpn TEXT, tier INTEGER CHECK(tier BETWEEN 1 AND 3), specs_json TEXT NOT NULL CHECK(json_valid(specs_json)),
 specs_verified INTEGER NOT NULL CHECK(specs_verified BETWEEN 0 AND 2),
 updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS source_mapping(
 source_name TEXT NOT NULL, external_id TEXT NOT NULL, sku_id TEXT REFERENCES hardware_sku,
 external_title TEXT NOT NULL,pack_type TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('review','verified')),
 CHECK(status='review' OR sku_id IS NOT NULL), PRIMARY KEY(source_name, external_id),
 UNIQUE(source_name,external_id,sku_id)
) STRICT;
CREATE TABLE IF NOT EXISTS price_observations(
 obs_time TEXT NOT NULL, obs_date TEXT NOT NULL, source_name TEXT NOT NULL, external_id TEXT NOT NULL,
 sku_id TEXT NOT NULL, price_basis TEXT NOT NULL CHECK(price_basis IN
 ('channel_notax','distributor','shop_tax','retail_direct','retail_other','msrp')),
 region TEXT NOT NULL,terms TEXT NOT NULL,stock_state TEXT NOT NULL,
 price_fen INTEGER CHECK(price_fen>0), raw_digest TEXT NOT NULL, proof TEXT,
 FOREIGN KEY(source_name,external_id,sku_id) REFERENCES source_mapping(source_name,external_id,sku_id),
 PRIMARY KEY(obs_time,source_name,external_id,price_basis,region,terms),
 CHECK(obs_date=substr(obs_time,1,10)),
 CHECK((stock_state IN ('listed','confirmed') AND price_fen IS NOT NULL) OR
 (stock_state IN ('missing','ask') AND price_fen IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS obs_by_day ON price_observations(obs_date,sku_id);
CREATE VIEW IF NOT EXISTS daily_sku_summary AS
WITH newest AS (
 SELECT o.*,m.pack_type, row_number() OVER (
 PARTITION BY o.obs_date,o.source_name,o.external_id,o.price_basis,o.region,o.terms
 ORDER BY o.obs_time DESC) AS rn
 FROM price_observations o JOIN source_mapping m USING(source_name,external_id,sku_id)
 WHERE m.status='verified'
)
SELECT obs_date,sku_id,price_basis,region,terms,pack_type,
 count(*) AS listings, count(price_fen) AS priced,
 min(price_fen) AS lowest_listed_fen,
 min(CASE WHEN stock_state='confirmed' AND price_basis IN ('retail_direct','retail_other','shop_tax')
 THEN price_fen END) AS confirmed_total_fen
FROM newest WHERE rn=1 GROUP BY obs_date,sku_id,price_basis,region,terms,pack_type;
