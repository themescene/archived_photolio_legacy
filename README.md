# 画匣子 — 前端

基于 Vue 3.5 + TypeScript + Vite 7 + Pinia 构建。用户拍一张图、说几句话，AI 把它变成一段有温度的文字，最终生成可分享的年度故事。还支持 NFC UID Mirroring 碰一碰直链展播（视频/音频/文件/图文）、群组协同创作等玩法。对联默契挑战代码保留，暂时隐藏（节日活动已过期）。

---

## 目录结构

```
annualreport/
├── src/
│   ├── main.ts                   # 应用入口，挂载 Vue + Pinia + Router
│   ├── App.vue                   # 根组件，包含路由出口和全局加载遮罩
│   │
│   ├── views/                    # 页面级组件（路由直接映射）
│   │   ├── UploadView.vue        # ★ 主页面（HOME / UPLOAD / COMPOSE 三状态机 + 三 Tab 内容区）
│   │   ├── PlayView.vue          # 年度报告播放器页面（支持群组章节导航 + 合并报告目录）
│   │   ├── SharePlayView.vue     # 分享链接对应的只读播放页（支持邀请入组）
│   │   ├── GroupView.vue         # 群组片语集列表页（/group/:groupId）
│   │   ├── MySharesView.vue      # 片语库（已登录时，仅个人片语；支持多选合并）
│   │   ├── NfcVideoView.vue      # NFC 直链展播页（视频/音频/文件三模式 + NFC UID 绑定模式）
│   │   ├── NfcUidLandingView.vue # NFC UID 落地页（/share/?uid= 入口，首次→绑定流程，已绑→内容）
│   │   ├── CoupletGameView.vue   # 对联默契挑战 — 游戏主页（暂时隐藏，代码保留）
│   │   └── CoupletDisplayView.vue# 对联展示页（/couplet/:shareId）
│   │
│   ├── components/
│   │   ├── globals/              # 全局/可复用组件
│   │   │   ├── PageHeader.vue    # 主标题 "画匣子" + 打字机副标题
│   │   │   ├── Buttons.vue       # 顶部导航栏（返回键 + 亮暗切换，含 auth slot）
│   │   │   ├── NewPianyuCard.vue # "新建片语" 操作卡片
│   │   │   ├── MoreModesCard.vue # "更多玩法" 展开卡片（原图模式、NFC、对联入口）
│   │   │   ├── UploadDropzone.vue# 媒体上传区（图片 + 视频，iOS WeChat 适配）
│   │   │   └── Notification.vue  # 全屏加载遮罩
│   │   ├── auth/
│   │   │   └── AuthControl.vue   # ★ 登录/注册面板 + 用户菜单（头像/下拉）
│   │   ├── CollectionCard.vue    # ★ 单个片语卡片（带背景图、标题、作者名）
│   │   ├── GroupFolderCard.vue   # 群组文件夹卡片（显示群组名 + 人数标签）
│   │   ├── ShareModal.vue        # ★ 片语编辑/协同编辑弹窗（文风切换、ASR、邀请入组、视频上传）
│   │   ├── ComprehensiveShareModal.vue # 综合分享弹窗
│   │   ├── InviteEditModal.vue   # 邀请编辑弹窗
│   │   ├── InviteViewModal.vue   # 邀请查看弹窗
│   │   ├── MediaAiPanel.vue      # 媒体预览 + 帧提取 + AI 分析面板
│   │   ├── CommentSection.vue    # 播放器评论区
│   │   ├── ShareCard.vue         # 分享卡片组件
│   │   ├── SvgIcon.vue           # SVG 图标通用组件
│   │   ├── templates/            # 播放器模板卡片（10种主题）
│   │   │   ├── WoodenBoxCard.vue # ★ 默认：拟物木匣（含 3D 翻页效果 + 黄铜铭牌）
│   │   │   ├── FoodCard.vue      # 美食主题
│   │   │   ├── WorkCard.vue      # 工作主题
│   │   │   ├── SportsCard.vue    # 运动主题
│   │   │   ├── EntertainmentCard.vue  # 娱乐主题
│   │   │   ├── HobbyCard.vue     # 爱好主题
│   │   │   ├── ReflectionCard.vue    # 反思主题
│   │   │   ├── PixelSurfCard.vue # 像素冲浪主题
│   │   │   ├── ValentineCard.vue # 情人节/表白/情侣场景
│   │   │   └── TravelVlogCard.vue # 户外旅游 Vlog 风
│   │   └── icons/                # SVG 图标组件
│   │
│   ├── stores/                   # Pinia 状态管理
│   │   ├── report.ts             # ★ 核心：多轮次数据、API 调用、缓存
│   │   ├── auth.ts               # 用户认证（注册/登录/Token）
│   │   ├── couplet.ts            # 春联游戏状态机
│   │   ├── theme.ts              # 亮色/暗色主题切换
│   │   └── loading.ts            # 全局加载状态
│   │
│   ├── composables/
│   │   ├── usePlayer.ts          # 播放器逻辑（音频时间轴、图片/视频轮播、jumpToEpisode）
│   │   ├── useRecorder.ts        # ★ 录音逻辑：MediaRecorder + 静音检测（15s 自动警告）
│   │   ├── useSegmentEditor.ts   # 段落着色编辑器（contenteditable + 文风缓存）
│   │   ├── useShareExport.ts     # 分享图片导出（html-to-image，iOS WebView 兼容）
│   │   ├── useThumbnailCache.ts  # IndexedDB 缩略图两阶段缓存（7天有效期）
│   │   └── useLightbox.ts        # 图片灯箱查看器
│   │
│   ├── services/
│   │   └── coupletService.ts     # 智谱 AI 春联 API 服务
│   │
│   ├── constants/
│   │   ├── api.ts                # API_BASE / VIDEO_API_BASE 常量
│   │   └── editor.ts             # 编辑器常量
│   │
│   ├── router/
│   │   └── index.ts              # 路由配置
│   │
│   ├── types/
│   │   └── index.ts              # ★ 全局 TypeScript 类型定义
│   │
│   ├── styles/                   # 独立 CSS 文件
│   │   ├── UploadView.css
│   │   ├── ShareModal.css
│   │   ├── CoupletGameView.css
│   │   ├── auth/login.css
│   │   └── globals/
│   │       ├── header.css
│   │       └── buttons.css
│   │
│   └── assets/                   # 静态资源
│       ├── bg1.jpg / bg2.jpg / bg3.jpg
│       ├── main.css / base.css
│       ├── icon-mute.svg / icon-unmute.svg
│       ├── logo.svg / logo2.svg / user-avatar.svg
│       ├── wechat.svg / QQ.svg / feishu.svg / rednote.svg
│       ├── devwechat.png
│       └── icons/                # 其他 SVG 图标
│
├── public/
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

---

## 功能概览

### 核心 — 片语创作

用户上传照片/视频 + 录音/打字 → AI 分析 → 生成年度报告 → 分享/协同编辑

- **多轮次录制**：每次一张图 + 一段音频/文字，可多轮叠加
- **多媒体上传**：图片（双版本压缩）+ 视频（HEVC 自动转码 H.264）
- **10 种模板主题**：wooden_box（默认 · 拟物木匣含 Polaroid 叠层 3D 翻页）/ food / work / sports / entertainment / hobby / reflection / pixel_surf / valentine（情侣/表白 · 粉色渐变）/ travel_vlog（旅行/户外 · 胶片 Vlog 风）
- **图片翻页交互**：移动端触摸左右滑动；桌面端鼠标悬停图片左/右边缘显示箭头区域（cursor 变为 `w-resize`/`e-resize`），不占用屏幕空间
- **文风切换**：家书 / 独白，AI 流式重写
- **群组协同**：邀请链接 → 加入群组 → 各自新建片语 → 群组播放
- **合并报告**：在片语库中多选合并，生成带目录导航的长报告

### 更多玩法

| 玩法 | 说明 |
|------|------|
| **NFC UID Mirroring 碰一碰** | NTAG 213/215/216 芯片写入 `https://pian-yu.com/share/?uid=00000000000000`，芯片出厂烧录的 7 字节 UID 在传输时自动替换占位符（NXP UID Mirroring 技术）。首次扫描：后端自动注册空壳→前端跳转绑定流程；再次扫描：直接播放已绑定内容。支持绑定视频/音频/文件直链或图文画匣子。 |
| **NFC 直链展播** | 手动模式：上传视频/音频/文件 → 生成直链 → 写入 NFC 标签。三模式：视频（H.264 转码）、音频（50MB）、文件（200MB）。多端同步，数据存服务器。 |
| **对联默契挑战** | *(代码保留，暂时隐藏)* 用户A上传照片 → AI 生成上联 → 分享给好友 → 用户B上传照片 → AI 对下联+横批 → 展示完整春联 |
| **原图模式** | 图片不压缩，保留完整画质上传 |

