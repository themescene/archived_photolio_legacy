# Fix Plan 1: 视频跨平台兼容性修复

> **基于**：plan2.md E5 全部完成后的缺陷修复计划
> **目标**：系统性修复视频上传/播放在 iOS WeChat、Android WeChat、HEVC 编码等场景下的全线问题

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 fixplan1.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 诊断 + 任务列表 + 当前状态）
2. **定位第一个 `[ ]` 状态的任务**（P0 → P1 → P2 → P3 顺序）
3. **用 Read 工具读取该任务标注的所有源文件**，理解当前代码上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`fix: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 fixplan1.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏现有图片上传、音频转写、报告生成、分享等功能
- 所有修改保持向后兼容（旧数据/旧文件仍可正常服务）
- FFmpeg 不可用时代码必须优雅降级（不能让上传接口挂掉）
- 每次开始任务前必须先 Read 标注的源文件，理解现状再动手

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端 Vue 3）/ `f:\xiedao\vue\demo\arbackend`（后端 Flask）
**生产服务器**：Nginx + gunicorn(gevent) + Flask，运行在 Linux (Ubuntu)
**Nginx 配置**：`/etc/nginx/sites-enabled/pianyu`
**后端服务**：`/var/www/pianyu-backend`，systemd 服务 `pianyu-backend.service`

**核心文件**：
| 文件 | 行数 | 主要职责 |
|------|------|---------|
| `arbackend/src/presentation/controllers/media_controller.py` | ~485行 | 所有媒体上传接口，含 `/api/upload-video` |
| `src/views/UploadView.vue` | ~1265行 | 媒体选择、上传、报告生成 |
| `src/components/globals/UploadDropzone.vue` | ~73行 | 文件选择 UI（含 WeChat 分离逻辑） |
| `src/components/MediaAiPanel.vue` | ~320行 | 媒体预览+帧提取+AI分析 |
| `src/views/PlayView.vue` | ~1315行 | 播放器，含视频播放 |
| `src/views/SharePlayView.vue` | 与PlayView类似 | 公开分享播放页 |
| `src/components/ShareModal.vue` | ~946行+ | 分享/编辑弹窗，编辑 Tab 目前只支持图片上传 |

---

## 根本原因诊断（2026-03-10 精确排查）

### 问题一：iPhone WeChat — 上传视频卡死

**现象**：无论视频时长/大小，iPhone 微信内上传视频必定卡死。

**根本原因**：
1. iPhone 默认录制 **HEVC (H.265)** 格式的 `.mov` 文件，即便是 30 秒短视频也可达 30-80MB
2. `_uploadAdditionalMedia()` 中直接 `fetch(formData)` 上传：
   - iOS WKWebView 必须**先将整个文件读入内存**才能开始发送
   - HEVC `.mov` 文件 metadata 解析复杂，内存分配大，WKWebView 内存压力极大
   - 无任何 `AbortController` / timeout，一旦 WKWebView 内存过载，JS 线程挂死 → 界面卡死
3. **不是格式拒绝问题，是内存+超时问题**

**关键代码定位**：
- `UploadView.vue` 第 335-344 行：`fetch('/api/upload-video', ...)` 无 timeout
- `UploadDropzone.vue` 第 49-55 行：iOS WeChat 有独立视频选择器（已做 WeChat 适配），但上传逻辑未保护

---

### 问题二：Android WeChat — 上传预览静止 + 播放无动画

**现象**：
- COMPOSE 预览视频不动（MediaAiPanel 里）
- 生成后 play 视频也不动
- 生成分享/邀请图片时图片尺寸被压缩（此问题不在本文档讨论）

**根本原因**：
Android WeChat 使用腾讯 X5 Blink 内核：
1. **X5 劫持 `<video>` 标签**：拦截并用自己的原生播放器接管，`playsinline` 在 X5 上不生效，`autoplay` 在无用户手势时被 X5 block
2. **COMPOSE 预览（MediaAiPanel）**：已有 `isWechatBrowser` 检测，WeChat 下显示 `<img>` 而非 `<video>`，但只处理了初始 `extractVideoFrame`；如果 HEVC 提取失败（`videoPosterUrls[index]` 为空），`<img src="">` 会显示空白
3. **PLAY 视图**：`<video class="video-in-slot" autoplay playsinline>` — X5 忽略 `playsinline`，视频渲染到 native 全屏播放器，`object-fit: cover` CSS 失效 → 显示静止封面

**关键代码定位**：
- `MediaAiPanel.vue` 第 212-213 行：WeChat 下 `<img :src="videoPosterUrls[activeIndex] || ''">`（空 URL 问题）
- `PlayView.vue` 第 399 行：`<video class="video-in-slot" ... autoplay playsinline>` 无 X5 属性

---

### 问题三：HEVC 视频 — 封面黑图、宽高拉伸、播放黑屏

**现象**：
- Android（Chrome/Edge/Firefox）上传 HEVC 后只有封面图
- 封面/预览被拉伸（竖屏变横屏，或横屏撑满全屏只显示一部分）
- PLAY 页面视频黑屏或加载超长时间
- 全屏后视频方向错误或被强制拉伸

**完整的错误传播链**：

```
iPhone 拍摄 HEVC .mov（竖屏9:16，实际存储横屏16:9 + rotate=90 元数据）
  │
  ↓ [上传阶段 - MediaAiPanel.vue:extractVideoFrame]
