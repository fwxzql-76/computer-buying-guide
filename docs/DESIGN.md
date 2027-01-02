# 装机雷达系统设计

## 整机分流与本地状态

notebooks.js 保存带官方链接的整机样本，按系统和用途筛选，独立保存价格、对比与收藏。flagship.js 只提供 RTX 5090 FE 公版规格，上游无有效价格时，feTrial 仅供试装。appearance.js 规范化装机预览的外观状态，并通过快照、撤销和个人备份传递。预算与容量策略详见[整机选购](SELECTION.md)。

主产品从根目录启动。用户操作的是 Vue 页面和单个 Python 服务。Node 在构建时参与生成网页与四渠道样例。原有 React 看板与 Node 服务可以独立运行，继续作为同学维护和验证模拟算法的环境。

## 代码如何协作

~~~mermaid
flowchart TB
  subgraph build[构建阶段]
    V[Vite 和 Vue]
    A[共用 chartMath.ts]
    M[团队 Node 模拟行情]
    C[模拟选配 build.mjs]
    M --> R[只读 radar-demo.json]
    A --> V
    C --> V
  end
  subgraph local[本机运行阶段]
    B[浏览器] --> U[Vue 界面]
    U --> E[选配与兼容规则]
    U --> G[Three.js 预览]
    U --> T[顾问的确定性工具]
    T --> E
    U <-->|同源 API| P[Python 本机服务]
    P --> D[(SQLite 个人工作台)]
    P --> J[公开快照和规则]
    P --> O[OCR 与表格]
    P --> H[用户授权的 Windows CIM]
  end
  V --> U
  R --> P
  P -.自动或手动同步.-> Q[渠道接口]
  P -.按需.-> L[本机模型或经确认的云接口]
  A --> X[独立 React 看板]
  M --> Y[独立 Node API]
  Y --> X
~~~

| 团队维护位置 | 主产品如何使用 | 可独立验证的接口 |
|---|---|---|
| [frontend/src/chartMath.ts](../frontend/src/chartMath.ts) | Vue 和 React 共用价格坐标、日期间距、最近观测点与轨迹计算 | 日期有缺口时线段横向长度随间隔变化 |
| [backend/src/market.mjs](../backend/src/market.mjs) | 构建时用快照日期初始化内存样例库。看板只读，不要求访问者启动第二个后端 | 同一天、同一初始日期结果可复现 |
| [backend/src/build.mjs](../backend/src/build.mjs) | 只为四平台模拟计算新旧件混搭 | 转回工作台只复制约束，再用实价重新求解 |
| [pickpc/src/upgrade.js](../pickpc/src/upgrade.js) | 生成可复用的换件候选并单独按新增预算筛选，缺件时切换补齐模式 | [沿用、锁定、费用、无基准与四种用途](../pickpc/test/upgrade.test.js) |
| [pickpc/src/engine.js](../pickpc/src/engine.js) | 所有实价装机、换件、体检、旧机升级与顾问共用一套规则 | 主规则、空解、同价、复用和小规模穷举测试 |
| [价格校验](../pickpc/price_quality.py)与[核价单](../pickpc/src/evidence.js) | 验证采集批次和历史记录，区分单条与配对、已有与待买、个人报价与渠道价 | [复核摘要](../pickpc/data/receipt.json)与[价格测试](../pickpc/test/price.test.js) |
| [预算压力测试](../pickpc/src/stress.js) | 求待购件共同报价日的交集，在相同日期上比较备选，倒推出单件上限 | 拒绝高价日缺失、重复报价日、旧件重复计价等情况 |
| [pickpc/server.py](../pickpc/server.py) | 快照、个人状态、识图、同步和模型额度 | [服务测试](../pickpc/test/service.py)使用临时目录 |

## 从原始报价到核对结果

