PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS quote_checks(seq INTEGER PRIMARY KEY, content TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS price_state(name TEXT PRIMARY KEY, content TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS desk(id INTEGER PRIMARY KEY,rev INTEGER NOT NULL,content BLOB NOT NULL);
INSERT OR IGNORE INTO desk VALUES(1,0,'{}');
CREATE TABLE IF NOT EXISTS feed(day TEXT PRIMARY KEY,data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS prices(id TEXT,day TEXT,price REAL NOT NULL CHECK(price>0),PRIMARY KEY(id,day));
CREATE TABLE IF NOT EXISTS looked(id TEXT PRIMARY KEY,day TEXT);
CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY,day TEXT,input INTEGER DEFAULT 0,output INTEGER DEFAULT 0,reserved REAL);
-- Personal offers can include several observations for the same product, shop and day.
CREATE TABLE IF NOT EXISTS retail_observation(
    desk_id INTEGER NOT NULL REFERENCES desk(id) ON DELETE CASCADE,
    sku TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
    observed_at TEXT NOT NULL,
    platform TEXT NOT NULL,
    shop TEXT NOT NULL,
    item_condition TEXT NOT NULL CHECK(item_condition IN ('全新','二手')),
    paid_fen INTEGER NOT NULL CHECK(paid_fen > 0),
    valid_until TEXT NOT NULL,
    detail TEXT NOT NULL,
    PRIMARY KEY(desk_id,sku,ordinal)
);
CREATE INDEX IF NOT EXISTS retail_observed ON retail_observation(desk_id,sku,platform,shop,observed_at);

-- Public list prices only. Never mix with owner-entered receipts or channel history.
CREATE TABLE IF NOT EXISTS public_quote (
    source TEXT NOT NULL CHECK(source IN ('jd','supplier')),
    product TEXT NOT NULL,
    sku TEXT NOT NULL,
    title TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    quoted_at TEXT,
    price_fen INTEGER NOT NULL CHECK(price_fen>0),
    PRIMARY KEY(source,product,sku,title,observed_at)
);
CREATE INDEX IF NOT EXISTS public_quote_time ON public_quote(observed_at);
