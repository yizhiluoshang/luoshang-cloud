# luoshang-cloud · 落殇云

「落殇云」个人主页静态站点，纯 HTML / CSS / JavaScript 单文件实现，无构建步骤、无前端框架、无第三方运行依赖（仅引入 Google 字体与访问量统计脚本）。

> 迷茫的我看向了天空，遇见了人生中的引路灯。

## 目录结构

```
luoshang-cloud/
├── index.html      # 主页：页面结构、样式与动效 / 防御脚本（全部内联）
├── favicon.svg     # 站点图标（内嵌头像图片）
├── edgeone.json    # EdgeOne 静态托管下发的响应头规则（安全策略与缓存）
└── README.md       # 项目说明
```

## 页面功能

### 视觉与交互

- **漂浮墨粒**：前景缓慢漂移的墨点，带正弦扰动与呼吸式透明度变化。
- **鼠标 / 触摸拖尾**：跟随指针的平滑墨痕折线，沿途散布随行墨点。
- **点击墨渍**：点击页面扩散多层涟漪，飞溅墨粒，并散成「落殇」字样的文字墨点，随后回拢消散。
- **背景山峦与柔光**：背景层缓缓升起的墨色山峦与漂浮柔光。
- **联系邮箱直复制**：点击「联系邮箱」直接将 `yizhiluoshang@gmail.com` 复制到剪贴板，并弹出复制成功提示；键盘可通过 Enter 或 Space 触发。
- **访问量统计**：接入 [vercount](https://vercount.one) 的站点访问次数计数；计数仅在 HTTP/HTTPS 部署页面上报，本地 `file://` 预览不会产生访问记录。统计脚本被拦截或加载失败时，计数位置显示 `—` 作为兜底。
- **响应式适配**：移动端字号与间距自适应，并降低墨粒、山峦、柔光和点击墨渍数量；系统开启 `prefers-reduced-motion` 时关闭动画。

### 页面防御

前端层面的防护措施，用于提高直接复制、嵌入与调试的门槛：

- **禁止 iframe 嵌套**：页面被嵌入 iframe 时跳转回顶层窗口；CSP `frame-ancestors 'none'`，响应头 `X-Frame-Options: DENY`。
- **手势拦截**：屏蔽右键菜单、文本选中、拖拽、复制、剪切、拖放等事件。
- **快捷键屏蔽**：屏蔽 F12、开发者工具组合键（Ctrl/Cmd + Shift + I/J/C/K、Cmd + Option + I/J/C/K）以及页面保存、全选等快捷键。
- **调试工具探测**：通过窗口内外尺寸差阈值与 `debugger` 计时两种方式检测开发者工具；触发后显示全屏遮罩、暂停动画循环并锁定页面滚动。

> 说明：以上均为客户端防护，只能提高门槛，无法阻止通过浏览器网络面板查看源码，也不能防止禁用 JavaScript 后的访问。静态站点内不要放置敏感信息。

## 安全响应头（edgeone.json）

`edgeone.json` 在 EdgeOne 托管平台为页面下发以下响应头：

| 响应头 | 作用 |
| --- | --- |
| `X-Frame-Options: DENY` | 禁止被其他站点以框架嵌入 |
| `Content-Security-Policy: frame-ancestors 'none'` | CSP 层面禁止嵌入 |
| `X-Content-Type-Options: nosniff` | 禁止浏览器猜测资源类型 |
| `Referrer-Policy` | 限制跳转时携带的来源信息 |
| `Permissions-Policy` | 关闭摄像头、麦克风、定位等浏览器能力 |
| `Cross-Origin-Opener-Policy / Resource-Policy` | 跨域隔离策略；访问量脚本与 Google 字体为跨域资源，因此不启用 COEP 强制 CORP |
| `Strict-Transport-Security` | 强制 HTTPS |
| `Cache-Control` | HTML 不缓存；`/assets/*` 长缓存并不可变 |

## 本地预览

无需安装或构建，直接用浏览器打开即可：

```bash
# 方式一：直接打开文件
open index.html        # macOS
xdg-open index.html    # Linux

# 方式二：起一个本地静态服务（可选）
python3 -m http.server 8080
# 访问 http://localhost:8080
```

## 部署

站点为纯静态文件，可部署到任意静态托管平台；`edgeone.json` 对应 EdgeOne Pages / 静态托管的响应头配置，随站点文件一并发布即可。

## 备案与联系方式

- 备案号：湘ICP备2026024311号
- 邮箱：`yizhiluoshang@gmail.com`
- 仓库：https://github.com/yizhiluoshang/luoshang-cloud
