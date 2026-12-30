# 融合版数据与备份

| 数据 | 位置 | 用途 |
|---|---|---|
| 渠道快照 | [quotes.json](../pickpc/data/quotes.json) | 指定日期的人民币未税参考价，非最终售价 |
| 历史观测 | [history.json](../pickpc/data/history.json) | 同一商品 ID 的日期与价格。只取各件都有记录的日期计算整机合计 |
| 选配约束 | [rules.json](../pickpc/data/rules.json) | 商品编号与名称同时匹配后加载规则 |
| 外部公开报价 | `public_quote` | 本机 90 天观测。匹配的京东和供货表标价按分存储，链接查询不入库。[字段与使用边界](LIVE_PRICES.md) |
| 核价过程记录 | `quote_checks` | 最近 30 次完成或失败的时间、批次、读取条数、页码与原因。仅本机读取，不保存凭据和私人报价 |
| 更新偏好和最近尝试 | `price_state` | 保存自动同步开关、最近一次结果、失败次数与重试时间。断点分页只在本次进程内复用 |
| 个人状态 | `pickpc.db` | 版本清单、个人报价、偏好、后续同步、查询缓存与模型费用预留 |
| 个人到手价记录 | `retail_observation` | 每笔记录商品、商家、平台、成色、时间和有效期。净价以分为单位，同一天能留多笔。 |
| 多平台样例 | `pickpc/dist/radar-demo.json` | 四渠道模拟与七天外推，独立于实价库 |

当前用户数据库位于 `%LOCALAPPDATA%\PickPC-Radar`，可用 `PICKPC_HOME` 切换。旧版 `radar-demo.sqlite` 仅保留在本机，新版从构建产物读取模拟价。独立 Node 服务默认用 `backend/data/demo.sqlite`，也不与融合版共享存档。

[当前建表脚本](../pickpc/schema.sql) 在服务启动时自动执行。desk 以版本号防止不同窗口互相覆盖。feed 和 prices 保留同步记录，looked 用于单品查询限频，usage 记录云端调用预留。备份前先关闭服务，将用户目录中的数据库连同仍存在的 WAL 和 SHM 文件一起复制到私有位置。恢复时先用备份副本验证。

旧版存于 desk.stores 的个人记录在加载时仍然可见。下次保存时，[零售记录模块](../pickpc/retail.py)将其写到按工作台编号隔离的 retail_observation，和版本号校验在同一个事务中执行。任何一笔非法都会回滚。同一平台、商家、地区、包装、成色的后录入记录优先，保留历史。整单比价只合计有货且在有效期内的全新记录。本机只使用 1 号工作台。该表存放用户提供的报价，与全站渠道基准、四平台样例分开。

[核对仓库快照](DATA.md)时使用 `node pickpc/snapshot.mjs --check`。自动核价和手动同步都只影响当前电脑，不会自动刷新 GitHub。

## 个人清单迁移

设置页可导出带 `radar-backup-v1` 标记的 JSON，包含已存方案、当前清单、个人录价、关注、验机进度和偏好，不含云端密钥、原始硬件检测报告、报价截图或同步取得的渠道历史。选择「恢复个人备份」时先检查结构与金额。请先备份当前工作台，再确认是否整体替换。版本冲突、字段无效时不写入。

「分享 JSON」只提供单份清单的编号、已有件标记、预算、用途与分辨率。导入时用接收者的可用价格重算，缺失的型号须重新选择。旧版不带复用信息的分享文件仍可读。

## 多渠道真实零售库的后续设计

建议从**一台主机、一份本地 SQLite 真实库、一个写入进程**开始。[扩展建表脚本](real-prices.sql) 仅用于未来独立的多店铺库。以下是容量实验与迁移规划，未接入当前融合版。严禁把示例报价混入真实历史。

## 算清数据量

假设 1000 个 SKU、每个 SKU 在 4 个渠道各有 1 个商品、每天采集 4 次，每次每个商品仅 1 条报价，则每天 16,000 条，30 天 48 万条，365 天 **584 万条**。商家、地区、规格和优惠组合增加时，应按实际活跃商品及每次记录数重算。