Android浏览器无法解码HEVC → video.videoWidth=0, video.videoHeight=0
  ↓
fallback: w=640, h=360（强制16:9）
  ↓
canvas(640×360).drawImage(video) → 全黑图（因为没解码成功）
  ↓
这个640×360黑图被作为"分析帧"上传到后端
  │
  ↓ [后端 - media_controller.py:upload_video]
HEVC .mov 原样存储（无转码）→ 服务器保存 HEVC 文件
  │
  ↓ [播放阶段 - PlayView.vue]
<video src="...hevc.mov"> → Android浏览器无法解码 → 黑屏
object-fit:cover 对无法解码的视频无效
  │
  ↓ [全屏 - enterVideoFullscreen]
video.requestFullscreen() → 系统播放器接管
rotation metadata（rotate=90）被浏览器忽略 → 横屏拉伸显示
```

**帧提取 fallback 的致命缺陷**（[MediaAiPanel.vue:65-70](../src/components/MediaAiPanel.vue#L65)）：
```js
// 当前（错误）:
const w = Math.min(video.videoWidth || 640, 1280)  // HEVC失败时 videoWidth=0 → 640
const h = Math.min(video.videoHeight || 360, 720)  // HEVC失败时 videoHeight=0 → 360
// 结果：竖屏9:16视频被提取成640×360黑图，AI分析识别到"黑屏"
```

**根本原因归纳**：
- **后端不转码**是所有问题的根源：`upload_video()` 直接存储 HEVC 原文件
- HEVC 编码在 iOS Safari 之外几乎所有浏览器中均不受支持
- 修复路径：后端安装 FFmpeg，上传时将 HEVC（及所有非 H.264 编码）转码为 H.264 MP4

---

### 问题四：Android Edge/Firefox — 黑屏封面 + 全屏拉伸

与问题三同根（HEVC 不支持）。额外症状：
- `markVideoError(index)` 正常触发，预览显示"视频已选中"提示，这部分已正确处理
- 但视频仍以 HEVC 格式上传到服务器，PLAY 时黑屏
- `requestFullscreen()` 后 Firefox/Edge 的全屏旋转逻辑与 Chrome 不一致，各自 bug

**关键代码定位**：
- `MediaAiPanel.vue` 第 127-129 行：HEVC 帧提取失败后 `imgBlob = null`，走"跳过帧提取"分支，视频仍被上传
- `PlayView.vue` 第 399、448 行：video 元素无 onerror 处理，无降级策略

---

### 问题五：ShareModal 编辑 — 无法追加视频

**现象**：在编辑 Tab 中无法上传视频（只有图片上传按钮）。

**根本原因**：
- `ShareModal.vue` 编辑 Tab 只有 `uploadEpisodeImage()` 函数（第 664 行），无视频上传逻辑
- `editImages` 类型为 `Array<{ image_url: string; display_order: number }>`，**缺少 `media_type` 字段**
- 即使未来添加视频 URL，保存时 `episode_patch.images` 也不含 `media_type: 'video'`，play 时被当成图片处理

---

### Nginx 视频服务

**现状**：nginx 的 `alias` 指令对静态文件**自动发送** `Accept-Ranges: bytes`（ngx_http_range_filter_module 默认行为），无需额外配置。现有 nginx config 的 `/uploads/` location 支持 range 请求，视频 seek 功能理论上可用。

**实际问题**：若视频为 HEVC，浏览器根本无法解码，seek 也没有意义。主要修复是 FFmpeg 转码。

**建议的 nginx 优化**（非 critical，但增加确定性）：
1. 添加显式 `add_header Accept-Ranges bytes;`（明确覆盖，防止未来的 nginx 升级改变默认行为）
2. 确认 `mime.types` 包含 `video/mp4 mp4;`（Ubuntu nginx 默认已包含，确认即可）

---

## 修复任务列表

### P0 阶段：关键修复（全线 HEVC 问题根治）

- [x] **P0-A** · Nginx: 添加显式 `Accept-Ranges bytes`
  - 文件：`/etc/nginx/sites-enabled/pianyu`（服务器上操作）
  - 改动：在 `location /uploads/` 块内添加 `add_header Accept-Ranges bytes;`
  - 具体 diff：
    ```nginx
    location /uploads/ {
        alias /var/www/pianyu-backend/data/uploads/;
        autoindex off;
        add_header Access-Control-Allow-Origin *;
        add_header Cache-Control "public, max-age=604800";
        add_header Accept-Ranges bytes;    # ← 新增
    }
    ```
  - 执行命令：`sudo nginx -t && sudo systemctl reload nginx`
  - 风险：**极低**（nginx 原本就支持 range，此行只是显式声明）

- [x] **P0-B** · 后端: FFmpeg 转码 HEVC → H.264 ✓ done
  - **服务器前置操作**：`sudo apt-get install -y ffmpeg`
  - **前置条件（服务器上先执行）**：`sudo apt-get install -y ffmpeg`
  - 文件：`arbackend/src/presentation/controllers/media_controller.py`
  - 改动摘要：
    1. 新增 `_get_video_codec(path)` 函数：用 `ffprobe` 检测视频编码
    2. 新增 `_transcode_to_h264(input_path, output_path)` 函数：ffmpeg 转码到 H.264 MP4
    3. `upload_video()` 中：保存原文件后，检测编码；若非 h264 则转码；转码成功后删除原文件，改用 mp4 URL 返回；转码失败则降级用原文件（不影响上传成功）
  - FFmpeg 命令参数说明：
    - `-c:v libx264 -crf 23 -preset fast`：H.264 编码，质量 23（默认，较好），快速预设
    - `-vf "scale=trunc(iw/2)*2:trunc(ih/2)*2"`：确保宽高为偶数（H.264 要求）；FFmpeg 使用 `-vf` 时**自动应用 rotation metadata**（物理旋转视频并清除 rotate 标签）
    - `-c:a aac -b:a 128k`：AAC 音频，128kbps
    - `-movflags +faststart`：将 moov atom 移到文件开头，实现 web 流式播放（边下边播）
    - `-y`：覆盖输出文件（无需交互确认）
  - 超时设置：300 秒（gunicorn timeout=120s，但 nginx proxy_read_timeout=350s，实际由 nginx 决定）
  - 降级逻辑：ffmpeg 不存在 / 超时 / 失败 → 保留原文件，正常返回（不报错）
  - 风险：**中**（需服务器安装 ffmpeg；gevent 下 subprocess 调用会占用 worker，建议生产中监控）
  - 验证：上传 iPhone `.mov`/HEVC 视频，返回 `.mp4` URL，在 Android Chrome 正常播放

---

### P1 阶段：iOS WeChat 上传保护

- [x] **P1-A** · 前端: 视频上传加 AbortController + 超时保护 + 进度提示 ✓ done
  - 文件：`src/views/UploadView.vue`
  - 改动：
    1. `_uploadAdditionalMedia()` 内视频上传 `fetch` 调用加 `AbortController`，设 timeout（180 秒）
    2. 上传开始时更新状态消息（`errorMessage.value = '视频上传中，请稍候...'`）
    3. timeout 触发时：`errorMessage.value = '视频上传超时，请压缩视频后重试（建议 30 秒以内）'`
    4. iOS WeChat 检测（`/MicroMessenger/i.test(UA) && /iPhone/i.test(UA)`）：显示专用提示 "正在上传视频，iPhone视频文件较大，请耐心等待..."
  - 注意：P0-B 完成后，服务器会转码 HEVC，iOS 用户上传后仍需等待转码时间（约 10-30 秒），总耗时增加但不会无限卡死
  - 风险：**低**（纯前端逻辑保护，不影响成功路径）

- [x] **P1-B** · 前端: UploadDropzone iOS WeChat 提示优化 ✓ done
  - 文件：`src/components/globals/UploadDropzone.vue`
  - 改动：视频选择器下方增加提示文字 "iPhone视频建议30秒以内，过长视频请先压缩"（仅 `isWechat && /iPhone/i.test(UA)` 时显示）
  - 风险：**极低**（纯 UI 文字）

---

### P2 阶段：Android 播放降级处理

- [x] **P2-A** · 前端: PlayView + SharePlayView 添加 X5 属性 + WeChat Android 视频降级 ✓ done
  - 文件：`src/views/PlayView.vue`，`src/views/SharePlayView.vue`
  - 改动：
    1. `<video class="video-in-slot">` 添加 X5 专用属性：`x5-video-player-type="h5-page"` 和 `x5-video-orientation="portrait"`（告知 X5 使用内联 H5 播放器而非全屏原生播放器）
    2. 在 `<script setup>` 增加 `isAndroidWeChat` computed：`/MicroMessenger/i.test(UA) && /Android/i.test(UA)`
    3. Android WeChat 下：如果 `videoPosterUrls` 有对应帧，显示静态图 + "点击播放" 覆盖按钮，点击后 `window.open(videoUrl)` 交给系统处理；如果无帧（HEVC 失败），显示"视频格式不兼容，请在浏览器中打开"
    4. 注意：P0-B 完成后，所有 HEVC 视频都会被转为 H.264 MP4，X5 对 H.264 MP4 的内联播放支持较好，所以这个问题的长期解法是 P0-B
  - 风险：**低中**（需测试 X5 属性对 Android WeChat 版本的兼容性）

- [x] **P2-B** · 前端: video 元素 onerror 降级（非 WeChat 浏览器 HEVC 失败处理） ✓ done
  - 文件：`src/views/PlayView.vue`，`src/views/SharePlayView.vue`
  - 改动：video 元素添加 `@error="handleVideoError"` 处理函数
    - 触发时：将当前媒体项标记为 `videoErrored`（本地 ref），在模板中切换显示封面图 + "格式不支持，点击全屏播放" 按钮
    - 封面图：使用 episode images 中的第一个非视频图片（is_cover_only 帧）
  - 注意：P0-B 完成后，HEVC 上传时已转码为 H.264，onerror 只会在极少数情况触发（如历史存量 HEVC 视频）
  - 风险：**低**

---

### P3 阶段：ShareModal 视频支持

- [x] **P3-A** · 前端: ShareModal 编辑 Tab 的 editImages 类型修复 ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 改动：
    1. `editImages` 类型从 `Array<{ image_url: string; display_order: number }>` 改为 `Array<{ image_url: string; display_order: number; media_type?: 'image' | 'video'; is_cover_only?: boolean }>`
    2. `populateEditFields()` 中从 episode.images 加载时，保留 `media_type` 和 `is_cover_only` 字段（当前代码只取了 `image_url` 和 `display_order`）
    3. `saveEdit()` 中 `episode_patch.images` 传完整字段（已有 `images: editImages.value`，只需 populate 时正确保留字段即可）
  - 风险：**低**（修复数据类型，不改 UI）

- [ ] **P3-B** · 前端: ShareModal 编辑 Tab 添加视频上传入口
  - 文件：`src/components/ShareModal.vue`
  - 改动：
    1. 在图片上传 `<input type="file" accept="image/*">` 旁边，新增视频上传 `<input type="file" accept="video/*">`（单文件，非微信环境下可合并为 `accept="image/*,video/*"`）
    2. 新增 `uploadEpisodeVideo(file)` 函数：
       - 检查文件大小（50MB 限制）
       - `fetch('/api/upload-video', formData)` 上传
       - 成功后 `editImages.value.push({ image_url: j.data.video_url, media_type: 'video', display_order: editImages.value.length })`
    3. 视频上传 loading 状态和错误提示
  - 风险：**低中**（新增功能，需测试与保存流程的端到端联通）

---

## 任务依赖关系

```
P0-A (独立，nginx 操作)
P0-B (独立，后端代码；需服务器安装 ffmpeg)
  └→ P0-B 完成后，P2 问题大幅缓解（HEVC 已转 H.264，X5 可内联播放）