---

## 核心页面说明

### UploadView.vue — 主入口

当路由携带 `?preset=<14位NFC UID>` 参数时（`isNfcUidPreset` computed），隐藏「更多玩法」区域（含 NFC 按钮），防止在 NFC 绑定流程中嵌套进入 NFC 模式形成套娃。对联默契挑战入口已注释隐藏（代码保留，供下次节日活动启用）。

内部用一个状态机管理三个视图：

| 状态 | 说明 |
|------|------|
| `HOME` | 主页，打字机标语 + "新建片语" + 三 Tab 内容区 |
| `UPLOAD` | 图片选择页 |
| `COMPOSE` | 创作页，图片预览 + AI 评论 + 引导问题 + 录音/打字输入 |

HOME 三 Tab：

| Tab | 内容 |
|-----|------|
| **我的片语** | 当前用户的纯个人片语 |
| **活动** | 对联挑战记录、节日活动 |
| **群组·片语集** | 用户所在的所有群组 |

**录音安全机制**：录音/ASR 进行中时按钮自动 disabled，`useRecorder` 内 15 秒静音自动停止。

### PlayView.vue / SharePlayView.vue — 播放器

- 群组章节导航：`share.group_id` 非 null 时，上下章在群组成员间跳转
- 合并报告目录：`reportData.chapters` 存在时，右上角目录按钮 → 底部面板跳转
- 竖屏：卡片 → 评论区 → 控制栏（底部固定）
- 横屏：卡片铺满（左图58% + 右文42%）→ 评论区注入模板 `text-section` slot → 控制栏 fixed
- 视频 HEVC 降级：Android WeChat 显示封面+点击播放覆盖；非 WeChat 浏览器 HEVC 失败时显示降级 UI
- **图片翻页导航**：`.image-nav-hover` 覆盖图片区域（横屏限制 `right: 42%` 不超出图片范围），移动端 `pointer: coarse` 时隐藏，桌面端悬停图片边缘显示。浮动图片计数器（`.img-counter-floating`）竖屏固定右上角，横屏定位在图片区左侧
- **模板评论区主题**：`.play-container` 挂 `tpl-${template_id}` 类，横屏通过 `:deep(.comment-section)` 穿透覆盖背景色（`transparent`，由模板自身背景显色）；竖屏评论区直接在 `.portrait-scroll` 内（`portrait-scroll.tpl-{id}` 复合选择器 + `!important`）覆盖为对应主题色

