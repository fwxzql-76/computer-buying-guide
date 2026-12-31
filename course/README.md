# 装机雷达课程答辩

[网页评估修订与复验](../docs/WEB_REVIEW.md)。当前网站已更新，报告、幻灯片与 23 段录制素材使用原有离线案例和当时的 474 项基线。最新测试随网站另附。

**[第 09 组线下答辩材料](g09/README.md)**　[下载新版脱敏待录包](https://github.com/fwxzql-76/computer-buying-guide/releases/tag/course-09-review-576e546)。[预览带中文字幕的无声画面](https://github.com/fwxzql-76/computer-buying-guide/releases/download/course-09-audit-2a6b0db/09-Radar-Preview-NoAudio-1080p.mp4)。请按新规使用麦克风录制，正式交给老师时使用本地实名版。以下为早期工作记录，旧视频使用合成旁白，不能提交。

## 历史预览版

演示对应 [8ca3e53 版源码](https://github.com/fwxzql-76/computer-buying-guide/tree/8ca3e53)。价格采用 2026 年 12 月 30 日未税渠道快照。组号、组名、成员信息和现场分工保留空栏，贡献说明按 Git 作者记录整理。

### 历史文件

**[完整课程预览包](https://github.com/fwxzql-76/computer-buying-guide/releases/download/course-8ca3e53/Radar-course-preview.zip)** 包含视频和离线运行环境。解压后打开 `装机雷达/00_答辩入口.html`，可按章节播放。GitHub 页面上的 Code → Download ZIP 只下载仓库文件，大文件请从 [Releases](https://github.com/fwxzql-76/computer-buying-guide/releases/tag/course-8ca3e53) 取用。

| 材料 | 文件 |
| --- | --- |
| 演示视频 | [6 分 29 秒，1080p，中文字幕](https://github.com/fwxzql-76/computer-buying-guide/releases/download/course-8ca3e53/Radar-demo-1080p.mp4)　[分段旁白](复算与讲稿/视频分段讲稿.md)　[字幕文件](复算与讲稿/中文字幕.srt) |
| 答辩 | [PPT 与演讲者备注](02_装机雷达答辩.pptx)　[投影 PDF](04_答辩投影备用.pdf)　[逐页讲稿与追问](复算与讲稿/逐页讲稿与答辩追问.md) |
| 课程报告 | [Word 原件](03_装机雷达课程报告.docx)　[打印 PDF](05_课程报告打印版.pdf) |
| 核验 | [27 天同日报价](复算与讲稿/八件主机同日报价复算.csv)　[34 项专项复验](复算与讲稿/本次专项复验.txt)　[完整项目测试记录](../docs/TEST_REPORT.md) |

### 复现旧版

1. 想用[答辩入口](00_答辩入口.html)播放视频，请将 `Radar-demo-1080p.mp4` 下载到本目录，再用 Chrome 或 Edge 打开入口。
2. 若要复现片中的报价，把 [Windows x64 体验版](https://github.com/fwxzql-76/computer-buying-guide/releases/download/course-8ca3e53/Radar-Windows-x64.zip) 放进 `course/离线体验`，保持文件名不变。双击同目录的 [课堂隔离演示.cmd](离线体验/课堂隔离演示.cmd)。脚本先校验再解压到 Windows 临时目录，使用独立资料目录，不自动同步报价。使用后从设置中关闭本机服务。
3. 在“我的清单”里导入 [02 显卡过长](../docs/examples/02-显卡过长.json)，试装前后核对 23 毫米超长和 82 毫米余量。再用 [01 游戏主机](../docs/examples/01-八千元游戏主机.json) 复算预算，用 [03 旧机换卡](../docs/examples/03-只换显卡.json) 检查已有件不重复计费。

视频、完整课程包和 Windows 体验版的 SHA-256 见 [校验清单](SHA256SUMS.txt)。

仓库内的 PPT、Word、PDF 和封面由 [materials.sha256](materials.sha256) 校验。更新这些文件时先检查个人信息和文档属性，再更新对应摘要并运行 `python scripts/verify.py --files-only`。
