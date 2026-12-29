-- 多店铺零售库的扩展设计。只在独立空库运行一次，切勿导入现有数据库。
-- 融合版实际启动使用 pickpc/schema.sql，详见 docs/STORAGE.md。
-- 每次新建连接时都要再次开启外键，并设置合理的忙等待时间。
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA journal_mode = WAL;

BEGIN IMMEDIATE;

-- 一个 SKU 对应精确的厂商、型号和规格组合。
CREATE TABLE sku (
    id INTEGER PRIMARY KEY,
    sku_code TEXT NOT NULL UNIQUE,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    specs_json TEXT NOT NULL CHECK (json_valid(specs_json))
) STRICT;

-- 同一渠道商品的不同规格分开映射。映射或授权变更时新增版本，保留旧行。
CREATE TABLE listing (
    id INTEGER PRIMARY KEY,
    sku_id INTEGER NOT NULL REFERENCES sku(id),
    channel TEXT NOT NULL,
    item_key TEXT NOT NULL,
    variant_key TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    source_url TEXT NOT NULL,
    authorization_ref TEXT NOT NULL CHECK (length(authorization_ref) > 0),
    UNIQUE (channel, item_key, variant_key, revision)
) STRICT;

CREATE INDEX listing_by_sku ON listing(sku_id);

-- 每次成功观察一条记录，含缺货或下架。抓取失败另记任务日志。
-- sample_key 对同一观察的重试保持不变，下一次观察即使价格相同也换新键。
-- 价格使用人民币分，所有时间字段为 UTC Unix 秒。运费未知时到手价留空。
CREATE TABLE price_snapshot (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL REFERENCES listing(id),
    sample_key TEXT NOT NULL,
    observed_at INTEGER NOT NULL CHECK (observed_at > 0),
    ingested_at INTEGER NOT NULL DEFAULT (unixepoch()),
    region TEXT NOT NULL,
    item_condition TEXT NOT NULL CHECK (item_condition IN ('new','used','refurbished')),
    grade TEXT,
    availability TEXT NOT NULL CHECK (availability IN ('available','sold_out','delisted')),
    tier TEXT NOT NULL CHECK (tier IN ('public','coupon','member','trade_in','other')),
    terms TEXT,
    price_fen INTEGER CHECK (price_fen > 0),
    shipping_fen INTEGER CHECK (shipping_fen >= 0),
    discount_fen INTEGER NOT NULL DEFAULT 0 CHECK (discount_fen >= 0),
    payable_fen INTEGER GENERATED ALWAYS AS (
        CASE WHEN availability = 'available'
             THEN price_fen + shipping_fen - discount_fen END
    ) STORED,
    parser_version TEXT NOT NULL,
    evidence_ref TEXT,
    CHECK (availability <> 'available' OR price_fen IS NOT NULL),
    CHECK (tier = 'public' OR length(trim(coalesce(terms, ''))) > 0),
    CHECK (payable_fen IS NULL OR payable_fen > 0),
    UNIQUE (listing_id, region, tier, sample_key)
) STRICT;

-- 同时支持单商品、指定区域的时间范围查询与最新状态查询。
CREATE INDEX snapshot_by_listing_time
ON price_snapshot(listing_id, region, observed_at DESC, id DESC);

PRAGMA user_version = 1;
COMMIT;
