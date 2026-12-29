# 装机雷达前端

融合版从[仓库根目录](../README.md)启动，默认端口 8456。两边共用 [chartMath.ts](src/chartMath.ts) 的日历横轴、最近观测点选择、价格刻度和曲线路径。独立版用 [Chart.tsx](src/Chart.tsx)，融合版用原生 [RadarChart.vue](../pickpc/src/RadarChart.vue) 显示渠道观测或四渠道样例。改动图表时请同时验证两种口径，尤其是稀疏观测日、键盘操作和预测开关。

## 单独开发 React 模拟页

在仓库根目录运行 `npm.cmd --prefix backend start`，另一个终端执行 `npm.cmd --prefix frontend ci` 和 `npm.cmd --prefix frontend run dev`。打开 http://127.0.0.1:5173/ 。此入口只使用模拟数据，浏览器关注列表与融合版的本机清单独立。

单独检查使用 `npm.cmd --prefix frontend run build`。在两个服务启动后可运行 `npm.cmd --prefix frontend run smoke`。融合版回归命令见[主说明](../README.md#协作与验证)。
