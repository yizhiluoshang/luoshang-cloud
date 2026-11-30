# luoshang-cloud · 落殇云

「落殇云」个人主页静态站点。页面为纯 HTML / CSS / JavaScript，无构建步骤、无前端框架；第三方资源仅保留 Google 字体与 vercount 访问量统计脚本。

> 迷茫的我看向了天空，遇见了人生中的引路灯。

## 目录结构

```text
luoshang-cloud/
├── index.html              # 页面骨架、SEO/JSON-LD、安全策略与资源引用
├── assets/
│   ├── styles.css          # 布局、动效、响应式与可访问性样式
│   └── app.js              # Canvas 粒子、交互、复制邮箱、访问量兜底与页面防御
├── favicon.svg             # 站点图标（内嵌头像图片）
├── edgeone.json            # 静态托管响应头规则：安全策略与缓存
└── README.md               # 项目说明
```

## 性能与工程优化

- **资源拆分**：HTML、CSS、JavaScript 分离，便于浏览器并行加载、独立缓存和长期维护。
- **高清屏适配**：Canvas 按 `min(devicePixelRatio, 2)` 设置物理像素，并使用 CSS 像素坐标绘制，避免高分屏下粒子、山峦和柔光错位。
- **空闲暂停动画**：指针静止、拖尾和点击墨渍都结束后停止 `requestAnimationFrame`；指针移动、点击或页面重新可见时再唤醒。
- **隐藏页面停止渲染**：`visibilitychange` 触发时取消动画循环，后台标签页不再消耗 Canvas 资源。
- **统一 Pointer Events**：鼠标与触摸合并为 `pointermove` / `pointerdown`，减少重复事件处理和坐标换算。
- **移动端减负**：按屏幕宽度和面积降低墨粒、山峦、柔光及点击墨渍数量；移动端关闭画布模糊滤镜。
- **静态降级**：系统开启 `prefers-reduced-motion` 时只绘制一帧静态背景，不持续运行动画循环。
- **资源缓存**：`/assets/*` 在响应头中使用长缓存；HTML 不缓存，保证更新及时生效。

## 页面功能

### 视觉与交互

- **漂浮墨粒**：前景缓慢漂移的墨点，带正弦扰动与呼吸式透明度变化。
- **指针拖尾**：跟随鼠标或触摸的平滑墨痕折线，沿途散布随行墨点。
- **点击墨渍**：点击页面扩散多层涟漪，飞溅墨粒，并散成「落殇」字样的文字墨点，随后回拢消散。
- **背景山峦与柔光**：背景层缓缓升起的墨色山峦与漂浮柔光。
- **联系邮箱直复制**：点击「联系邮箱」直接复制 `yizhiluoshang@gmail.com`，并显示成功提示；键盘可通过 Enter 或 Space 触发。
- **访问量统计**：接入 [vercount](https://vercount.one) 的站点访问次数计数。计数仅在 HTTP/HTTPS 部署页面上报，本地 `file://` 预览不会产生访问记录；脚本加载失败、接口不可用或超时后，计数位置显示 `—` 作为兜底。
- **响应式适配**：移动端字号、间距和粒子数量自适应；桌面端与手机视口均已做冒烟测试。

### 可访问性与 SEO

- 主体使用 `<main>`，页脚使用 `<footer>`，Canvas 标记为 `aria-hidden`。
- 邮箱按钮提供 `aria-label` 和键盘操作支持；提示气泡与访问量区域使用 `aria-live`。
- 配置 canonical、Open Graph、Twitter Card、`robots`、主题色和 Person 类型 JSON-LD。

### 页面防御

前端防护用于提高直接复制、嵌入和调试的门槛：

- **禁止 iframe 嵌套**：页面被嵌入 iframe 时跳转回顶层窗口；响应头与 CSP `frame-ancestors 'none'` 同时禁止嵌入。
- **手势拦截**：屏蔽右键菜单、文本选中、拖拽、复制、剪切、拖放等事件。
- **快捷键屏蔽**：屏蔽 F12、开发者工具组合键以及页面保存、全选等快捷键。
- **调试工具探测**：通过窗口内外尺寸差阈值与 `debugger` 计时检测开发者工具；触发后显示全屏遮罩、暂停动画循环并锁定页面滚动。

> 说明：以上均为客户端防护，只能提高门槛，无法阻止通过浏览器网络面板查看源码，也不能防止禁用 JavaScript 后的访问。静态站点内不要放置敏感信息。

## 安全响应头（edgeone.json）

`edgeone.json` 在静态托管平台为页面下发以下策略：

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

无需安装或构建：

```bash
# 方式一：直接打开文件
open index.html        # macOS
xdg-open index.html    # Linux

# 方式二：本地静态服务
python3 -m http.server 8080
# 访问 http://localhost:8080
```

## 部署

站点为纯静态文件，可部署到任意静态托管平台；`edgeone.json` 对应静态托管的响应头配置，随站点文件一并发布即可。

## 备案与联系方式

- 备案号：湘ICP备2026024311号
- 邮箱：`yizhiluoshang@gmail.com`
- 仓库：https://github.com/yizhiluoshang/luoshang-cloud
