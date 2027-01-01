# OpenWrt · Renzic Edition (WR30U DIY 固件工厂)

面向 **小米 WR30U（改 512M 内存 + hanwckf 112M 大分区 U-Boot）** 的个人双地路由器“黄金镜像”自动构建仓库。

## 特性一览
- **全自动上游侦测**：每天北京时间 12:00 轻量比对上游 `profiles.json`、ImageBuilder 指纹与本地配方哈希；**无变化 5 秒跳过、有变化自动 2~3 分钟出包发布到 GitHub Releases**。
- **体积安全熔断**：自动校验 `sysupgrade.bin` 体积不超过 `82 MiB`，防止上游包膨胀挤爆 112M 闪存。
- **全能纯净配方**：零 `iStore` / 易有云 `fastnet` / `Vantage` / `ghfu` 弹窗 / 卖家脚本 / 重复菜单；轻量 `uhttpd` + 原生 `Design` 主题 + `OpenWrt` 标题 + 隐藏赞助外链 + 专属像素 `R` + 小猫 + `ZS` SSH 横幅 + 全部选定组件一次焊进高压缩 `/rom`。
- **安全幂等升级**：首次干净刷机自动初始化安全默认网段 `192.168.58.1`、全锥 NAT + 硬件加速 + BBR，并关闭未配置的后台服务；后续保留配置升级（`sysupgrade`）**绝不覆盖**已设好的 LAN IP、Wi-Fi、密码或运行中的服务。
- **双通道一键更新（网页端 + 命令行）**：内置原生 LuCI 页面 **「系统 -> Renzic 固件更新」**（首页零弹窗、适配深色/浅色主题、异步进度条下载）与 SSH 命令 **`renzic-upgrade`**，均直连本仓库 GitHub Releases 并强制校验 `SHA256SUMS` 与 `sysupgrade -T` 后再刷机。

## 首次启用步骤（约 2 分钟）
1. 在 GitHub 上新建一个 **Public（公开）** 空仓库，命名为 **`OpenWrt-Renzic`**（不要勾选自带 README/License）。
2. 在本目录初始化并推送到 GitHub：
   ```powershell
   git init
   git branch -M main
   git add .
   git commit -m "init: OpenWrt Renzic Edition WR30U firmware factory"
   git remote add origin https://github.com/<你的GitHub用户名>/OpenWrt-Renzic.git
   git push -u origin main
   ```
3. 推送后 Actions 会**自动触发首次构建**（约 2~3 分钟），完成后在仓库右侧 **Releases** 中即可看到 `openwrt-renzic-wr30u-sysupgrade.bin` 与 `SHA256SUMS`。

## 日常运维与双机灰度升级
- **新增/删减插件**：直接编辑 `packages.txt` 提交推送，3 分钟后自动出新版 Release。
- **国内机先灰度验证**：
  ```sh
  renzic-upgrade check
  renzic-upgrade run
  ```
- **确认稳态后再升海外机**：通过 Tailscale / WireGuard 连上海外路由执行同样两条命令即可。

> **隐私安全红线**：本仓库永远不存放任何密码、Wi-Fi 密钥、代理节点或私密配置；这些配置仅保存在路由器本地 `/etc/config/` 中，随保留配置升级自动继承。
