# 依赖、数据和素材说明

本仓库属于多人课程项目，未代其他作者给项目整体另行颁发许可证。依赖库、图形、模型与数据各自遵循原来源条件。此清单记录实际集成范围，不能视作第三方数据的再授权。

## 主界面与共用代码

以 [pickpc 的锁文件](../pickpc/package-lock.json) 和 [独立界面的锁文件](../frontend/package-lock.json) 为版本依据。运行时前端的许可文本见 [open-source.txt](../pickpc/public/open-source.txt)，保留独立版用到的 React 声明。

| 用途 | 包和版本 | 许可 |
|---|---|---|
| 主界面 | Vue 3.5.48 及其运行时 | MIT |
| 三维预览与相机 | Three.js 0.188.0 | MIT |
| 图标 | lucide-vue-next 1.0.0、lucide-react 0.577.0 | ISC，部分图标沿用 Feather 的 MIT 条款 |
| 生成工作簿 | fflate 0.8.4 | MIT |
| 独立模拟界面 | React、React DOM 19.3.1 | MIT |
| 构建 | Vite 7.3.8、plugin-vue 6.1.2、plugin-react 5.2.0、Prettier 3.10.3 | MIT |
| 编译前作用域检查 | Acorn 8.19.2、globals 17.15.1、eslint-scope 9.1.3、estraverse 5.3.0 | 前两项 MIT，后两项 BSD-2-Clause，仅供开发时使用 |
| 本地界面检查 | axe-core 4.14.1 | MPL-2.0，仅供开发验收，未打进桌面运行页 |
| 类型与测试 | TypeScript 5.9.3、Playwright JS 1.62.1、Playwright Python 1.66.1 | Apache-2.0 |
| 后端模拟／反向代理 | Node.js 24、Caddy 2.11 | Node.js 核心 MIT 及自带依赖声明，Caddy Apache-2.0 |

## 本机服务

主依赖锁定在 [requirements.txt](../pickpc/requirements.txt)。Windows x64 离线体验包使用 [CPython 3.14.11 官方嵌入版本](https://www.python.org/downloads/release/python-31411/) 和 [19 个已固定散列的 Windows wheel](../pickpc/requirements-win-amd64.lock)。保留 Python 的 LICENSE、各安装包的 dist-info、原生依赖许可与第三方 notices。构建和检查脚本不打包开发环境。

| 软件 | 版本 | 来源与许可 |
|---|---|---|
| CPython | 3.14.11 体验包 | [Python 许可](https://docs.python.org/3/license.html)及发行包自带文件 |
| requests | 2.34.2 | Apache-2.0 |
| Pillow | 12.3.0 | MIT-CMU |
| rapidocr-onnxruntime | 1.2.3 | [RapidOCR](https://github.com/RapidAI/RapidOCR)，[Apache-2.0](licenses/rapidocr.txt)，保留原发行包内模型和说明 |
| onnxruntime | 1.31.1 | MIT，另见包内 LICENSE 和 ThirdPartyNotices.txt |
| NumPy | 2.5.4 | BSD-3-Clause 等，详见 wheel 内分组件声明 |
| opencv-python | 5.1.0.95 | Apache-2.0，另保留 LICENSE-3RD-PARTY.txt |
| openpyxl | 3.1.5 | [MIT](licenses/openpyxl.txt) |
| et_xmlfile | 2.0.0 | [MIT](licenses/et_xmlfile-mit.txt) 与[来自 Python 的部分](licenses/et_xmlfile.txt) |
| Ruff | 0.17.8，仅开发检查 | MIT |

间接依赖包含 certifi、charset-normalizer、flatbuffers、idna、packaging、protobuf、pyclipper、PyYAML、Shapely、six、urllib3。以各包内许可为准，包含 Shapely 随包 GEOS 等组件。Windows 预览包会过滤带有构建机绝对路径的命令行启动器，保留实际运行模块。

## 模型、检测和价格

- 可选本地模型来自 [Qwen3-4B GGUF](https://huggingface.co/Qwen/Qwen3-4B-GGUF)，推理服务使用 [llama.cpp](https://github.com/ggml-org/llama.cpp)。权重、推理服务和云服务密钥不随仓库及体验包分发。
- [图吧工具箱](https://www.tbtool.cn/)只作为报告来源之一。未打包图吧程序、SDK 或第三方检测工具。硬件读取方法见[我的电脑](DEVICE.md)。
- 渠道价来源为[电脑报价网](https://diannaobaojia.com/llms.txt)，引用须结合日期、币种和未税渠道参考口径。品牌售后链接见[厂商索引](../pickpc/src/support.js)，具体型号规格链接见[规则数据](../pickpc/data/rules.json)。
- 显卡、处理器研究参考 Tom’s Hardware 的[显卡榜](https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html)和[处理器榜](https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html)。显存专题引用 [ComputerBase 同套件测试](https://www.computerbase.de/artikel/grafikkarten/nvidia-geforce-rtx-5060-ti-8-gb-test.92401/seite-3)。外设资料链接在 [Extra.vue](../pickpc/src/Extra.vue)，不预填金额。
- 另外手工核对了[金英科技公开商品表](https://jinyingpc.com/index/pathway)的有限价格样本。只保留独立报价、日期、版本条件、原页链接等事实，未转载商品照片与联系人。各表地址和核对边界见[价格核对说明](PRICE_CHECK.md)。中关村在线未提供明确报价时间的链接只供查验。
- [素材说明](ART.md)列明产品概念图、硬件图集、页面截图和样例条件。图示不代替商品实物。
