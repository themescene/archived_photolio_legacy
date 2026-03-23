# 片语 — 前端

基于 Vue 3 + Vite 构建的年度回忆生成器前端。用户拍一张图、说几句话，AI 把它变成一段有温度的文字，最终生成可分享的年度故事。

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
│   │   ├── PlayView.vue          # 年度报告播放器页面（支持群组章节导航）
│   │   ├── SharePlayView.vue     # 分享链接对应的只读播放页（支持邀请入组）
│   │   ├── GroupView.vue         # 群组片语集列表页（/group/:groupId）
│   │   └── MySharesView.vue      # 片语库（已登录时，仅个人片语）
│   │
│   ├── components/
│   │   ├── globals/              # 全局/可复用组件
│   │   │   ├── PageHeader.vue    # 主标题 "片语" + 打字机副标题
│   │   │   ├── Buttons.vue       # 顶部导航栏（返回键 + 亮暗切换，含 auth slot）
│   │   │   ├── NewPianyuCard.vue # "新建片语" 操作卡片
│   │   │   ├── MoreModesCard.vue# "更多玩法" 展开卡片（原图模式、NFC展播、对联入口）
│   │   │   ├── UploadDropzone.vue# 媒体上传区（图片 + 视频，多文件选择，内部管理 file input）
│   │   │   └── Notification.vue  # 全屏加载遮罩（处理图片 / 保存回忆）
│   │   ├── auth/                 # 认证相关组件
│   │   │   └── AuthControl.vue   # ★ 登录/注册面板 + 用户菜单（头像/下拉）
│   │   ├── CollectionCard.vue    # ★ 单个片语卡片（带背景图、标题、作者名）
│   │   ├── GroupFolderCard.vue   # 群组文件夹卡片（显示群组名 + 人数标签）
│   │   ├── ShareModal.vue        # ★ 片语编辑/协同编辑弹窗（文风切换、ASR、邀请入组）
│   │   ├── templates/            # 播放器模板卡片（7种主题）
│   │   │   ├── FoodCard.vue      # 美食主题
│   │   │   ├── WorkCard.vue      # 工作主题
│   │   │   ├── SportsCard.vue    # 运动主题
│   │   │   ├── EntertainmentCard.vue  # 娱乐主题
│   │   │   ├── HobbyCard.vue     # 爱好主题
│   │   │   ├── ReflectionCard.vue    # 反思主题
│   │   │   └── PixelSurfCard.vue     # 像素冲浪主题
│   │   └── icons/                # SVG 图标组件（IconMicrophone 等）
│   │
│   ├── stores/                   # Pinia 状态管理
│   │   ├── report.ts             # ★ 核心：多轮次数据、API 调用、缓存
│   │   ├── auth.ts               # 用户认证（注册/登录/Token）
│   │   ├── theme.ts              # 亮色/暗色主题切换
│   │   └── loading.ts            # 全局加载状态
│   │
│   ├── composables/
│   │   ├── usePlayer.ts          # 播放器逻辑（音频时间轴、图片/视频轮播，`isCurrentItemVideo` 视频判断）
│   │   ├── useRecorder.ts        # ★ 录音逻辑：MediaRecorder + AudioContext 静音检测（连续15s音量<5%自动警告并停止）
│   │   ├── useSegmentEditor.ts   # 段落着色编辑器（contenteditable + 文风缓存）
│   │   ├── useShareExport.ts     # 分享图片导出（html-to-image，iOS WebView 兼容）
│   │   └── useThumbnailCache.ts  # IndexedDB 缩略图两阶段缓存（7天有效期）
│   │
│   ├── router/
│   │   └── index.ts              # 路由配置（/, /play, /share/:id, /my-shares, /group/:groupId）
│   │
│   ├── types/
│   │   └── index.ts              # ★ 全局 TypeScript 类型定义
│   │
│   ├── styles/                   # 独立 CSS 文件（由各组件 @import 引入）
│   │   ├── UploadView.css        # UploadView 专属样式（compose 视图、编辑器等）
│   │   ├── auth/
│   │   │   └── login.css         # AuthControl 专属样式（非 scoped，含 .circle-btn）
│   │   └── globals/
│   │       ├── header.css        # PageHeader 专属样式（非 scoped）
│   │       └── buttons.css       # 导航栏/卡片/上传区样式（非 scoped）
│   │
│   └── assets/
│       ├── bg1.jpg / bg2.jpg / bg3.jpg   # 主页背景图轮播
│       ├── icon-mute.svg         # 播放器静音按钮图标（视频播放时显示）
│       ├── icon-unmute.svg       # 播放器取消静音按钮图标
│       ├── main.css              # 全局基础样式
│       └── base.css              # CSS 变量和 Reset
│
├── public/                       # 静态资源（直接复制，不经 Vite 处理）
├── index.html                    # HTML 入口模板
├── vite.config.ts                # Vite 配置（代理 /api → 后端 5000 端口）
├── tsconfig.json                 # TypeScript 配置
└── package.json                  # 依赖和脚本
```

---

## 核心页面说明

### UploadView.vue — 主入口（最重要的文件）

内部用一个状态机管理三个视图，无路由跳转，只改 `currentView`：

| 状态 | 说明 |
|------|------|
| `HOME` | 主页，展示打字机标语 + "新建片语"按钮 + **三 Tab 内容区** |
| `UPLOAD` | 图片选择页，点击区域触发文件选择 |
| `COMPOSE` | 创作页，显示图片预览 + AI 评论 + 引导问题 + 录音/打字输入 |

HOME 状态下的三 Tab：

| Tab | 显示内容 |
|-----|---------|
| **我的片语** | 当前用户的纯个人片语（未加入群组，`group_id = null`） |
| **活动** | 对联挑战记录（春联功能）及未来节日活动 |
| **群组·片语集** | 用户所在的所有群组，每个群组为一个 GroupFolderCard |

桌面端点击切换 Tab，移动端支持左右滑动切换。

**录音安全机制**：
- 录音进行中（`isRecording`）或 ASR 转写中（`asrLoading`）时，「打字/录音」Tab 切换按钮和「完成」按钮均被 disabled，防止在录音过程中切换 Tab 或提前提交空内容（修复 iOS/Safari WebView 上录音-切tab-按完成导致空内容生成的竞态问题）
- `handleFinish` 内部亦有防御性守卫，即便按钮绕过仍拒绝生成
- `useRecorder` 内通过 AudioContext AnalyserNode 每秒采样音量，若开始录音后 15 秒内始终未检测到有效音量（均值 < 5%）则自动停止并提示检查麦克风

关键逻辑：
- `handleMediaSelect`：选择图片/视频后，图片压缩为双版本（高保真 1920px/90% + 缩略图 600×200/20%），视频直接读 previewUrl；多文件时后台调用 `_uploadAdditionalMedia` 上传额外媒体
- `_uploadAdditionalMedia`：额外图片上传至 `/api/upload-image`，视频上传至 `/api/upload-video`（不做服务端压缩）
- `_patchEpisodeWithAdditionalMedia`：`generateReport` 返回后，将额外媒体合并到 `episodes[0].images` 并按 `display_order` 排序，超过 1 个媒体项时自动启用 dissolve 轮播过渡
- `fetchShares`：拉取片语集，Phase 1 读 IndexedDB 缓存，Phase 2 后台压缩入库
- `_cacheShareThumbnails`：后台下载 → 压缩 → 存 IndexedDB → 更新卡片显示
- `startNewPianyu`：开始新创作，重置 store（含 `selectedMediaFiles`、`additionalMediaItems` 及所有 previewUrl 释放）

**认证入口**（已拆分至 `AuthControl.vue`）：导航栏右侧的登录按钮和用户菜单由 `<AuthControl>` 组件渲染，通过 `ref` 暴露 `openPanel()` 方法，`?action=login` 路由参数会程序化调用它弹出登录面板。

### AuthControl.vue — 认证控制组件

位于 `src/components/auth/AuthControl.vue`，完全自洽：

| 内容 | 说明 |
|------|------|
| 用户菜单 | 已登录时显示头像按钮 + 下拉菜单（用户名、片语集、退出） |
| 登录按钮 | 未登录时显示，点击打开登录/注册面板 |
| 登录/注册面板 | 全屏遮罩 + 表单，内含 Tab 切换、错误提示 |

对外接口：
- `defineExpose({ openPanel })` — 供父组件通过 `ref.openPanel()` 程序化打开面板
- `emit('saving-memory')` — 登录成功且有未保存回忆时通知父组件显示"保存中"遮罩

> **注意**：`devwechat.png`（账号找回二维码）通过 `import devwechatImg from '@/assets/devwechat.png'` 导入并用 `:src` 绑定，确保 Vite build 后路径正确（避免 `/src/assets/` 裸路径在生产环境失效）。

### PlayView.vue — 播放器

读取 `reportStore.reportData`，按时间轴依次播放 Episode，每个 Episode 对应一张模板卡片。

**群组章节导航**：若当前片语属于一个群组（`share.group_id` 非 null），"上一章/下一章"在群组成员的片语之间跳转（路由级切换）；右上角汉堡按钮（≡）打开群组目录，显示所有成员的片语。

无群组时，上一章/下一章按原 episode 内部导航（向后兼容旧数据）。

**布局结构（PlayView 与 SharePlayView 统一）**：

| 方向 | 布局 |
|------|------|
| 竖屏 | 模板卡片（可滚动）→ 评论区（卡片下方，继续下滑可见）→ 控制栏（底部固定） |
| 横屏 | 模板卡片铺满全屏（左侧图片 58%，右侧文字 42% 可滚动）→ 评论区注入模板右侧文字区底部（右侧下滑可见）→ 控制栏（position:fixed 覆盖底部） |

- 横屏时，模板卡片的文字区通过 `<slot name="controls">` 注入 `CommentSection`，保留完整模板样式（颜色/字体/背景）
- 控制栏在横屏是 `position: fixed`（不占 flex 空间），文字区通过 `:deep(.text-section) { padding-bottom: 80px }` 避免底部内容被遮挡

### SharePlayView.vue — 分享页

无需登录可访问 `/share/:id`，从后端拉取分享数据后渲染，逻辑与 PlayView 基本相同，布局结构完全一致（见上）。

支持群组章节导航。点击"编辑"按钮可打开 **ShareModal**（需登录）。

访问 `/share/:shareId/:inviteCode` 时，自动调用 `POST /api/share/:shareId/join-group` 验证邀请码并加入群组，然后引导用户新建自己的片语。

### GroupView.vue — 群组片语集页

路由：`/group/:groupId`。展示一个群组内所有成员的片语列表，支持修改人数上限（任意成员可改）。

### ShareModal.vue — 编辑 / 协同编辑弹窗

| 功能 | 说明 |
|------|------|
| 文风切换 | 家书 / 独白，切换时 AI 流式重写当前段落（`POST /api/share/:id/apply-style`） |
| 原文恢复 | 还原为未加文风的原始内容 |
| 录音追加 | 在编辑框内录制新音频，ASR 转写后流式注入文本 |
| 协同邀请 | 生成邀请链接；被邀请者加入后**各自新建片语**，加入同一群组 |
| 人数显示 | 无上限时显示 `(N)` 其中 N 为已创建片语的成员数；有上限时显示 `(N/M)` |
| 署名设置 | 可通过 `PUT /api/share/:id/editor-profile` 更新显示名（群组片语播放时展示） |
| ASR 锁 | ASR 转写进行中时，episode 切换按钮自动禁用 |

**文风权威字段**：`episode.copywriting.style`，与 body 同时写入，保存时不丢失。

---

## 状态管理（Stores）

### report.ts — 核心 Store

管理整个创作流程的数据：

```
sessionId        # 会话 ID，关联后端上传的文件
rounds[]         # 多轮次数据（每轮 = 一张图 + 一段录音/文字）
currentRound     # 当前正在编辑的轮次
reportData       # 最终生成的年度报告数据
selectedStyle    # 文风选择：'家书' | '独白'
```

主要 API 调用：
- `analyzeImage(file, thumbnailBlob)` → `POST /api/analyze-image`
- `processCurrentRound()` → `POST /api/process-round`
- `generateReport()` → `POST /api/generate-report`
- `saveShare()` → `POST /api/save-share`

### auth.ts

Token 存 localStorage，`fetchMyShares()` 调用 `GET /api/user/shares`。

---

## 图片缩略图缓存机制

### 流程图

```
用户选图
  │
  ├─ 前端生成双版本（Canvas）
  │   ├─ 高保真版（最宽 1920px，质量 90%）→ 上传后端，用于 AI 分析
  │   └─ 缩略图（600×200px，3:1横条，质量 20%）→ 上传后端，用于卡片背景
  │
  └─ 后端保存 analyze_xxx.jpg + thumb_xxx.jpg
       └─ 超过 800KB 的自动用 Pillow 压缩（质量 80→40 逐步降低）