**模板设计要点**

| 模板 | 特色 |
|------|------|
| `wooden_box` | 木盘（inset 多层阴影 + 极淡木纹渐变），Polaroid 叠层照片堆，`<Transition mode="out-in" :key>` 3D 翻页，纸质卡片文字区，暖木色评论区 |
| `valentine` | 粉色渐变背景，浮动爱心动画（`@keyframes floatUp`），脉冲心形图标，暗色模式深玫瑰色系 |
| `travel_vlog` | 胶片穿孔边框（`.film-strip` + `.perforation`），位置徽章（SVG 定位 pin），VLOG 标签 + 虚线路线分割，60/40 横屏分割

### NfcVideoView.vue — NFC 直链展播 / UID 绑定

三种上传模式（视频/音频/文件）+ 图文模式（跳转 UploadView）。历史记录同时存 localStorage 和服务器（通过 `/api/save-share` + `group_id: '__nfc__'`），实现多端同步。NFC 记录不会出现在画匣子主页（后端 `group_id` 过滤 + 前端 `NFC视频:/NFC音频:/NFC文件:` 标题前缀过滤双重保证）。历史列表支持内联播放：视频/音频点击展开播放器，文件点击下载。

**NFC UID 绑定模式**（`/nfc-video?uid=<UID>`）：

