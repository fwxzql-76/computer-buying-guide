# 装机雷达后端

**运行整个产品请看[融合版入口](../README.md)。** 8456 的 Python 服务从 [pickpc/data](../pickpc/data) 加载渠道快照，提供报价查询、识图、清单和个人报价服务。浏览器内的真实选配由 [engine.js](../pickpc/src/engine.js) 计算。

本目录的 [market.mjs](src/market.mjs) 在 Vite 构建时由 [radar.mjs](../pickpc/radar.mjs) 生成静态四平台样例，融合版的 `/api/radar` 只读该文件，运行时无需另起 Node 进程，[build.mjs](src/build.mjs) 供模拟区计算全新和混搭两种方案。模拟转实价时只带入明确条件，金额重新计算。

## 独立模拟 API · 8787

这是可独立启动的 Node.js 24 服务。它使用 Node 内置的 HTTP、SQLite 与测试框架，不依赖 npm 扩展包、第三方平台账号或模型密钥。建议与容器使用相同的 Node 24 版本，本地已验证 24.16。

以下独立 API 的报价、事件和评分均为演示数据。硬件名称用于说明配置流程，功耗、尺寸、性能分级等值仅供规则演示。此服务不访问电商网站、不采集用户备注，也不调用大模型。不要根据样例直接下单。

## 运行

在仓库根目录打开终端并执行下列命令。测试会使用内存库和临时库，不影响运行中的数据。

```shell
npm --prefix backend test
npm --prefix backend start
```

打开 [健康检查](http://127.0.0.1:8787/api/health) 或 [市场快照](http://127.0.0.1:8787/api/market)。首次启动自动创建数据库。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 容器监听地址可设为 `0.0.0.0` |
| `PORT` | `8787` | API 端口 |
| `DB_PATH` | `backend/data/demo.sqlite` | SQLite 文件，建议容器内指定绝对路径并挂载其父目录 |
| `CORS_ORIGIN` | 空 | 同源代理无需设置。浏览器跨域直连时填写唯一允许的前端来源，如 `https://pc.example.com` |

## 请求示例

PowerShell 可按以下方式体验一次推荐。

```powershell
$body = @{
    budget = 8000
    usage = 'gaming'
    allowUsed = $false
    notes = 'NVIDIA 显卡、32GB 内存'
} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/build' -Method Post -ContentType 'application/json; charset=utf-8' -Body $body
```

默认新库在首日会为这个请求推荐 Core i5-12400、GeForce RTX 5070、32GB 内存等 8 件配件，主机总价 7776 元。后续日期的样例报价和入选配件会变化。

## 接口契约

成功响应均为 UTF-8 JSON，含 `demo: true`。日期采用北京时间的 `YYYY-MM-DD`。价格为人民币元整数。错误响应统一为 `{"error":"说明"}`。

| 接口 | 返回内容 |
| --- | --- |
| `GET /api/health` | `status` 为 `ok` 及当日 `asOf` |
| `GET /api/market` | `asOf` 和 `products`，按样例目录顺序展示 |
| `GET /api/products/rtx-5070` | `product`、`channels`、`forecast` 和 `events`。末段替换为任一商品 ID |
| `POST /api/build` | `total`、`watts`、`items`、`summary`、`checks` 和 `warnings` |

每个商品有 `id`、`name`、`brand`、`category`、`spec`、`price`、`change7d`、`offers` 和 `history`。分类为 `cpu`、`gpu`、`board`、`ram`、`ssd`、`psu`、`case`、`cooler`。每条报价有渠道名 `channel`、成色 `condition` 和价格 `price`。京东、淘宝、拼多多按 `new` 处理，闲鱼按 `used` 处理。

- `price` 为当日三个全新渠道的最低价，`change7d` 为相对七天前的涨跌百分数。例如 `-4.8` 表示下跌 4.8%。
- `history` 为含当日的 90 个全新低价，按日期升序排列。每个点包含 `date` 和 `price`。详情中的 `channels` 分别返回每个渠道的 `channel` 和 `history`。
- `forecast` 为明日起七天的模拟全新低价。使用最近 14 天全新低价的最小二乘直线斜率，以今日低价为起点，日变化额限制在今日价格的 ±0.8%。未做回测或误差评估。
- `events` 为含 `date`、`title` 和 `summary` 的模拟资讯，不参与外推。

### 装机参数与规则

请求类型为 `application/json`，最大 8192 字节。

| 字段 | 要求 |
| --- | --- |
| `budget` | 1000 至 50000 元之间的整数，仅含主机 |
| `usage` | 游戏 `gaming`、办公 `office`、创作 `creation`、本地 AI `ai` |
| `allowUsed` | 布尔值，开启后只允许 CPU、独显使用二手价 |
| `notes` | 可选字符串，最多 300 字。使用正向关键词，如 AMD 处理器、Intel、N 卡、A 卡、32G 内存、2TB 硬盘、独显、核显、全新、静音 |

- 备注只能匹配有限关键词。内存和硬盘容量按下限过滤，静音要求将散热能力下限提高到 CPU 估算功耗的 1.5 倍，全新覆盖二手开关。系统不会保证未识别的需求。
- 办公默认核显，其余用途默认独显。本地 AI 模板仅考虑样例库中显存至少 12GB 的 NVIDIA 显卡。游戏模式限制低分处理器与高分显卡的组合。
- 先筛选插槽、内存代际、机箱、散热与供电，再按用途对 CPU、GPU、内存和固态容量加权。取预算内最高分，同分取低价。分数来自手工示例。电源下限取估算整机功耗的 1.25 倍与显卡要求中的较大值。
- 每个 `items` 条目给出 `id`、`channel`、`price` 和 `reason`。需从市场快照按 ID 关联商品名称。系统默认所有散热器都有对应扣具，所有主板都支持目录中的 M.2 硬盘。未验证 BIOS、接口、线材和具体板卡版本。

参数错误返回 400，路径或商品不存在返回 404，内容过长返回 413，格式不支持返回 415，要求冲突、无匹配或预算不足返回 422。预算不足时错误文本会给出当前条件下的最低样例总价。

## 数据生命周期

`src/catalog.mjs` 管理样例目录，`src/demo-source.mjs` 按首次建库日、日期偏移和商品 ID 生成四渠道样例。`src/market.mjs` 按商品、日期、渠道做唯一约束，事务内补齐近 90 天缺失记录。服务启动、每小时和跨日后的首次请求都会检查，已有报价不会被覆盖。历史报价保留在 SQLite，接口只读取最近 90 天。长时间离线后也只补最近 90 天。

接入真实渠道时，应将授权采集、商品匹配和清洗移到独立任务，记录来源、规格、成色、运费、券条件和采集时间。使用独立的真实报价表，切换查询逻辑并明确显示数据新鲜度。采集失败时保留缺失状态，禁止以模拟记录填补。