加载片语集卡片
  │
  ├─ Phase 1（同步，毫秒级）
  │   └─ 读 IndexedDB → 命中？→ 直接用 blob: URL，零网络请求
  │
  └─ Phase 2（后台异步，仅首次）
      └─ 拉取封面图 → > 200KB 则压缩成 600×200 缩略图
          └─ 存入 IndexedDB（7天有效）→ 更新卡片显示
              （显示"正在处理图片..."全屏遮罩，完成后淡出）
```

### IndexedDB 缓存

- 数据库名：`pianyu_thumbs_v1`，存储名：`thumbs`
- 键：`share_id`，值：`{ data: ArrayBuffer, expiry: timestamp }`
- 有效期：7 天，过期自动失效（下次后台重新缓存）
- 组件销毁时（`onUnmounted`）统一释放所有 `createObjectURL` 创建的内存 URL

---

## 模板卡片（7种主题）

播放器中每个 Episode 会渲染对应主题的卡片，由后端 AI 决定分配哪个主题：

| 模板 ID | 文件 | 风格 |
|---------|------|------|
| `food` | FoodCard.vue | 暖橙色，美食纹理 |
| `work` | WorkCard.vue | 深蓝商务风 |
| `sports` | SportsCard.vue | 活力绿动感 |
| `entertainment` | EntertainmentCard.vue | 霓虹娱乐风 |
| `hobby` | HobbyCard.vue | 柔和兴趣风 |
| `reflection` | ReflectionCard.vue | 灰白克制风 |
| `pixel_surf` | PixelSurfCard.vue | 像素艺术风 |

---

## 类型定义（types/index.ts）

核心类型：

| 类型 | 说明 |
|------|------|
| `Round` | 单轮次：图片文件、音频文件、预览 URL、ASR 结果、服务器 URL |
| `Episode` | 播放单元：模板 ID、图片列表、文案（h1/h2/body）、音频时间轴 |
| `EpisodeImage` | 单个媒体项：`image_url`、`display_order`、`media_type?: 'image' \| 'video'` |
| `AnnualReportData` | 完整报告：标题、总时长、Episode 数组 |
| `ShareListItem` | 分享列表项：share_id、标题、创建时间、封面图 URL |
| `ImageAnalysis` | AI 分析结果：描述、评论、引导问题、视觉标签、OCR 文字 |

---

## 环境配置

### 开发环境

```sh
npm install
npm run dev
```

默认在 `http://localhost:5173` 启动，`/api` 请求代理到 `http://localhost:5000`（后端）。