- 页面顶部显示蓝色 UID 横幅，提示用户正在为哪枚芯片绑定内容
- 新增「图文」Tab（绿色，仅 uid 模式显示）：跳转到 `/?preset=<uid>` 的图文上传流程
- 「更多玩法」区域和「修改NFC匣子」面板在 uid 模式下隐藏（避免套娃）
- 上传完成并绑定成功后：显示全屏成功遮罩 → 1.5s 后重定向回 NfcUidLandingView，再次扫描即可直接播放
- `onMounted` 会先查询 `/api/nfc/<uid>` 状态，若已绑定则直接跳转到内容（防止重复绑定）

**修改NFC匣子**（仅手动模式 `/nfc-video` 显示）：

- 输入碰一碰链接（支持 `?uid=` 和 `?uid04XX` 两种 NXP 格式），解析 UID → 调用 `/api/nfc/<uid>/reset` 重置 → 跳转到绑定流程

### NfcUidLandingView.vue — NFC UID 落地页

路由 `/share/`，处理芯片写入的 URL（`?uid=<14位hex>` 或因 NXP Mirroring 偏移误设产生的 `?uid<14位hex>` 无等号格式）。

- 首次扫描（`status: empty`）：写 localStorage `pianyu_active_preset=<uid>` → 跳转 `/nfc-video?uid=<uid>` 进入绑定流程
- 已绑定（`status: filled`）：
  - `bound_type === 'nfc'`（直链）→ `window.location.replace(bound_url)` 直接打开媒体
  - 春联 → 跳转 `/couplet-game/<gameId>`
  - 图文画匣子 → 跳转 `/share/<shareId>`

---

## 状态管理（Stores）

### report.ts — 核心 Store

```
sessionId        # 会话 ID
rounds[]         # 多轮次数据
currentRound     # 当前编辑轮次
reportData       # 生成的报告数据
selectedStyle    # 文风：'家书' | '独白'
```

主要 API：`analyzeImage` → `processCurrentRound` → `generateReport` → `saveShare`

### auth.ts — 认证

Token 存 localStorage，`fetchMyShares()` 拉取个人片语。

### couplet.ts — 春联状态机

`UPLOAD_A → PREVIEW_A → SHARE → VIEW_HINTS → GUESS_B → PREVIEW_B → REVEAL`

---

## 图片缩略图缓存

```
用户选图
  ├─ 前端生成双版本（Canvas）
  │   ├─ 高保真版（1920px，90%）→ 上传后端 AI 分析
  │   └─ 缩略图（600×200，20%）→ 卡片背景
  └─ 后端 > 800KB 自动 Pillow 压缩

加载片语集
  ├─ Phase 1（同步）：读 IndexedDB → 命中则零网络
  └─ Phase 2（异步）：拉封面 → 压缩 → 存 IndexedDB（7天有效）
```

---

## 视频跨平台兼容

| 问题 | 解决方案 |
|------|---------|
| iPhone HEVC 视频其他平台黑屏 | 后端 FFmpeg 自动转码 H.264 MP4 |
| iOS WeChat 上传卡死 | AbortController + 180s 超时 + 提示文案 |
| Android WeChat X5 劫持 video | X5 属性 `x5-video-player-type="h5-page"` + 封面降级 |
| 非 WeChat 浏览器 HEVC 失败 | `@error` 降级 UI + 全屏播放按钮 |

---

## 与后端的接口约定