P1-A (独立，前端保护)
P1-B (依赖 P1-A 完成后合并提交)

P2-A (独立，但 P0-B 完成后效果更好)
P2-B (独立，存量 HEVC 视频降级)

P3-A (独立)
P3-B (依赖 P3-A：需先修复类型)
```

---

## 服务器操作说明（给 DevOps 参考）

### 安装 FFmpeg

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
# 验证
ffmpeg -version
ffprobe -version
```

### Nginx 修改后重载

```bash
sudo nginx -t          # 测试配置语法
sudo systemctl reload nginx  # 零停机重载
```

### 部署后端代码

```bash
cd /var/www/pianyu-backend
git pull
sudo systemctl restart pianyu-backend  # 重启 gunicorn 加载新代码
# 查看日志确认无错误
sudo journalctl -u pianyu-backend -n 50 --no-pager
```

### 验证 FFmpeg 转码工作正常

```bash
# 上传一个 HEVC .mov 后，在服务器上检查
ls -la /var/www/pianyu-backend/data/uploads/<session_id>/
# 应该看到 vid_xxxxxxxx.mp4（已转码），无 .mov 文件（已删除）
```

---

## 当前状态

**已完成**：
- P0-B — `arbackend/src/presentation/controllers/media_controller.py`：FFmpeg H.264 转码逻辑
- P1-A — `src/views/UploadView.vue`，`_uploadAdditionalMedia()` 视频上传：
  - 上传开始时显示 `'视频上传中，请稍候...'`（iOS WeChat 显示专用文案）
  - `AbortController` + 180s timeout，超时后 `errorMessage = '视频上传超时，请压缩视频后重试（建议 30 秒以内）'`
  - 上传成功后清除 errorMessage
  - timeout/AbortError 与其他网络异常分离处理，不影响外层 catch

