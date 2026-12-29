# 硬件规则如何核对

[当期报价](DATA.md)按商品 ID 统计。一条记录变成自动选配候选，先要有正价、可核对的原名和规则，再排除手选、二手与用户指定的排除项。锁定和复用只对用户明确选中的型号生效。

## 规格依据

- [规则库](../pickpc/data/rules.json) 用 `sourceName` 锁定具体版本。新增记录的 `ref` 可从详情打开。来源页分为厂商手册、具体商品参数和渠道型号。引用商品页只取尺寸等规格，不把店铺价格混入渠道报价。
- 显卡以相同核心和显存版本的基准作参考。例如[华硕 Prime 5060](https://www.asus.com/us/motherboards-components/graphics-cards/prime/prime-rtx5060-o8g/techspec/)与[七彩虹 Ultra](https://www.huayunit.com/goods.php?id=1796)需要分别看长度和电源。含挡板与裸卡数据不同，按较大规格预留。仍需核对供电线弯折、槽厚和前置冷排。
- 处理器标有 `proxy` 的型号仅借用对应的性能分档，未取得同测试条件下的实测值，不参加处理器实测榜。CPU 功耗预算、主板供电等级、散热等级是选配条件，不构成实测功率或散热保证。超频、内存兼容表和 BIOS 支持列表须另核。
- 64 GB 需求由标为可成对购买的同型号 32 GB 单条组成。采购价和同日历史均按两条计，导出编号以 `-x2` 结尾，不在渠道统计中重复计数。单条配对与厂商原配套装有区别。已知插槽和容量超限时拦截，未知时提示核实。
- M.2 下限只使用核到明确数量的主板，例见[华硕 PRIME B650M-K](https://www.asus.com/motherboards-components/motherboards/prime/prime-b650m-k/techspec/)和[微星 PRO B650M-B](https://www.msi.com/Motherboard/PRO-B650M-B/Specification)。实际通道数可能受 CPU 和共用接口限制。机械盘添加在系统固态盘之外，另核 SATA 接口和盘位。
- 水冷先按明确列出的顶部冷排尺寸匹配。[PA401](https://www.asus.com/motherboards-components/cases/proart/proart-pa401-wood-edition-metal-panel/techspec/)搭配 240 mm 与 [GT502](https://www.asus.com/us/motherboards-components/cases/tuf-gaming/tuf-gaming-gt502/techspec/)搭配 360 mm 是两个可检验的例子。风道是建议，模型不测温。实际安装须检查冷排厚度、插槽和扣具。
- 开启刷新率下限后，只筛选有对应记录的显示器。显示器最大刷新率并不等于游戏可达到的帧率。请按接口、分辨率和具体后缀复核。

## 机箱、散热器与换件

按 2026-12-29 渠道编号绑定。新增规格核对于 12 月 30 日，包含 5 款机箱和 3 款风冷，各有 31 个原始渠道报价日。机箱和散热器分别覆盖 4 个带规则的品牌。

| 型号及规格页 | 适用范围 | 还需确认 |
|---|---|---|
| [先马映像 FLY LIGHT 黑](https://www.sama.cn/archives/11662) 与 [小映像 FLY LIGHT 白](https://www.sama.cn/archives/11638) | 前者支持 ATX，后者至 M-ATX。显卡上限均 420 mm，风冷上限 165 mm，电源上限 190 mm。按官网末图确认顶部 240、280、360 mm | 核对具体版本、内存与冷排厚度。只用匹配的带灯版 |
| [先马趣造 3](https://www.sama.cn/archives/10591) | M-ATX，显卡上限 350 mm，塔高上限 160 mm | 仅供手选。渠道颜色、具体版型与前置电源挡位待核 |
| [航嘉 S920 暴风雪](https://www.huntkey.cn/product/product_id%3D1130.html) | M-ATX，显卡上限 370 mm，塔高上限 155 mm，顶置 240 mm 水冷 | 不按风扇数量推断冷排长度 |
| [航嘉 S980 龙卷风](https://www.huntkey.cn/product/product_id%3D1149.html) | ATX，显卡上限 400 mm，塔高上限 160 mm，顶置 360 mm 水冷 | 按标准版，其他尺寸和背插版另核 |
| [先马 A60E](https://www.samagears.com/a60e/) | 标称高度 156.5 mm，AM4、AM5、LGA1700、LGA1851 | [42.5 mm 内存净空说明](https://www.ithome.com/0/873/973.htm)。若抬高前风扇，需重新核对风冷高度 |
| [酷里奥 P50i V2 标准版](https://www.coolleo.com/air-cooler/p50ibiaozhunbanv2.html) 与 [白色版](https://cn.coolleo.com/air-cooler/p50i-baisehuancaiban-v2.html) | 按官网参数图，塔高 148 mm，支持 AM4、AM5、LGA1700、LGA1851 | 核对灯效、扣具和具体版本。站内散热等级为保守筛选值 |

[换件算法](../pickpc/src/repair.js)先固定用户已锁定和已持有的配件，计算每一个冲突涉及的品类。按需替换的原件数从 0 至 3 枚举组合。若一个冲突涉及的全部现有件仍固定，可跳过该组合。对剩余组合调用同一装机求解器，复核规格与价格。先保留尽可能多的原件，再比较用途损失和预算。缺失插槽可补齐。只给出最多三个代表方案，受候选库、搭配条件和三件上限约束。无法满足预算时只显示差价，不允许直接采用。

## 专业显卡与模型显存

仅在「本地 AI」且明确选择「也考虑专业卡（裸包）」时，才把这些新增专业卡放进普通自动选配候选。用户主动选择或锁定时仍会显示注意事项。未核对到同测试套件时不参加游戏实测对比。价格使用带日期的渠道记录，板卡按工作站参考设计，电源下限是站内预留，并非厂商推荐整机瓦数。服务器版、移动版及不同 OEM 板型不能混用。

- [RTX A5000](https://www.pny.com/en-eu/nvidia-rtx-a5000)，24 GB。
- [RTX PRO 4000 Blackwell](https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-4000/)，24 GB。功耗采用 NVIDIA 列示的 145 W。
- [RTX PRO 4500 Blackwell](https://www.nvidia.com/content/dam/en-zz/Solutions/data-center/rtx-pro-4500-blackwell/workstation-datasheet-blackwell-rtx-pro-4500-gtc25-spring-nvidia-3662540.pdf)，32 GB。
- [RTX PRO 5000 Blackwell](https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-5000/)，仅取渠道中的 48 GB 版本。

显存工具按十进制 GB 估计单卡推理所需空间，权重部分为十亿参数量乘权重位数再除以 8，再加自填的运行时、缓存和其他用途预留。32B、4 bit、预留 4 GB 的算例得到约 20 GB，当前核对过的下一档为 24 GB。该计算不能替代具体模型、上下文、框架和硬件的实际运行测试。

## 读懂冲突

点击装机工作台里的配件可换件。下图用 338 mm 显卡和标称限长 315 mm 的机箱复现超长 23 mm。橙红区域指出冲突所在。左上角的余量按钮可以直接更换对应配件。

![实机检查，显卡超出机箱 23 mm](clash.png)

## 旧机升级怎样取舍

[升级计算](../pickpc/src/upgrade.js)先区分可以比较的整机与只够补齐的散件。有完整、已核验且通过已知兼容检查的旧机，才比较前后的用途指标。系统按显卡、处理器及散热、显卡及电源、平台、保留机箱硬盘、不限范围六条路线求解。勾选的保留项在每条路线都固定。内存与固态硬盘容量下限分别取原容量和 16 GB、500 GB 中的较大值。已选的屏幕和机械盘不能被悄悄省掉。

逐案重新核价，只扣除同型号沿用件，丢弃越过硬限制、已知冲突或合计不一致的方案。完整旧机要求综合得分上升且用途主指标不降低。按十类配件编号去重，列出主指标优先、综合得分最高、沿用件多、少花钱的不同结果。少花钱在距最高综合分 3 分以内挑选。若原机不全，就比较保留、最低补齐与综合方案。没有前后两份同口径测试值时不计算帧率增幅。

选择「带到工作台」才写入新清单，沿用件进入已持有和锁定集合。仅调整预算复用候选集，更改机型、分辨率、用途或锁定要求才重新求解。价格和性能都受当前目录约束，范围之外仍可能有更优选择。

## 求解性能检查

在仓库根目录运行 `node pickpc/scripts/benchmark.mjs`。脚本交叉四种用途、四种策略、三种分辨率和两档附加要求，逐一验证可行组合的合价与已知冲突。计时只涵盖选配函数，不代表页面渲染或网络时间。

## 更新方法

1. 在根目录运行 `py -3 -X utf8 pickpc/scripts/extract_rules.py --cat gpu --out 候选.json`，生成未覆盖型号和待查项。工具拒绝覆盖旧文件，不会自动批准规则。候选文件只供审核，不应作为成品数据提交。
2. 以渠道 ID、原名、品牌、版本核对厂商资料。添加规则时标注来源，关键字段缺失的型号不要加入自动池。新增或变更型号必须有同一天的实际报价证据。
3. 运行 `node pickpc/snapshot.mjs` 更新统计，再运行 `npm.cmd --prefix pickpc test`。核对同一套清单在锁定、已持有、导出和回放中的金额。
4. 最后运行 `node pickpc/snapshot.mjs --check`，将快照、规则、测试和文档一起提交。不要把个人录入价、检测报告或数据库文件带进公开仓库。