本机 Node 24.16.0、SQLite 3.53.0 合成测试中，120 批写入 48 万条快照耗时 52.709 秒。WAL 检查点完成后主库及索引共 69,038,080 字节，约 65.84 MiB。按相同记录密度粗估，一年约 0.84 GB。另需为 WAL、备份、凭证和临时文件预留空间。

预热后依次对 1000 个 SKU 各执行一次下方的 30 天查询，中位耗时 6.512 毫秒，P95 为 9.302 毫秒。执行计划命中 `listing_by_sku` 和 `snapshot_by_listing_time`，按日分组使用临时 B 树。

在仓库根目录执行 `node backend/scripts/benchmark.mjs` 可复测。脚本先在内存库检查外键、去重与价格口径，再在 `.cache` 新建独立临时库，结束时清理。测试不含采集、HTTP、并发冲突、原始凭证与备份，不能据此承诺线上时延或吞吐。

## 三张表，保留每次观察

| 表 | 记录内容 |
| --- | --- |
| `sku` | 标准商品。按厂商、完整型号和规格区分，避免把不同显存或套装合并 |
| `listing` | 渠道商品的具体选项，关联 SKU、来源与授权记录编号。映射或授权变化时新增版本 |
| `price_snapshot` | 每次观察到的价格、地区、商品状态、成色、优惠门槛、采集和入库时间、解析器版本及可选证据引用 |

只接入允许采集与展示的来源。任务开始前检查授权范围、有效期及留存规则，授权编号不存密钥。每个样本使用稳定的 `sample_key`，同一次观察重试沿用原键，新的观察即使同价也留存。通过 `ON CONFLICT(listing_id,region,tier,sample_key) DO NOTHING` 去重，其他错误照常处理。多张券并存时键中加入各自的优惠标识。

价格按人民币分记录，到手价等于标价加运费再减优惠。运费未知时到手价留空。会员、券、以旧换新单列，二手与翻新品按成色单独分析。缺货和下架也记录状态，采集失败另记任务日志。不要用零元或前次价格补空。

## 查询和回放

按顺序绑定 SKU 编号、地区、起始 UTC 秒、结束 UTC 秒。区间左闭右开，按北京时间分日。先按 SKU 找商品，再按商品、地区和时间范围查快照，可用 [EXPLAIN QUERY PLAN](https://sqlite.org/eqp.html) 检查索引命中。

```sql
SELECT date(p.observed_at, 'unixepoch', '+8 hours') AS day,
       min(p.payable_fen) AS low_fen
FROM listing AS l JOIN price_snapshot AS p ON p.listing_id = l.id
WHERE l.sku_id = ? AND p.region = ?
  AND p.observed_at >= ? AND p.observed_at < ?
  AND p.item_condition = 'new' AND p.tier = 'public'
  AND p.availability = 'available' AND p.payable_fen IS NOT NULL
GROUP BY day ORDER BY day;
```

以上查询展示当天出现过的最低价。当前比价应先取每个有效商品版本、地区和优惠档位的最新状态，再排除下架、缺货及过期报价。回测时额外限定 `ingested_at` 不晚于当时的预测时点，防止迟到数据泄漏。保留原始快照与口径版本，热点日汇总可从明细重建。

## 运行与迁移

- 采集器并行联网，单个后台进程分批写入短事务。每个连接开启[外键](https://sqlite.org/foreignkeys.html)并设置等待超时。使用本机持久盘，[WAL](https://sqlite.org/wal.html) 支持读写并行，但同时只有一个写者，不要在跨主机网络盘共享库。监控锁等待、积压和 WAL 大小。
- 建议每日用 [Online Backup API 或 VACUUM INTO](https://sqlite.org/backup.html) 生成一致快照并异机留存。运行中只复制主文件可能漏掉 WAL 中的提交。定期将备份恢复到新目录，运行 `PRAGMA integrity_check`、`PRAGMA foreign_key_check`，核验行数、最新时间和抽样曲线，再演练切换。
- 若写入长期排队、采集错过时限、需要多机写入或高可用，考虑迁往 PostgreSQL。参见 [SQLite 适用场景](https://sqlite.org/whentouse.html)。先建立等价约束及索引，按主键分批导入历史，短暂停写后补增量，对齐序列，核对行数和日最低价。切换后保留旧库只读副本，回滚前先回放切换后的增量。
