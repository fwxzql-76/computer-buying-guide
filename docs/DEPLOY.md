# 部署与启动

## 融合版 · 本机使用

在完整仓库根目录运行。融合版由 Python 提供网页和 API，Vite 构建时引用同仓图表计算和选配算法，调用 Node 24 生成独立模拟快照。构建完成后 Python 可以单独提供服务。只复制 pickpc 目录会丢失依赖。

首次运行建议使用 Windows x64、Python 3.14、Node.js 24 和 npm。以下命令与根目录双击入口对应。

~~~powershell
py -3 -m venv pickpc\.venv
.\pickpc\.venv\Scripts\python.exe -m pip install -r pickpc\requirements.txt
npm.cmd --prefix pickpc ci
npm.cmd --prefix pickpc run build
.\pickpc\.venv\Scripts\python.exe -B -X utf8 pickpc\server.py --port 8456
~~~

日常双击 [启动装机雷达.cmd](../启动装机雷达.cmd)。默认地址为 http://127.0.0.1:8456/ 。启动脚本会检测共享模块变更，必要时重新构建。若服务已经在运行，更新 Python 代码后应先关闭原实例再重启。数据路径和迁移见 [存储说明](STORAGE.md)。

### 端口被占用怎么办

默认双击启动时，本机服务优先使用 8456。如果它已被其他程序占用，启动窗口会给出系统分配的空闲地址，浏览器也会打开这个地址。此时请勿用收藏夹里的旧地址。不同副本可同时运行，默认共享当前用户的本机账本。需要隔离数据时请分别设置 `PICKPC_HOME`。

- Windows 本机监听使用独占绑定。其他系统同样由操作系统直接分配备用端口。冲突时不停止原进程，不修改系统网络设置。容器仍使用固定端口和 Compose 的映射。
- 软件目录、程序版本、数据目录和首选端口相同的启动共享一个端口记录。记录保存在用户数据目录的 `ports` 下，仅保存端口号。进程锁防止连续双击抢占同一记录。重用前检查回环地址的健康接口和实例标识。失效后重新申请，原端口可用时优先返回。
- 需要独立临时地址时可运行 `.\启动装机雷达.cmd --port 0`。此模式每次都新开一个可用端口，不复用旧实例。

### 本机功能与数据

- 行情雷达的实际数据来自随仓库提供的快照和本机增量。模拟行情由 [radar.mjs](../pickpc/radar.mjs) 在构建时调用 Node 模块，无需单独启动 8787。
- 识图依赖缺失时可双击 [安装识图依赖.cmd](../pickpc/安装识图依赖.cmd)。默认规则不要求模型。可选云设置从 [pickpc/.env.example](../pickpc/.env.example) 复制到同目录的 `.env`，实际密钥不要入库。
- 本机服务校验来源并且不提供公网用户隔离。不要把它直接暴露到公网。若误打开 5173 或 8080，请改用上面的融合入口。

## 其他系统与离线入口

Windows 直接双击根目录的[启动装机雷达.cmd](../启动装机雷达.cmd)。首次会尝试安装 Python 依赖。手动步骤见前文，便于排查网络或 Python 多版本问题。PowerShell 用 `npm.cmd` 可避开系统对 .ps1 的限制，不需要放宽执行策略。

Linux 或 macOS 需 Python 3.12 及以上、venv 和 Node.js 24。根目录执行 `sh start.sh`。缺少识图依赖时可用 `sh pickpc/install-ocr.sh`。Linux 需要系统提供图形和 OpenMP 运行库，打包环境见 [Dockerfile](../pickpc/Dockerfile)。不同 CPU 架构能否安装 OCR 取决于对应的包。模型使用原生平台的 llama-server。

共同入口为 [start.py](../start.py)。参数 `--no-browser` 禁止自动打开浏览器，`--check` 只准备环境并检查导入，`--port 18546` 指定端口。事先构建后可用 `--offline` 跳过安装和构建。离线模式停用自动同步、手动联网核价和云端模型，仍可查本地已有历史。主动点击外部链接由浏览器处理。拉取新版本后，先关闭旧服务再正常启动一次，避免沿用旧页面。

### 报价服务开关

服务运行时自动核对公开的电脑报价网目录，设置页的「每日自动核价」偏好存在本机数据库。每个用户资料目录独立。以环境变量 `PICKPC_AUTO_SYNC=0` 启动时，停用自动核价，仍可手动同步。Compose 支持同名变量，修改后需重建服务。运行环境完全不访问报价源时，可用 `PICKPC_OFFLINE=1` 或启动参数 `--offline`。这些开关从运行进程读取，测试不用真实的门店、云端密钥或定时抓价。

![本机核价时间和更新设置](daily-settings.png)

## 构建 Windows 离线体验包