代理配置见 [vite.config.ts](vite.config.ts)。

### 生产构建

```sh
npm run build    # 输出到 dist/
npm run preview  # 本地预览构建结果
```

### 代码检查

```sh
npm run lint
```

### 视频上传部署说明

视频文件体积通常远大于图片，生产环境部署时需调整以下配置：

**后端 Flask**（`arbackend/src/infrastructure/config.py` 或 `app.py`）：

```python
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500 MB，按需调整
```

**Nginx 反向代理**（`/etc/nginx/sites-available/your-site.conf`）：

```nginx
client_max_body_size 500M;   # 与 Flask 保持一致
```

前端视频上传使用浏览器原生能力，无需额外 npm 包。后端同样无需额外 Python 包（标准库 `os`/`uuid` 已足够）。

---

---

## 更多玩法卡片 & NFC 展播模式（2026-03）

### 更多玩法卡片

首页原来的"对联默契挑战"按钮已替换为**可展开的「更多玩法」卡片**（`MoreModesCard.vue`），展开后显示三个入口：

| 入口 | 说明 | 行为 |
|------|------|------|
| 原图模式 | 图片不压缩，保留完整画质 | 进入上传页，自动开启原图模式 |
| NFC 展播 | 一碰即播，全屏播放媒体 | 进入上传页，自动开启 NFC 展播模式 |
| 对联默契挑战 | 和好友一起创作春联 | 跳转春联游戏页 |

