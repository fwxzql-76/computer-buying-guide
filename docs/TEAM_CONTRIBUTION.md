# 协作和迭代记录

本页只根据公开提交归纳工作范围。Git 作者标识不能证明实际工时、独立完成比例或组长身份。姓名、组长、课程报告作者和演示分工由团队在答辩前按真实情况核定。没有补写未经确认的会议或代替成员提交。

## 已有可核对记录

| 工作 | 可核对的作者标识 | 证据 |
|---|---|---|
| 初始需求、行情看板、模拟行情库、新旧件预算算法、两服务部署 | fwxzql-76 | [初版](https://github.com/fwxzql-76/computer-buying-guide/commit/66cc61eb3a693dae2be9366242b31e6a3478125c)，frontend、backend 和扩展数据库设计 |
| 工作台、约束求解、OCR、三维和本地数据方案合并 | xiaoai | [合并](https://github.com/fwxzql-76/computer-buying-guide/commit/c72199fd8647cca900f7bbd84b9476bba4f92721) |
| 首页、截图、数据统计和说明归一 | xiaoai | [文档与数据](https://github.com/fwxzql-76/computer-buying-guide/commit/a0c995c1329fc486299712245579dbf800cb1c37) |
| 需求与报价修复、检测、规格与实价规则扩充 | xiaoai | [需求](https://github.com/fwxzql-76/computer-buying-guide/commit/5c4923262a16a4e8b9d1ac0e8375f69a0d665fcb)、[设备](https://github.com/fwxzql-76/computer-buying-guide/commit/dbaabc3e78eeee15e9807f2e9a6e07ae0beb89a5)、[规则](https://github.com/fwxzql-76/computer-buying-guide/commit/3bc4bd3e04bd8808b04cabd51c700ec8a6cd2237) |
| 共用日期图表、模拟样例构建、零售与清单版本 | xiaoai，复用初版团队代码 | [图表](https://github.com/fwxzql-76/computer-buying-guide/commit/7ffa21c14551d1f819cbaa7b3f26767916684d17)、[零售](https://github.com/fwxzql-76/computer-buying-guide/commit/88d3c822d4af1f4f3555d7f262288e94211720b8) |
| 顾问、界面、回归测试与部署 | xiaoai | [工具](https://github.com/fwxzql-76/computer-buying-guide/commit/8bf9f64b670e2d32cc413fca9bd11ebc70b5cb20)、[界面](https://github.com/fwxzql-76/computer-buying-guide/commit/f06b7d47d702843c2fbf598b86d75108d75fe2a5)、[启动](https://github.com/fwxzql-76/computer-buying-guide/commit/86a3e35e69b7f993d7189d25934f431fed51c531) |
| 性能复核、可见编号、迁移与离线分发 | xiaoai | [复核](https://github.com/fwxzql-76/computer-buying-guide/commit/1c64b91003e6714e9904e7df3b4e7caf7451bf4e)、[体验包工具](https://github.com/fwxzql-76/computer-buying-guide/commit/c6026f34a1d0564fdfa5bb4b467b5ed914632f12) |

与上述基线配套的后续增量包括[专业卡与模型显存](https://github.com/fwxzql-76/computer-buying-guide/commit/bdaf648ba30446da92e3c0d7d259c1c71fe75f86)、[DXGI 专用显存识别](https://github.com/fwxzql-76/computer-buying-guide/commit/bb63cb71f89a4c5c39fdd27de1e958a71a2c98a0)和[门店整单比价](https://github.com/fwxzql-76/computer-buying-guide/commit/f18bb736146d9423811ad9260a8c2df2b5c965ea)。这些功能的主要手动验收点是专业卡必须单独授权、显存不能重复累加、缺报门店不能以小计参加整机排名。

本轮使用 AI 辅助阅读评审材料、编写与重构代码、生成测试和核对界面。团队仍需理解并能解释关键代码、复现实验及其限制。报价、实测与模块许可不依赖模型口述。

## 本轮可核对的实现

- [报价校验、顾问与跨端识图](https://github.com/fwxzql-76/computer-buying-guide/commit/6db3cec947874f16f1f5632a4d9f73f3aefff588)由 xiaoai 提交。复现时先看报价单价与缺货状态的校验，再试「帮我换一个更好的处理器」。
- [核价页与预算压力测试](https://github.com/fwxzql-76/computer-buying-guide/commit/2afc4b2e2fbd39be52e6b3d8618425275305384a)由 xiaoai 提交。检查不同日期的最低价不会拼出一套采购价。
- [冲突修复和三维试装](https://github.com/fwxzql-76/computer-buying-guide/commit/99e06bd48d01f58fd899b35ecec99642fa97a2fd)由 xiaoai 提交。指定保留显卡后检查机箱建议与撤销结果。
- [课程预览包与版本校验](https://github.com/fwxzql-76/computer-buying-guide/commit/5977442887f6142acda7e430cf41f6c477ce6dd5)由 xiaoai 提交。检查内外层清单、源码和两份建表脚本。运行环境和个人数据分开处理。
- [多店拆单](https://github.com/fwxzql-76/computer-buying-guide/commit/a62d91fb29dd1f6ee591db82ad08d333bb27f0b6)与[分项核算](https://github.com/fwxzql-76/computer-buying-guide/commit/39e8a596f16a225a34351f754850fc11c3ffee73)由 xiaoai 提交。用 30 元差额和有门槛的优惠检验是否应暂停比较。
- [Linux 健康检查](https://github.com/fwxzql-76/computer-buying-guide/commit/2aedaba3784f7cec8f5f10f2b14edd30ad194e71)与[设备、键盘和手机界面](https://github.com/fwxzql-76/computer-buying-guide/commit/2cf21f2d8b5bfeb0198620a8020174036e13c19a)由 xiaoai 提交。运行范围见[部署说明](DEPLOY.md)。
- [型号防误配](https://github.com/fwxzql-76/computer-buying-guide/commit/f34faf01554f240a3de31dd4ee874cb40e8e596d)与[按日期核价](https://github.com/fwxzql-76/computer-buying-guide/commit/dd60c62e2b2c41fc13ce2443f288492d968fe39b)由 xiaoai 提交。可核查完整目录名称和 29 条上一报价差异。
- [旧件升级](https://github.com/fwxzql-76/computer-buying-guide/commit/01ef485853b7ccbe15313e7a45102e73a570574e)与[小额预算回导](https://github.com/fwxzql-76/computer-buying-guide/commit/3fc3818c0c5599469c4b219b649391502739ea0d)由 xiaoai 提交。复现实例见[三份清单](examples/README.md)。
- [本机端口隔离与重复启动](https://github.com/fwxzql-76/computer-buying-guide/commit/a85aa6997986784da999c197bfb32fc67ad6bc2b)由 xiaoai 提交。先启动一份程序，再从另一目录启动并重复双击，核对网址及关闭行为。
- [每日核价与三维交互](https://github.com/fwxzql-76/computer-buying-guide/commit/5a79f9dd833ed9fa398abb6a74292742ae70ad42)由 xiaoai 提交。复查目录变动、核价模板、失败重试和窄屏三维操作。
- [持续集成](https://github.com/fwxzql-76/computer-buying-guide/commit/485c9186aadfdc49044eae02e15f7d5bb099b48e)由 xiaoai 提交。实际运行结果以每次提交对应的 Actions 页面为准。
- [逐项复验、价格依据和工作台](https://github.com/fwxzql-76/computer-buying-guide/commit/a7297e2231a0e6fce5918bb17cae26ce8fd6e730)由 xiaoai 提交。新增同条件比价、跳价分档、核价记录、离线简报、五组导航、低帧率降档与对应回归。查看[评委和使用者验收矩阵](REVIEW_MATRIX.md)。

这些标识只来自仓库，不能代替组长、真实姓名、现场演示或未提交工作量的确认。预览包保留待定组号与组名，验收后可由团队按实际情况补齐。

## 两边如何继续开发

建议维护行情的同学负责数据源、价格条件、模拟模块和图表计算，维护装机功能的同学负责约束、界面、检测与本机服务。改动共同模块时由双方用同一条真实清单和一条四平台样例复核。技术说明随功能更新。现场讲解可分别演示行情可信度和预算求解，交接点是从清单进入比价后重新核价。

| 要改什么 | 先看 | 联动验收 |
|---|---|---|
| 公开报价和字段 | [sources.py](../pickpc/sources.py)、[规则说明](RULES.md) | 统计、缺价、手选限制、历史交集 |
| 日期轴与交互 | [共用计算](../frontend/src/chartMath.ts) | 独立看板与主站，键盘和小屏 |
| 模拟新旧件 | [模拟选配](../backend/src/build.mjs) | 未税基准不能被样例价覆盖，试转真实清单 |
| 实价推荐 | [规则引擎](../pickpc/src/engine.js) | 自动、手选、升级、顾问与决策模拟的金额 |
| 用户存储 | [建表](../pickpc/schema.sql)、[存储说明](STORAGE.md) | 旧状态兼容、双窗口保存冲突、私有备份 |

## 在 main 上协作

1. 开始前核对远端仓库和分支。先看本地状态，获取远端最新记录。若同学有新提交，读完差异再在最新版本上工作。保留本地未提交内容。
2. 优先按功能分开提交。只暂存本次改动，检查有无数据库、密钥、私人截图、检测报告、同步缓存或运行库。更新相关文档、样例和统计。
3. 运行[验收命令](../README.md#协作与验证)。推送前再次获取远端，如有并发更新则整合后复测。使用普通推送，不改写远端历史。
4. 推送后比较远端与本地提交号，回读首页、数据和必要文件。命令结果不确定时先回读，不重复发布。SourceTree 中应看到 main 和 origin/main 指向同一提交。

可用 `git log --oneline --decorate --graph main` 查看真实演进记录，`git show --stat 提交号` 查看特定改动。
