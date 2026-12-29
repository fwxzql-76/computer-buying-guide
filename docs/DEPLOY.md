# 单机部署与公网试用

仓库根目录的 [compose.yaml](../compose.yaml) 只运行两个服务。前端镜像用 Node 24 构建静态资源，由 Caddy 托管。Caddy 将同域名的 `/api/*` 请求原路径转发到 `backend:8787`。后端运行 Node 24，数据库放在独立的 Docker 命名卷里。两个服务都以非 root 用户运行，只有前端映射宿主机端口。

这套配置适合单机演示。报价和事件仍是模拟数据，装机推荐使用规则。站点没有登录限制，绑定公网后任何人都能访问。只想给合作者看时，可保留本机绑定，用下文的 SSH 隧道预览。

## 1. 先在本机验证

准备支持 Linux 容器的 Docker Engine 和 Docker Compose。建议使用 Engine 28 或更新版本，旧版本存在[回环端口可被同网段设备访问的已知限制](https://docs.docker.com/engine/network/port-publishing/)。首次构建需要联网拉取基础镜像和 npm 依赖。以下命令都在仓库根目录执行。

```sh
docker compose config
docker compose up -d --build --wait
docker compose ps
```

默认无须创建 `.env`。先检查第一条命令输出的两个 `host_ip` 均为 `127.0.0.1`，防止 shell 环境变量或以前的 `.env` 改变监听范围。默认 HTTP 入口为 [http://localhost:8080](http://localhost:8080)，本机还预留了 8443 端口，默认不启用 TLS。端口冲突时可复制 [.env.example](../.env.example) 为 `.env` 并修改对应宿主机端口。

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

核对 `docker compose config` 中的域名和端口，再启动服务。Caddy 在容器内使用 [8080 和 8443 两个高端口](https://caddyserver.com/docs/caddyfile/options#http-port)，通过宿主机的 80 和 443 处理公网访问。域名解析和网络满足条件后，[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) 负责申请、续期证书和 HTTP 跳转。

```sh
docker compose config
docker compose up -d --build --wait
docker compose logs --tail=80 frontend backend
```

**外网验收**请在手机关闭 Wi-Fi 后打开实际域名。检查 HTTP 跳转到相同域名的 HTTPS，没有证书警告，访问 `/api/health` 得到 JSON，并完成一次查询和装机。容器启动成功不能代替外网验证。准备面向大流量推广前，补上入口限流、异常监控和费用告警。

## 3. 更新、备份和排错

- **发布前**记录当前 Git 提交和镜像版本。只更新前端可用 `docker compose up -d --build --no-deps frontend`，只更新后端可用 `docker compose up -d --build --no-deps --wait backend`。接口同时变化时先保证旧页面可用。每次发布后重跑健康检查和装机流程。
- **备份时**要复制整个数据目录。`prices` 卷挂载到后端 `/data`，数据库为 `/data/demo.sqlite`，与本机直接运行 Node 时的文件相互独立。先在仓库外创建空备份目录。低流量时段执行 `docker compose stop backend`，再用 `docker compose cp backend:/data/. /绝对路径/新备份目录/` 复制文件，随后立即 `docker compose start backend`。定期在隔离环境验证还原和写权限。
- **回退时**在原部署目录使用已验证的上一个 Git 版本重新构建发布。若数据库结构已变化，先停写并按对应版本的迁移或备份恢复，确保容器内 `node` 用户可写。保持 Compose 项目名稳定，避免误用新建的空卷。
- **停机时**使用 `docker compose down` 保留[命名卷](https://docs.docker.com/engine/storage/volumes/)。不要附加 `-v`，这会删除报价数据以及 `caddy_data` 和 `caddy_config` 卷。证书私钥只允许受信人员访问。
- **遇到 502 时**先查看 `docker compose ps` 和 `docker compose logs --tail=100 backend`，确认后端健康且 `/data` 可写。若 HTTPS 失败，检查 DNS 和 TCP 80/443，再看前端日志。若误对外开放，先运行 `docker compose stop frontend`，改回本机配置并核对端口后再启动。

## 验证范围

默认配置、示例环境文件和公网参数均已通过 `docker compose config` 解析检查。编写时本机 Docker 引擎未运行，未实测镜像构建、Caddy 代理、容器卷持久化、证书签发或外网访问。以上验收步骤用于部署时逐项确认。