[文本解析](../pickpc/src/quotes.js)区分总价、费用和配件。[金额识别](../pickpc/src/reconcile.js)只处理币种、单价或行金额标签和明确表头，未标金额、同一行多个价、条件券或数量不清时提示核对。Excel 只在提供服务的电脑上解析，不执行宏。OCR 错误可以逐项改正。费用、折扣和配件在整数分上合计，缺一项就不显示整单差额。金额一致与硬件兼容分开判断。用户确认后才能把型号和试填价转给工作台、采购试算。

## 跨店采购如何比较

[多店算法](../pickpc/src/split.js)给至多 10 件待买配件各分配一个二进制位。每个非空子集只保留同一商家能完整提供的最低货款。开启处理器与主板同店时，跳过只包含两者之一的子集。动态规划枚举互不重叠的拆分，通过固定首件避免重复枚举。每种店数上限都单独求解，再把每增加一家带来的额外成本计入，选择总成本最低的方案。同价时选店数更少的一项。

拆单假设是每件都可以按输入金额单独购买，不支持整单门槛券。没有确认前只算一家。所有金额先换算为整数分，缺货、过期、地区不同、未明包装冲突或合计缺件时不生成虚假的完整低价。选择过程不会修改个人报价和原清单。[独立穷举测试](../pickpc/test/split.test.js)用不同的方法分配每一件商品，交叉检查 720 组费用和店数约束。

## 一次选配

~~~mermaid
sequenceDiagram
    participant U as 用户
    participant W as 页面
    participant P as 本机服务
    participant E as 规则引擎
    U->>W: 打开首页
    W->>P: GET /api/data
    P-->>W: 报价、规则、历史和个人版本号
    U->>W: 文字条件、预算和复用件
    W->>E: 识别、过滤和求解
    E-->>W: 可行组合或具体无解原因
    U->>W: 修改预算
    W->>E: 选择已有曲线上的组合
    W->>P: POST /api/save 携带 rev
    P-->>W: 新版本号或冲突提示
~~~

1. 先按商品编号和原始名称连接规则。标价为零、询价或仅供手选的型号不能作为普通自动候选。指定复用件有单独的采购成本计算。
2. 过滤平台、用途、外观、显存、最低容量与已锁型号。先配主板和内存，再按功耗、显卡长度、机箱及冷排位组合。相同插槽、功耗、可容纳的机箱集合和电源约束共享中间计算。
3. 给每种配件组合计算采购成本与效用。在相同约束下，如果另一个方案更便宜且效用不低，就不再保留原组合。同价只取效用最高的一项，最后得到随预算增加而递增的前沿。
4. 设某次合并产生 n 个候选，排序与线性筛选耗时上界为 O(n log n)，暂存空间为 O(n)。连接两组大小为 a、b 的候选，剪枝前最多生成 a × b 项。组合总量随约束和各组规模变化，不保证所有输入都在固定时间内完成。
5. 最高效用档选择预算内分值最高者。均衡、省预算、扩展分别允许少 1.5、9、1 个内部效用点，再取满足条件的低价组合。扩展还会调整平台与电源权重。效用只用于本次排序。体检分与显卡综合 FPS 各有独立含义。
6. 对比新旧预算时，软件说明哪些部件改变、哪个主指标变化，标记最低可行点、80% 与 95% 增量位置。对应百分比针对当前预算范围内的最大效用差，不是游戏帧率提升。

同一显卡在特定游戏的低帧表现、综合测试与整机预估分必须分别展示。详细规则与引用见[规格依据](RULES.md)，顾问的完整输入协议见[工具与提示词](AI_AGENT.md)。

## 核价与页面刷新

服务启动后按北京时间检查当日批次。当日目录已经可用时不重复请求。来源会话先核元数据，再处理十类分页，结束前再次核对批次。网络失败只保留内存中的完整分页，重新申请时批次或时间窗口变化即清空。分类计数、价格区间、唯一性、原名和日期通过校验后，事务更新历史与整批快照。