**待完成（下次手动执行）**：
- P0-A — nginx 服务器手动操作（见下方说明）
- P3-A — `src/components/ShareModal.vue`：editImages 类型修复（已完成）

- P1-B — `src/components/globals/UploadDropzone.vue`：
  - 新增 `isIosWechat` computed（MicroMessenger + iPhone）
  - iOS WeChat 微信视频选择器下方显示警示文字"iPhone视频建议30秒以内，过长视频请先压缩"（黄色 `.upload-hint-warn`，深色/浅色主题均适配）

- P2-A — `src/views/PlayView.vue` + `src/views/SharePlayView.vue`：
  - script：新增 `isAndroidWeChat`、`currentVideoPoster`（取 episode 中 `is_cover_only` 帧）、`openVideoInBrowser`
  - 模板（竖屏+横屏共 4 处）：`isAndroidWeChat` 时显示封面图+点击播放覆盖层（或兼容性提示）；否则正常 `<video>` 加 X5 属性
  - `<video>` 新增 `x5-video-player-type="h5-page"` + `x5-video-orientation="portrait"`
  - CSS：`.android-wechat-*` 系列样式

- P2-B — `src/views/PlayView.vue` + `src/views/SharePlayView.vue`：
  - script：新增 `videoErroredUrls`（ref Set）、`handleVideoError`（新建 Set 触发响应）、`isCurrentVideoErrored` computed
  - 模板（竖屏+横屏共 4 处）：`<video v-else>` 改为 `<template v-else>` 包裹 video + error 覆盖层
  - video 元素加 `@error="handleVideoError"`；错误时叠加 `.video-load-error` div（封面图 + 全屏播放按钮）
  - CSS：`.video-load-error`、`.video-error-play-btn`

**下一次触发"读 fixplan1.md 然后执行"**：P3-B — ShareModal 编辑 Tab 添加视频上传入口。
- 文件：`src/components/ShareModal.vue`

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