后端地址通过 `.env` 的 `VITE_API_BASE_URL` 配置（默认 `/api`）。视频大文件走 `VITE_VIDEO_UPLOAD_BASE`（绕过 Cloudflare 100MB 限制）。

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/analyze-image` | POST | 上传图片+缩略图，返回 AI 分析 |
| `/api/upload-video` | POST | 上传视频（后端自动 HEVC→H.264 转码） |
| `/api/upload-image` | POST | 仅上传图片 |
| `/api/upload-nfc-audio` | POST | NFC 音频上传（返回 URL + 时长） |
| `/api/upload-nfc-file` | POST | NFC 文件上传（返回 URL + 文件名） |
| `/api/process-round` | POST | ASR + 图片标签分析 |
| `/api/generate-report` | POST | 多轮数据生成完整报告 |
| `/api/save-share` | POST | 保存报告/NFC记录 |
| `/api/share/:id` | GET/PUT | 读取/更新分享 |
| `/api/share/:id/apply-style` | POST | AI 流式文风重写 |
| `/api/share/:id/join-group` | POST | 验证邀请码加入群组 |
| `/api/user/shares` | GET | 获取用户所有分享 |
| `/api/user/groups` | GET | 获取用户所在群组 |
| `/api/group/:id/memories` | GET | 群组所有片语 |
| `/api/auth/register` | POST | 注册 |
| `/api/auth/login` | POST | 登录 |
| `/api/zhipu-proxy` | POST | 智谱 AI 代理（春联） |
| `/api/couplet-game[/:id]` | POST/GET/PUT | 春联游戏 CRUD |
| `/api/nfc/:uid` | GET | NFC UID 解析：首次自动创建空壳预置链接，返回当前状态（无需登录） |
| `/api/nfc/:uid/reset` | POST | 重置 NFC UID 绑定为空壳（物理持卡=授权，无需登录） |
| `/api/preset/:id` | GET | 查询预置链接状态（公开） |
| `/api/preset/:id/bind` | POST | 绑定内容到预置链接（share/couplet/nfc 三种类型） |
| `/api/preset/:id/unbind` | POST | 解绑预置链接（需创建者认证） |
| `/api/presets` | POST | 创建预置链接（需登录，支持 count 批量） |
| `/api/presets/mine` | GET | 查询当前用户创建的所有预置链接（需登录） |

---

## 环境配置

### 开发

```sh
npm install
npm run dev          # http://localhost:5173，/api 代理到 localhost:5000
```

### 生产构建

```sh
npm run build        # 输出到 dist/
npm run preview      # 本地预览
```

### 部署注意

- **Nginx**：`client_max_body_size 500M;`
- **视频上传**：生产环境建议配置 `VITE_VIDEO_UPLOAD_BASE` 走独立子域名直连服务器（绕过 Cloudflare 限制）
- **FFmpeg**：服务器需安装 ffmpeg（`sudo apt install ffmpeg`）用于视频转码

---

## 亮/暗主题

主题类（`is-dark` / `is-light`）挂载在 `.upload-page-root` 上。子组件需要响应祖先主题类时使用非 scoped CSS。弹窗类元素直接绑定主题类。

---

## 类型定义（types/index.ts）

| 类型 | 说明 |
|------|------|
| `Round` | 单轮次：图片、音频、预览 URL、ASR、服务器 URL |
| `Episode` | 播放单元：模板 ID、图片列表、文案、音频时间轴 |
| `EpisodeImage` | 媒体项：`image_url`、`display_order`、`media_type` |
| `AnnualReportData` | 完整报告：标题、时长、Episodes、可选 Chapters |
| `Chapter` | 合并报告章节：标题、起始 index、episode 数量 |
| `ShareListItem` | 分享列表项 |
| `ImageAnalysis` | AI 分析结果 |
| `CoupletStep` / `Couplet` | 春联游戏类型 |

---

## 推荐开发环境

- **编辑器**：VS Code + Vue (Official) 扩展
- **浏览器**：Chrome/Edge + Vue.js devtools

---

## 后端超时与错误处理

后端 AI 接口有超时保护（120-180s），超时返回 HTTP 504。`analyze-image` 超时时图片已上传成功，前端可提示重试。`apply-style` 为 SSE 流式接口，通过 `type: "error"` 事件感知。