前端 [priceSync.js](../pickpc/src/priceSync.js) 在空闲时每 15 秒查询一次本机服务，忙时每秒一次。页面重新可见时立即查询。只在新批次或新的核对结果出现时读取完整目录，使用本机正在编辑的清单，不自动覆盖个人状态。核对失败时保留最后完整批次。涨跌榜只按两期同编号、都有价格的记录统计。

## 数据库与并发

~~~mermaid
erDiagram
  DESK ||--o{ RETAIL_OBSERVATION : records
  DESK {
    integer id PK
    integer rev
    blob content
  }
  RETAIL_OBSERVATION {
    integer desk_id FK
    text sku
    integer ordinal
    text observed_at
    text platform
    text shop
    integer paid_fen
    text valid_until
  }
  FEED {
    text day PK
    blob data
  }
  PRICES {
    text id
    text day
    real price
  }
  LOOKED {
    text id PK
    text day
  }
  USAGE {
    integer id PK
    text day
    integer input
    integer output
    real reserved
  }
~~~

[建表脚本](../pickpc/schema.sql) 在启动时执行。个人报价按店铺和时间逐笔保留，单价以分存储。渠道历史按商品与报价日唯一，缺价不伪造。写入时以工作台版本号为条件，个人记录和版本更新在同一事务里。版本过旧或金额校验失败则放弃整次写入。查看[存储说明](STORAGE.md)可区分当前表和多店铺平台的扩展设计。

## 接口与权限

| 请求 | 输入和响应 | 异常与限制 |
|---|---|---|
| GET /api/health | 状态、运行模式、渠道日期 | 仅允许指定 Host，不回传账本和密钥 |
| GET /api/data | 当前快照、规则、个人状态与功能可用性 | 需页面令牌，模型密钥不出服务 |
| GET /api/radar | 构建期生成的四平台模拟快照 | 缺文件返回 503，不污染渠道数据 |
| GET /api/sync-log | 本机最近 30 次核价完成记录 | 需通过本机访问校验，可查看执行时间、失败类别和复用页数 |
| GET /api/sync | 同步进度与结果 | 无网络保留旧快照 |
| POST /api/save | desk、rev，返回新 rev | 冲突或格式错误返回 400 |
| POST /api/history | 单一商品 id，返回实际观测序列 | 非目录型号拒绝，按日期缓存 |
| POST /api/sync | 空对象，手动核对 | 在途任务合并，成功后 60 秒内复用结果 |
| POST /api/auto-sync | enabled 布尔值，保存本机偏好 | 离线模式和运行环境禁用时拒绝切换 |
| POST /api/ocr | PNG、JPEG、WebP 字节，返回识别文字 | 请求不超过 9 MB，图片不超过 1600 万像素 |
| POST /api/xlsx | Excel 字节，读取首表文本 | 请求不超过 2.6 MB，核对解压总量，最多 50 行、12 列 |
| POST /api/device | 本次同意标记，返回硬件类别与型号 | Windows 本机适用，容器禁用 |
| POST /api/ask | 本机或云模式、问题与单次许可 | 只执行白名单计划，云端有预算约束 |
| POST /api/unload | 空对象，结束本机模型 | 与模型请求串行 |
| POST /api/close | 空对象，关闭当前应用 | 容器禁用，改用 Compose 管理 |

除健康状态外，API 需要页面的 X-Desk 令牌。写请求同时校验 Origin，Host 须与本服务匹配。无权请求返回 403，未知路径返回 404。默认用户目录位于本机，应用不为公网登录服务。容器只将端口发布至主机回环地址。

## 统一架构的后续边界

现阶段由 Vue 统一产品交互，Python 承担本机读写，Node 复用在构建阶段。若团队决定上公网，应先确定账号、权限、数据留存和部署预算。可以先将现有数据接口迁到 FastAPI，保持 JSON 协议，按用户隔离清单、报价、提醒与费用，再考虑把计算移到服务器。迁移前后用相同样本核对每个价位的金额、型号和约束，避免维护两套不一致的实价算法。设备检测继续由用户自己的电脑主动触发。
