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

## 求解性能检查

在仓库根目录运行 `node pickpc/scripts/benchmark.mjs`。脚本交叉四种用途、四种策略、三种分辨率和两档附加要求，逐一验证可行组合的合价与已知冲突。计时只涵盖选配函数，不代表页面渲染或网络时间。

## 更新方法

1. 在根目录运行 `py -3 -X utf8 pickpc/scripts/extract_rules.py --cat gpu --out 候选.json`，生成未覆盖型号和待查项。工具拒绝覆盖旧文件，不会自动批准规则。候选文件只供审核，不应作为成品数据提交。
2. 以渠道 ID、原名、品牌、版本核对厂商资料。添加规则时标注来源，关键字段缺失的型号不要加入自动池。新增或变更型号必须有同一天的实际报价证据。
3. 运行 `node pickpc/snapshot.mjs` 更新统计，再运行 `npm.cmd --prefix pickpc test`。核对同一套清单在锁定、已持有、导出和回放中的金额。
4. 最后运行 `node pickpc/snapshot.mjs --check`，将快照、规则、测试和文档一起提交。不要把个人录入价、检测报告或数据库文件带进公开仓库。