### NFC 展播模式

属性存储在 **share 级别**（整个片语），字段名 `nfc_fullscreen`。

- **创建时**：UPLOAD 页底部 pill 按钮或 COMPOSE 页设置面板可开关
- **事后编辑**：ShareModal 分享 Tab 中可开关
- **播放时**：SharePlayView 加载后自动全屏播放首个媒体（视频调用 enterVideoFullscreen，图片请求浏览器全屏）
- **用途**：配合 NFC 标签，碰一碰实体册子即可全屏播放视频/图片

### UPLOAD 页设置栏重设计

底部设置栏从单个小按钮改为**pill 按钮行**，左对齐排列，支持原图模式和 NFC 展播两个开关。

---

## 春联功能集成方案（2025-02）

### 背景

同事在 `f8se9f7s6fb5-master` 分支中新增了"对联默契挑战"功能，但同时动了 UploadView 的认证逻辑，导致主功能出现 bug。本次集成策略：**只取新功能，完全不动已稳定的 UploadView 结构**。

### 集成原则

> 改的越少越好。新功能是一个独立闭包，通过「一行卡片入口 + 独立路由页面」挂进来。

### 文件清单

**新增文件（纯新增，零风险）：**

| 文件 | 说明 |
|------|------|
| `src/services/coupletService.ts` | 调用智谱 AI 的 API 服务（通过后端 `/api/zhipu-proxy` 代理） |
| `src/stores/couplet.ts` | 春联游戏状态机（UPLOAD_A → PREVIEW_A → SHARE → VIEW_HINTS → GUESS_B → PREVIEW_B → REVEAL） |
| `src/views/CoupletGameView.vue` | 完整的春联游戏页面（用户A发起 / 用户B对联） |
| `src/views/CoupletDisplayView.vue` | 春联分享展示页（通过 `/couplet/:shareId` 访问） |

