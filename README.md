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
│   │   ├── UploadView.vue        # ★ 主页面（HOME / UPLOAD / COMPOSE 三状态机）
│   │   ├── PlayView.vue          # 年度报告播放器页面
│   │   ├── SharePlayView.vue     # 分享链接对应的只读播放页
│   │   └── MySharesView.vue      # 我的片语集列表页（已登录时）
│   │
│   ├── components/
│   │   ├── CollectionCard.vue    # ★ 片语集卡片（带背景图、标题、副标题）
│   │   ├── ShareModal.vue        # ★ 片语编辑/协同编辑弹窗（文风切换、ASR、追加段落）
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
│   │   └── usePlayer.ts          # 播放器逻辑（音频时间轴、图片切换）
│   │
│   ├── router/
│   │   └── index.ts              # 路由配置（/, /play, /share/:id, /my-shares）
│   │
│   ├── types/
│   │   └── index.ts              # ★ 全局 TypeScript 类型定义
│   │
│   └── assets/
│       ├── bg1.jpg / bg2.jpg / bg3.jpg   # 主页背景图轮播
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
| `HOME` | 主页，展示打字机标语 + "新建片语"按钮 + 片语集卡片列表 |
| `UPLOAD` | 图片选择页，点击区域触发文件选择 |
| `COMPOSE` | 创作页，显示图片预览 + AI 评论 + 引导问题 + 录音/打字输入 |

关键逻辑位置：
- `handleImageSelect`（L193）：选图后压缩为双版本（高保真 + 缩略图）
- `fetchShares`（L217）：拉取片语集，Phase 1 读 IndexedDB 缓存，Phase 2 后台压缩
- `_cacheShareThumbnails`（L169）：后台下载 → 压缩 → 存 IndexedDB → 更新卡片
- `startNewPianyu`（L501）：开始新创作，重置 store

### PlayView.vue — 播放器

读取 `reportStore.reportData`，按时间轴依次播放 Episode，每个 Episode 对应一张模板卡片。

### SharePlayView.vue — 分享页

无需登录可访问 `/share/:id`，从后端拉取分享数据后渲染，逻辑与 PlayView 基本相同。

点击卡片右上角"编辑"按钮可打开 **ShareModal**（需登录）。

### ShareModal.vue — 编辑 / 协同编辑弹窗

| 功能 | 说明 |
|------|------|
| 文风切换 | 家书 / 独白，切换时 AI 流式重写当前段落（`POST /api/share/:id/apply-style`） |
| 原文恢复 | 还原为未加文风的原始内容 |
| 录音追加 | 在编辑框内录制新音频，ASR 转写后流式注入文本 |
| 协同编辑 | 非拥有者只读他人段落，可追加自己的新段落（`POST /api/share/:id/append-section`） |
| 署名设置 | 协作者可通过 `PUT /api/share/:id/editor-profile` 更新显示名 |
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
| `/api/process-round` | POST | report.ts | 上传音频，触发 ASR + 图片标签分析 |
| `/api/generate-report` | POST | report.ts | 根据所有轮次数据生成完整年度报告 |
| `/api/save-share` | POST | report.ts | 保存报告，返回分享链接 |
| `/api/share/:id` | GET | SharePlayView | 读取已保存的分享数据 |
| `/api/share/:id` | PUT | ShareModal | 更新已有段落内容（需 Bearer Token） |
| `/api/share/:id/apply-style` | POST | ShareModal | AI 流式重写指定 episode 文风 |
| `/api/share/:id/append-section` | POST | ShareModal | 协作者追加新段落 |
| `/api/share/:id/editor-profile` | PUT | ShareModal | 更新协作者署名 |
| `/api/user/shares` | GET | auth.ts | 获取当前用户所有分享（需 Bearer Token） |
| `/api/auth/register` | POST | UploadView | 注册 |
| `/api/auth/login` | POST | UploadView | 登录，返回 Token |