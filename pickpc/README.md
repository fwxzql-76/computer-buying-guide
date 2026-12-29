# 装机雷达 × 机选

从团队仓库根目录双击 **启动装机雷达.cmd**，或者进入 pickpc 后执行 npm ci、npm run build，再用 Python 启动服务。新环境需 Node.js 24 和 Python 3.14，先运行 pickpc/安装识图依赖.cmd。Windows 入口复用本机已有实例。

统一入口使用机选的清单、实际渠道快照与约束规则，直接导入同仓 frontend/src/chartMath.ts 和 backend/src/build.mjs。构建时经 radar.mjs 调用团队 backend/src/market.mjs，以仓库报价日期为样例锚点，从临时内存库生成 radar-demo.json。融合版只加载 Vue，不再运行 React 或拉起 Node 子进程。请保留同仓目录结构。模拟价格不会自动带入真实清单。匹配实际 SKU 后才可重算；无解时提示放宽条件，须用户确认后应用。

开发时在本目录运行 npm run dev 监听源文件，另开终端运行 server.py。团队原有的 React 和 Node 开发命令仍可独立运行，未改动它们的入口或数据库。

## 使用

在 Windows 电脑上双击「启动机选.cmd」。启动脚本优先使用本目录的 .venv，首次运行会检查依赖并构建前端。默认打开 http://127.0.0.1:8456/ 。如被其他应用占用，以窗口显示的地址为准。重复启动会尝试复用本机实例。设置页底部可关闭服务。

## 推荐先试

- 首页输入“预算 8000 元，2K 游戏，白色海景房，32GB 内存”。检查清单中的机箱和内存。点“为什么这样配”，再试试“模拟加预算”。
- 自由装机里换成华硕 PA401 木艺版，再换微星 RTX 5070 GAMING TRIO OC。查看超长提示。长卡的接口、前排和供电净距仍应向商家核实。
- 报价体检支持粘贴配置、本站 CSV/JSON、Excel 首表以及截图。识别后可以重新按关键字查找。模糊报价不能确定具体型号时，请人工确认。
- 在清单点「标为已有」可锁定并扣减采购价。也可以使用旧机升级页比较多条复用路线。每次点保存都生成独立版本。
- 游戏实测里切换不同游戏，观察两种显存容量下的低帧。报价以不同厂商具体 SKU 记录为准。请勿根据单次试算直接购买。

## 数据与边界