**最小化修改已有文件：**

| 文件 | 改动内容 |
|------|---------|
| `src/types/index.ts` | 末尾追加春联相关类型（`CoupletStep`, `Couplet`, `CoupletChallenge`, `GenerateRiddleAResponse`, `GenerateMatchBResponse`） |
| `src/router/index.ts` | 追加 3 条路由（`/couplet-game`, `/couplet-game/:gameId`, `/couplet/:shareId`） |
| `src/views/UploadView.vue` | **仅** 在 `<NewPianyuCard>` 下方加一个「对联默契挑战」卡片按钮，加 import + 1个函数 + CSS |
| `arbackend/app.py` | 追加 `POST /api/zhipu-proxy`（转发到智谱 AI）和 `POST/GET/PUT /api/couplet-game[/:id]`（游戏状态存储） |

**绝对不动：**
- UploadView 的认证逻辑（`AuthControl` 组件 + `authControlRef`）
- UploadView 的状态机（HOME / UPLOAD / COMPOSE）
- 所有已有的 store（report.ts / auth.ts）
- 后端所有已有接口

### 环境变量

后端 `.env` 中需新增：

```env
# 智谱 AI API Key（春联功能专用）
ZHIPU_API_KEY=你的智谱APIKey
```

### 游戏流程

```
用户A：首页点击「对联默契挑战」
         → /couplet-game
         → 上传照片 → AI 生成上联+标签
         → 编辑确认 → 生成分享链接（/couplet-game/:gameId）
         → 发给朋友

用户B：打开分享链接 → 看线索
         → 上传自己的照片 → AI 根据上联生成下联+横批
         → 编辑确认 → 展示完整春联
         → 可保存到片语集
```

### 数据存储

春联游戏状态存储于后端 `data/couplet_games/{game_id}.json`，结构独立，不依赖片语的 shares 目录。

---

## 后端超时与错误处理

后端 AI 接口（`analyze-image`、`generate-report`、`apply-style`）均有超时保护，超时后返回 HTTP **504**。前端应注意处理此状态码：

- `analyze-image` 超时时，响应仍包含 `data.image_url`（图片已上传成功），前端可提示用户重试分析
- `generate-report` 超时时，前端应提示用户稍后重试
- `apply-style` 为 SSE 流式接口，超时由 SDK 层处理，前端通过 `type: "error"` 事件感知

> 背景：2026-03-12 生产环境发生 worker 死循环事故（DashScope API 调用未设超时，客户端断连后 worker 空转），后已在后端全链路加入超时保护，详见后端 README。

---

## 推荐开发环境

- **编辑器**：VS Code + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) 扩展（禁用 Vetur）
- **浏览器**：Chrome/Edge，安装 [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)，在 DevTools 中开启 Custom Object Formatter

---

## 与后端的接口约定

后端地址通过 `.env` 中的 `VITE_API_BASE_URL` 配置（默认 `/api`，由 Vite 代理转发）。