在 Windows x64 使用 Python 3.14 与 Node.js 24，先提交并确认要交付的版本，再从根目录执行以下命令。输出文件必须在仓库外且尚不存在。

~~~powershell
py -3.14 -B scripts/package_windows.py ..\装机雷达-Windows-x64.zip
~~~

[打包脚本](../scripts/package_windows.py)只取当前提交的源码和文档，在干净目录重新构建网页，从 [Python 官方发行页](https://www.python.org/downloads/release/python-31411/)对应的下载端点取得嵌入式解释器并核对 SHA-256，按有校验值的锁文件安装运行依赖。首次制作需要联网，解压后日常使用无需 Node 或系统 Python。请保留 runtime、pickpc 和 docs 目录。「快速体验.html」可独立打开，引用同包图片，三个下载按钮使用随包 JSON 的内嵌副本。一键检查会逐份对照原文件，避免更新清单后指南仍发旧配置。压缩包内文件校验清单可用于核对解压结果。

[Windows 包验证脚本](../scripts/verify_windows.py) 接受自己刚制作的 zip 路径和打包程序打印的 SHA-256。用已安装 Playwright 的开发解释器执行。脚本会在临时目录运行包内程序，只用于自己信任的构建，不能把来历不明的包交给它执行。

Git 仓库维护源码、数据、构建脚本与授权说明。运行库、个人用户数据与大模型都不提交到 Git。体验包只含程序运行所需资源，不含本机账本、原始报价单、真实设备信息、模型或密钥。

## 公开报价开关

本机正常启动后打开「查价」即会尝试联网。无需联盟账号。只关闭公开查价可在启动服务前执行 PowerShell 命令 `$env:PICKPC_LIVE_QUOTES='0'`，默认启用。此项读取进程环境变量。完整离线启动使用 `--offline`。容器版禁止提交自定义商品链接。[来源、缓存与录入](LIVE_PRICES.md)。

## 生成课程预览包

Windows 体验包便于直接打开网站。课程包另外保留可编辑源码、说明、两份数据库脚本、测试与公开数据。两个包应从同一个干净提交生成。

~~~powershell
py -3.14 -B scripts/package_submission.py --preview --out ..\课程验收 --installer ..\装机雷达-Windows-x64.zip
py -3.14 -B scripts/package_submission.py --check ..\课程验收\装机雷达_课程预览包.zip
~~~

[课程打包程序](../scripts/package_submission.py)只取 Git 已提交文件，拒绝已有目标、私密配置、异常路径、运行包与源码版本不一致、数据与校验记录不一致的情况。外层包有独立文件清单，解压后先读「00_先看这里.txt」。双击体验时请另行解压「离线体验」中的安装包。[打包测试](../scripts/test_submission.py)覆盖改动数据、缺少材料、假组名、重复打包和链接格式等情形。

在完整解压的课程目录中执行 `py -3 -B scripts/verify.py --files-only` 可核对源码、文档和数据。源码检查会跳过「离线体验」下的压缩包及已解压的二进制运行环境。要核对原始压缩包、内部运行文件及版本，仍要执行上面的 `--check` 命令。

待团队明确组号、组名，并核对贡献记录后，以真实的 `--group` 和 `--team` 参数代替 `--preview`，可生成「组号_组名_装机雷达.zip」。如果演示视频已经完成并获准分享，还可使用 `--video-url` 指定 HTTPS 链接。打包不会上传视频或自动发布任何文件。自行核对链接对评阅老师可见，压缩包的完整性检查不能替代播放测试。

## Docker · 默认完整版

使用 Linux 容器，在根目录执行。首次构建需要网络。容器端口为 8456，主机只映射回环端口。

~~~sh
docker compose config --services
docker compose up -d --build --wait radar
python scripts/verify-container.py --ocr
docker compose logs --tail=40 radar
~~~

打开 [装机雷达](http://127.0.0.1:8456/)。如端口被占用，可将根目录 [示例配置](../.env.example) 复制为 .env，设置 `RADAR_LOCAL_PORT=18456`，重新启动并用对应端口访问。运行验证脚本时也应在当前 shell 中设置该变量。健康检查地址为 [本机状态](http://127.0.0.1:8456/api/health)。

- 前端和模拟数据先在 Node 阶段构建，运行阶段只保留 Python、所需依赖、快照和网页。镜像不复制 .env、用户自有模型、聊天内容、个人报价与本地数据库。
- 用户库保存在命名卷 radar_home。备份前执行 `docker compose stop radar`，将容器的 /data 复制到私有位置，再执行 `docker compose start radar`。不要删除数据卷。
- 这是单用户本机部署。容器内禁用探测宿主机、从网页停止服务。多位同学使用同一 Git 仓库时，每人独立启动，个人数据不会随 Git 同步。禁止直接把主服务映射到公共网络。

[Compose profiles](https://docs.docker.com/compose/how-tos/profiles/) 用来保留团队的模拟环境。只调试模拟站时按下文显式指定服务名，避免额外启动默认主服务。

## 独立模拟版 · Docker 与公网试用

以下仅适用于原有 React 和 Node 服务。它们不包含融合版工作台、渠道快照、识图或模型功能。

仓库根目录的 [compose.yaml](../compose.yaml) 在 sim-only 配置下保留两个模拟服务。前端镜像用 Node 24 构建静态资源，由 Caddy 托管。Caddy 将同域名的 `/api/*` 请求原路径转发到 `backend:8787`。后端运行 Node 24，数据库放在独立的 Docker 命名卷里。两个服务都以非 root 用户运行，只有前端映射宿主机端口。

这套配置适合单机演示。报价和事件仍是模拟数据，装机推荐使用规则。站点没有登录限制，绑定公网后任何人都能访问。只想给合作者看时，可保留本机绑定，用下文的 SSH 隧道预览。

## 1. 先在本机验证

准备支持 Linux 容器的 Docker Engine 和 Docker Compose。建议使用 Engine 28 或更新版本，旧版本存在[回环端口可被同网段设备访问的已知限制](https://docs.docker.com/engine/network/port-publishing/)。首次构建需要联网拉取基础镜像和 npm 依赖。以下命令都在仓库根目录执行。

```sh
docker compose --profile sim-only config
docker compose --profile sim-only up -d --build --wait frontend backend
docker compose --profile sim-only ps
```

默认无须创建 `.env`。先检查输出中模拟服务的两个 `host_ip` 均为 `127.0.0.1`，防止 shell 环境变量或以前的 `.env` 改变监听范围。默认 HTTP 入口为 [http://localhost:8080](http://localhost:8080)，本机还预留了 8443 端口，默认不启用 TLS。端口冲突时可复制 [.env.example](../.env.example) 为 `.env` 并修改对应宿主机端口。

1. 打开 [健康检查](http://localhost:8080/api/health)，预期返回 JSON，其中 `status` 为 `ok`，`demo` 为 `true`。
2. 访问 [行情接口](http://localhost:8080/api/market)，再到页面里查看一款硬件的价格并生成一套 6,000 元的方案。
3. 运行 `docker compose restart backend`，等待恢复健康后刷新页面，确认原有的报价日期和价格可查。

如果服务在远程机器上且合作者已有 SSH 权限，合作者可在自己电脑上执行 `ssh -N -L 127.0.0.1:18080:127.0.0.1:8080 user@server`，替换用户名与服务器地址。保持连接后访问 [本地转发入口](http://127.0.0.1:18080)，关闭 SSH 即停止转发。

## 2. 使用域名对外开放

准备一台可运行 Docker 的公网 Linux 主机和一个可管理的域名。把代码检出到服务器的固定目录，并在服务器上完成第一步的本机验证。

1. 将域名的 A 记录指向该主机的公网 IPv4 地址。示例仅绑定 IPv4，若有 AAAA 记录，先确认对应 IPv6 地址也能正常提供该站点。
2. 让 TCP 80 和 443 可从公网到达 Caddy，检查云安全组、主机防火墙和端口占用。后端 8787、开发服务 5173 和 Caddy 管理端口 2019 均无需开放。
3. 在服务器的仓库根目录创建 `.env`，将下方 `pc.example.com` 替换为实际域名，不带协议、端口或路径。保留本机示例供开发使用，生产配置无需提交 Git。

```dotenv
RADAR_SITE=pc.example.com
RADAR_BIND=0.0.0.0
RADAR_HTTP_PORT=80
RADAR_HTTPS_PORT=443
```

核对 `docker compose --profile sim-only config` 中的域名和端口，再启动服务。Caddy 在容器内使用 [8080 和 8443 两个高端口](https://caddyserver.com/docs/caddyfile/options#http-port)，通过宿主机的 80 和 443 处理公网访问。域名解析和网络满足条件后，[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) 负责申请、续期证书和 HTTP 跳转。

```sh
docker compose --profile sim-only config
docker compose --profile sim-only up -d --build --wait frontend backend
docker compose --profile sim-only logs --tail=80 frontend backend
```

**外网验收**请在手机关闭 Wi-Fi 后打开实际域名。检查 HTTP 跳转到相同域名的 HTTPS，没有证书警告，访问 `/api/health` 得到 JSON，并完成一次查询和装机。容器启动成功不能代替外网验证。准备面向大流量推广前，补上入口限流、异常监控和费用告警。

## 3. 更新、备份和排错

- **发布前**记录当前 Git 提交和镜像版本。只更新前端可用 `docker compose up -d --build --no-deps frontend`，只更新后端可用 `docker compose up -d --build --no-deps --wait backend`。接口同时变化时先保证旧页面可用。每次发布后重跑健康检查和装机流程。
- **备份时**要复制整个数据目录。`prices` 卷挂载到后端 `/data`，数据库为 `/data/demo.sqlite`，与本机直接运行 Node 时的文件相互独立。先在仓库外创建空备份目录。低流量时段执行 `docker compose stop backend`，再用 `docker compose cp backend:/data/. /绝对路径/新备份目录/` 复制文件，随后立即 `docker compose start backend`。定期在隔离环境验证还原和写权限。
- **回退时**在原部署目录使用已验证的上一个 Git 版本重新构建发布。若数据库结构已变化，先停写并按对应版本的迁移或备份恢复，确保容器内 `node` 用户可写。保持 Compose 项目名稳定，避免误用新建的空卷。
- **停机时**使用 `docker compose --profile sim-only stop frontend backend` 保留[命名卷](https://docs.docker.com/engine/storage/volumes/)。不要附加 `-v`，这会删除报价数据以及 `caddy_data` 和 `caddy_config` 卷。证书私钥只允许受信人员访问。
- **遇到 502 时**先查看 `docker compose --profile sim-only ps` 和 `docker compose --profile sim-only logs --tail=100 backend`，确认后端健康且 `/data` 可写。若 HTTPS 失败，检查 DNS 和 TCP 80/443，再看前端日志。若误对外开放，先运行 `docker compose stop frontend`，改回本机配置并核对端口后再启动。

## 验收与边界

2026 年 12 月 30 日使用 [3fc3818](https://github.com/fwxzql-76/computer-buying-guide/commit/3fc3818c0c5599469c4b219b649391502739ea0d) 的 Git 归档重建融合服务。默认及模拟配置检查通过，服务达到 healthy，容器接口与专用健康检查返回成功。[本地运行摘要](container-verification.json)记录测试版本、环境和当次镜像 ID。此前同一轮还单独检验了以下端口覆盖、卷、识图与独立站行为。

Windows 宿主验证了启动脚本、浏览器、服务接口与隔离测试。另在一次性 Linux x86_64 虚拟机内实际构建和运行了融合版，使用 Docker Engine 29.10.2 和 Compose 5.8.1。默认 8456 和另设 18456 端口均达到 healthy，复用了同一命名卷。一条专用于验收的收藏在强制重建后仍可读，过期修订号写入被拒绝，随后清除临时数据。未使用 Windows 的个人账本。

使用默认端口时，验证脚本收到首页和数据，读取了模拟区，确认网页不能从容器里探测宿主硬件或关闭主服务。带 `--ocr` 时还会提交[公开清单样例](examples/export.png)，核对标题、处理器和显卡三项文字。软件模拟 CPU 很慢，识图按最长 480 秒等待。本次没有在 macOS、实体手机或公网 HTTPS 上验收。

健康检查只访问容器内本地地址。其 Host 使用实际发布端口，须收到正常 HTTP 状态和容器应用标志。旧检查在软件模拟 CPU 上仅导入完整请求库就曾耗时 6.63 秒，超过 4 秒超时。现由[轻量探针](../pickpc/healthcheck.py)通过回环连接验证，单次总时限 12 秒，启动宽限 35 秒。若仍显示 unhealthy，用 `docker compose logs --tail=40 radar` 先检查依赖、端口和数据目录写权限。

也实测了独立模拟站。用 `docker compose --profile sim-only up -d --build --wait frontend backend` 在同一临时 Linux 环境启动后，8080 端口的 Caddy 首页能打开，反向代理的 `/api/health` 明确标示 demo，`/api/market` 返回 37 件模拟商品。两套服务都只对本机开放。首次独立站构建遇到 esbuild 安装脚本在 overlayfs 上覆盖可执行文件时返回 ETXTBSY。两个前端的构建阶段均已改为按锁文件安装、禁用安装期脚本，再单独执行一次真实的代码转换和编译。未使用外部零售价格服务。

如需检查页面无障碍问题，在根目录执行 `python scripts/verify.py --standalone --browser --accessibility`。在新的临时配置中，对 18 页和 17 个展开状态分别检查桌面浅色与窄屏深色。静态比较、CSP、键盘行为和人工检查仍需分别评估。通过自动规则不等于获得无障碍认证。

[仓库工作流](../.github/workflows/verify.yml)在推送到 main、向 main 发起合并请求或手动触发时执行。检查快照、两套构建、Python 和 Node 测试、浏览器操作、无障碍及 Docker。CI 关闭自动同步，使用随包数据和独立测试目录，不会公开用户数据，也不会自动发布新价格。检查某次提交时请点开对应的 [Actions 运行记录](https://github.com/fwxzql-76/computer-buying-guide/actions/workflows/verify.yml)。