[电脑报价网数据说明](https://diannaobaojia.com/llms.txt) 允许按结构化接口查询。[快照统计](../docs/DATA.md)按品类列出报价时间、有价记录、已建规则、自动筛选范围和历史观测数量。报价为人民币未税渠道参考，非最终售价，不表示有库存。没有随包提供的历史可按需逐项查询。不虚构缺失记录。设置页可手动同步当前报价。在行情雷达记录个人报价时可选填已确认的优惠、运费、补税、库存和保修条件。全新到手价须主动应用，过期后重新采用渠道价。CSV 可按模板只填写要调整的行。没有全平台到手价，外设单独使用标来源的中关村在线预留样本，未纳入渠道趋势。

[扩展规则](../docs/RULES.md)中，成对内存按同型号两条计价，水冷只匹配明确的顶置冷排位，机械盘另计。自动选件只使用 data/rules.json 里带稳定 ID 且原始名称相同的记录，部分仅支持手选。含核显、主板插槽与内存、主板尺寸、机箱限长和塔高、显卡电源规划等。CPU 功耗预留、散热分档、电源下限、品牌覆盖梯队及评分为站内规则，未做全 SKU 逐台装配或质量鉴定。主板供电分级采用保守筛选策略，具体功耗限制、接口、转接线、BIOS、内存兼容性及质保以官方手册为准。未税价对比不包含税费、运费、装机与售后。评分对缺失资料给出区间，严重冲突先行提示。

[Tom’s Hardware 显卡榜](https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html) 与 [处理器榜](https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html) 取同测试套件的部分数值。同核心显卡对应测试参考，不承诺某台整机实际帧率。CPU 未直接对齐评测的数值为规则分档，仅供排序，不参加实测榜。实测专题依据 [ComputerBase 的两款 RTX 5060 Ti 对照](https://www.computerbase.de/artikel/grafikkarten/nvidia-geforce-rtx-5060-ti-8-gb-test.92401/seite-3)，2025-05-02，驱动 575.94，选取 16 项游戏。来源条件见页面链接。

预算求解在浏览器执行。按板卡、内存、机箱、散热和电源约束对可替换子组合分组，在同一组中剔除更贵又不增益的选项，最后对处理器、显卡及其他组合保留成本与效用前沿。游戏主项中 GPU 按对应测试上界归一化后开方，通用游戏权重 72%，CPU 分档权重 28%。竞技模式提高 CPU 权重至 46%，高画质单机降至 20%。第二用途按 20% 混合，权重是启发式选择，不能推导指定游戏实测帧率。创作、办公与本地模型分别使用不同的目标。方案效用与配置体检是两种不同的指标，规则见 src/engine.js。7 天价格外推用过去 7 个自然日至少 3 次实际观测的中位数。至少 20 个记录、8 次滚动验证，目标日缺价则取相邻 1 日，两种方法比较同一个实际价格。至少 6 次严格同日命中，近似日期不能超过一半，全体和严格同日误差都优于原价基线才展示区间。区间宽度参考过去绝对误差的第 90 百分位。中长期等待用手动情景计算。

## 运行环境

- 本机已验收 Python 3.14、Node 24，网页用 Vue 3、Vite 和 Three.js，图表用 SVG。新环境用 py -3 -m venv .venv，运行「安装识图依赖.cmd」，再运行 npm ci 与 npm run build。本机生成的 dist 不入库。在 pickpc 目录运行 .venv\Scripts\python.exe -B -X utf8 server.py --port 8456。
- 数据快照在 data。SQLite 记录在当前用户 %LOCALAPPDATA%\PickPC-Radar\pickpc.db，切换数据库用 PICKPC_HOME。单机模式仅允许本机访问，不能直接公网托管。切换电脑时先关闭服务，复制整个 PickPC-Radar 用户数据目录。清单按最近写入版本核对，多窗口同时改动时避免重复覆盖。
- 默认规则无需注册。本机模型选用已有 Qwen3-4B 和 llama.cpp。默认复用 %LOCALAPPDATA%\PaperWorld2\assistant 的模型文件，不访问旧书房。PICKPC_MODEL_DIR 可改为其他包含 Qwen3-4B-Q4_K_M.gguf 和 llama/llama-server.exe 的文件夹。关闭模型后可以继续操作。
- 可选云接口使用兼容 Chat Completions 的 HTTPS 服务。复制 .env.example 为 .env，配置地址、模型、密钥、人民币单价及每日预算后重启。仅显式选择、确认后才发出本次问题。服务仅允许模型返回预设意图，不让其编写价格或改变订单。超时暂保留费用预估。额度为软件端估计，不代替服务商限制。未验证真实收费云端。
- 重新导入公开报价用站内同步。打包的 sources.py 入口用于初次构建数据，开发环境中使用。不要在运行过程中手工覆盖数据文件。

## 回归检查

在 pickpc 目录运行 `node snapshot.mjs --check` 核对报价统计。程序测试使用 npm test 和 .venv\Scripts\python.exe -B -X utf8 test/service.py。
在虚拟环境中安装 Playwright 并配置 Chrome 后，运行 `.venv\Scripts\python.exe -B -X utf8 test/browser.py`，创建独立临时用户目录。浏览器测试不连接外部站点。

## 授权与参考

前端使用 Vue、Three.js、Vite（MIT）、Lucide（ISC 与相应图标许可）、fflate（MIT）。OCR 使用 [RapidOCR](https://github.com/RapidAI/RapidOCR) 及其随包推理资产，具体许可在使用的包内。图示和提示词见 public/图示说明.txt。主机造型、三维渲染、素材和本机规则属于本项目实现。重用先前自有项目的 Windows 子进程托管与模型启动代码。参考过 [pc-part-dataset](https://github.com/docyx/pc-part-dataset) 与 [OR-Tools](https://github.com/google/or-tools) 的分类和约束求解思路，没有使用这两个项目的代码或报价数据。数据供本地评估，公开发布前需另核对报价、实测与素材再分发范围。