| 接口 | 方法 | 调用方 | 说明 |
|------|------|--------|------|
| `/api/analyze-image` | POST | report.ts | 上传图片+缩略图，返回 AI 分析和文件 URL |
| `/api/upload-video` | POST | UploadView | 上传视频文件（不做服务端压缩），返回视频 URL |
| `/api/process-round` | POST | report.ts | 上传音频，触发 ASR + 图片标签分析 |
| `/api/generate-report` | POST | report.ts | 根据所有轮次数据生成完整年度报告 |
| `/api/save-share` | POST | report.ts | 保存报告，返回分享链接 |
| `/api/share/:id` | GET | SharePlayView | 读取已保存的分享数据 |
| `/api/share/:id` | PUT | ShareModal | 更新已有段落内容（需 Bearer Token） |
| `/api/share/:id/apply-style` | POST | ShareModal | AI 流式重写指定 episode 文风 |
| `/api/share/:id/join-group` | POST | SharePlayView | 验证邀请码，加入群组，返回 group_id |
| `/api/share/:id/editor-profile` | PUT | ShareModal | 更新协作者署名 |
| `/api/user/shares` | GET | auth.ts | 获取当前用户所有分享（需 Bearer Token，支持 `?type=personal`） |
| `/api/user/groups` | GET | UploadView | 获取用户所在的所有群组（需 Bearer Token） |
| `/api/group/:id/memories` | GET | PlayView/GroupView | 获取群组所有片语（公开） |
| `/api/group/:id/max-members` | PUT | ShareModal/GroupView | 更新群组人数上限（任意成员） |
| `/api/auth/register` | POST | AuthControl | 注册 |
| `/api/auth/login` | POST | AuthControl | 登录，返回 Token |

---

## 亮/暗主题实现方式

### 主题类挂载点

主题类（`is-dark` / `is-light`）挂载在 `UploadView` 的根元素 `.upload-page-root` 上，**不在 `<html>` 或 `<body>`**。所有主题相关的 CSS 规则以此为选择器祖先：

```css
.is-dark .circle-btn  { color: white; }
.is-light .circle-btn { color: #333; }
```

切换通过 `themeStore.toggle()` 改变 `theme.ts` 中的 `theme` ref，组件绑定 `:class="themeStore.isDark ? 'is-dark' : 'is-light'"` 动态切换。

### Scoped vs 非 Scoped 的选择

| 场景 | 策略 |
|------|------|
| 所有样式都在同一组件内（如 UploadView） | `<style scoped>` + `@import './xxx.css'`，scoped 属性自动注入 |
| 子组件需要响应祖先 `.is-dark` 类 | `<style>`（**非 scoped**）+ 独立 CSS 文件，避免 scoped data-v 属性阻断祖先选择器 |

**核心原因**：Vue scoped 样式编译后变为 `.circle-btn[data-v-xxx]`，若 `.is-dark` 在父组件的 DOM 节点上，则 `.is-dark .circle-btn[data-v-child]` 无法匹配，主题切换失效。非 scoped 样式没有此限制，依然能匹配全局 DOM 中的祖先类。

> `auth/login.css` 就是因此采用非 scoped 方式引入：`AuthControl` 内的按钮需要继承来自 `UploadView` 根节点的 `.is-dark`/`.is-light` 主题。

### 组件内局部主题（面板弹窗）

对于弹窗类元素（`auth-panel`），因为是全屏遮罩，无法通过继承拿到 `.is-dark` 祖先，所以直接在元素上绑定主题类：

```html
<div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
```

对应 CSS 改为同级选择器：

```css
.auth-panel.is-dark  { background: rgba(30, 30, 30, 0.95); }
.auth-panel.is-light { background: white; }
```

---

## 组件拆分原则

### 何时拆分

- 一个组件超过 ~400 行且有明确独立的功能边界
- 功能模块有自己的状态、逻辑和视图，不与宿主组件深度耦合

### 拆分时保持零破坏的操作顺序

1. **确认依赖边界**：列清该功能读写哪些 store/ref/emit，哪些是内部私有，哪些需要跨界通信
2. **选择通信方式**：
   - 内部状态 → 直接移入子组件
   - 父调子 → `defineExpose` + `ref.method()`
   - 子通知父 → `defineEmits` + `emit('event')`
   - 共享数据 → Pinia store（不需要 props 传递）
3. **处理 CSS 作用域**：确认子组件样式是否需要响应父组件 DOM 上的主题类（若需要则用非 scoped）
4. **替换模板**：在宿主组件中用 `<SubComponent>` 一行替换原有的 HTML 块
5. **验证**：确认 TS 无报错、视觉无变化、亮暗切换正常