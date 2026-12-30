# 融合版界面和视觉素材

仓库首页展示的图片均为融合版本机界面截图。使用独立测试库与 Chrome，默认 1440 × 940 视口，未使用个人历史。本轮更新主路径图片，未替换的专用案例保留历史证据。

| 图 | 来源页面 |
|---|---|
| [离线简报](public-market.png) | 独立打开 HTML 文件，十类记录与同日比较 |
| [夜间首页](night.png)、[三维主机](hero-3d.png) | 夜间模式与首页按需加载的三维模型 |
| [批次对照](movement.png)、[窄屏行情](mobile-movement.png) | 只对照两个实际有价批次，另列新编号与移出 |
| [核价模板](retail.png)、[更新设置](daily-settings.png) | 个人报价录入与本机更新控制 |
| [配置卡](examples/card.png) | 默认清单从程序导出，示意图不承诺对应机型 |
| [风道与水冷](build.png) | 顶部 240 mm 冷排与建议风道，1480 × 1000 |
| [空间冲突](clash.png) | 338 mm 卡长超过 315 mm 限长，1600 × 960 |
| [顾问侧栏](advisor.png) | 离线演练和可展开的工具记录 |
| [我的电脑](device.png) | 演示样机，所列配件为课堂示例 |
| [模型显存](pro.png) | 用户明确纳入裸包专业卡的推理预算示例，1440 × 1010 |
| [智能装机](auto.png) | 使用场景与预算 |
| [配置体检](check.png) | 站内样例清单，虚构商家总价 |
| [两张显卡](lab.png) | 两个已建规则型号在同一清单中的比较 |
| [游戏实测](games.png) | 低帧和平均帧率对照 |
| [验机清单](learn.png) | 试验工作台勾选进度 |
| [窄屏首页](mobile-home.png)、[清单](mobile.png)、[三维](mobile-rig.png) | 390 × 844 触控布局 |
| [清单长图](examples/export.png) | 直接导出的默认工作台，含可见商品编号，用于 OCR 验证 |
| [首页](home.png) | 首页预算、用途选择与主机效果图 |
| [整单门店比价](merchant.png) | 甲店与乙店均为虚构报价，1440 × 1030 |
| [品牌与售后](brands.png) | 渠道样本、规则覆盖、厂商保修入口 |
| [记录到手价](shop.png) | 链接、文字与本机截图识别的录价入口 |
| [行情雷达](market.png) | 我的清单与渠道价、报价日曲线 |
| [决策模拟](decision.png) | 预算增减与效用比较 |

融合版的 [主机外观](../pickpc/public/studio.png) 与 [品类图集](../pickpc/public/parts.png) 用内置图像生成工具制作。[提示词](../pickpc/public/图示说明.txt) 与 [三维模型代码](../pickpc/src/Rig.vue) 可查。硬件图用于区分品类与演示布局，不能用来验证商品实物与尺寸。

## 独立模拟版硬件示意图

Demo 使用内置 imagegen 工具一次生成白底九宫格图集。实际输出为 1254 × 1254 像素。用 Sharp 按三行三列等分，压缩为 418 × 418 像素的 WebP，质量设为 92。图中外观仅用于区分硬件品类，不代表具体商品的外观、接口或尺寸。

图集从左到右、从上到下对应的文件如下。

| 左 | 中 | 右 |
| --- | --- | --- |
| [显卡](../frontend/public/art/gpu.webp) | [处理器](../frontend/public/art/cpu.webp) | [主板](../frontend/public/art/board.webp) |
| [内存](../frontend/public/art/ram.webp) | [固态硬盘](../frontend/public/art/ssd.webp) | [电源](../frontend/public/art/psu.webp) |
| [机箱](../frontend/public/art/case.webp) | [散热器](../frontend/public/art/cooler.webp) | [装机助手配图](../frontend/public/art/hero.webp) |

## 原始提示词

```text
Use case: product-mockup
Asset type: One square catalog sprite sheet for a PC component comparison website, 2048 x 2048.
Create a single immaculate, photoreal commercial studio product photography contact sheet of NINE computer components. Absolute regular 3 x 3 grid with nine equal square cells. Each cell has ONE centered object, angled attractively in a three-quarter closeup view. All objects isolated on pure solid RGB 255,255,255 white, no visible grid lines, no borders, no labels, no letters, no text, no logos, no watermark. Precise clean edges, realistic richly detailed materials, crisp cool highlights and very faint short contact shadows. Enlarge each individual object to fill 84 percent of its cell on the longest dimension, leaving a clean pure white margin on ALL sides of every cell. Each object fully visible, leaves ample negative space from adjacent objects. Each object is an independent product photograph, regardless of actual relative sizes.
First row, from left to right:
1. Sleek, powerful extra thick black and silver premium graphics card with exactly THREE large black fans clearly visible, brushed metal front shroud, gold PCIe connectors, angled diagonally, slightly rising to the right, iconic.
2. Single CPU chip with satin silvery metal top heat spreader and emerald green PCB base, slightly angled overhead.
3. Black gaming ATX motherboard with silver heatsinks, exposed CPU socket and PCIe slots.
Second row, from left to right:
4. Matched pair of black DDR5 desktop RAM sticks together diagonally, with silver geometric heat spreaders and gold pins.
5. Slim black M.2 NVMe SSD board, black chips and a gold edge connector, diagonal.
6. Matte black modular PC power supply cube with large round fan grille.
Third row, from left to right:
7. Closed black mesh desktop PC tower case, dark smoked glass side panel, no lighting.
8. Tower CPU air cooler with silver cooling fins, copper heat pipes, single black fan.
9. Especially exquisite premium all-white gaming PC tower with a wraparound aquarium-like panoramic clear glass front and side revealing white internal GPU and components, stunning glowing violet and electric blue RGB ring fans visible through the glass. Three-quarter view, angled slightly from above.
All nine items visually distinct, perfectly contained in their own squares. High-end industrial design, not drawings or icons.
```
