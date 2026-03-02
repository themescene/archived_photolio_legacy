# 开发计划：二维码 + 长图分享功能

> **基于**：refactor3.md T15–T19 全部完成后的下一阶段开发
> **参考图**：小红书长图分享（顶部图片区 → 中部文案区 → 底部 QR + 邀请语）

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 plan.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 技术选型 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`feat: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 plan.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏任何现有功能（播放器、编辑、版本历史、对联游戏全部不受影响）
- 新增文件不引入现有组件树（ShareCard 只在导出时临时挂载）
- 遇到不确定的地方先读代码再动手

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端）/ `f:\xiedao\vue\demo\arbackend`（后端）
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**后端**：Python Flask，3 层架构，无需改动

**核心文件当前行数（refactor3 完成后）**：
| 文件 | 当前行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~645行 | 视图状态机 + 报告生成 |
| `src/components/ShareModal.vue` | ~946行 | 分享/编辑/历史弹窗 |
| `src/stores/report.ts` | ~577行 | 报告数据管理 + API 调用 |
| `src/utils/image.ts` | ~93行 | 图片压缩工具 |
| `src/utils/sse.ts` | ~43行 | SSE 流读取工具 |
| `src/constants/api.ts` | ~2行 | API_BASE 常量 |
| `src/components/templates/PixelSurfCard.vue` | ~211行 | 模板 7（论坛风格，本次重写） |

---

## 需求说明

### 功能目标

| 用户动作 | 目标行为 |
|---------|---------|
| 点击"复制查看链接" | 复制查看链接到剪贴板 **+** 保存长图（二维码 = 查看链接） |
| 点击"生成邀请编辑链接" | 复制邀请链接到剪贴板 **+** 保存长图（二维码 = 邀请链接） |

### 长图布局

```
┌──────────────────────── 750px ──────────────────────────┐
│ [img 1] [img 2] [img 3] [img 4]   等宽列，高 180px     │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  h1 主标题                       ← 模板主题样式         │
│  h2 副标题                         对应各自背景色        │
│  body 正文                         和字体风格            │
│                                                         │
├─────────────────────────────────────────────────────────┤
│  扫码查看我的年度回忆 ✨    ┌──────────┐               │
│  愿我们都不负这一年时光。   │ QR CODE  │ 128×128       │
│                             └──────────┘               │
│  片语 · 年度回忆                                        │
└─────────────────────────────────────────────────────────┘
```

### 邀请文案（替代现有的长段 SHARE_MSG/INVITE_EXTRA）

**查看链接**（2 句）：
> 扫码查看我的年度回忆 ✨
> 愿我们都不负这一年时光。

**编辑链接**（2 句）：
> 邀你共创年度回忆，扫码加入编辑 ✨
> 一起记录这一年，属于我们的故事。

---

## 技术选型

### 二维码生成：`qrcode`

```
npm install qrcode @types/qrcode
```

| 维度 | 结论 |
|------|------|
| 包体 | ~6KB gzipped |
| License | MIT |
| 用法 | `QRCode.toDataURL(url, { width: 128 }) → Promise<string>` |
| 输出 | Canvas DataURL（PNG），可直接放 `<img src>` |

### 长图导出：`html-to-image`

```
npm install html-to-image
```

| 维度 | 结论 |
|------|------|
| 包体 | ~40KB gzipped（比 html2canvas 的 70KB 轻）|
| 原理 | DOM → SVG foreignObject → Canvas → PNG DataURL |
| CSS 支持 | 优秀（flex/grid/CSS 变量/scoped 样式） |
| 跨域图片 | 项目图片经 `/api` 代理同源，无跨域问题 |
| 用法 | `htmlToImage.toPng(el, { width: 750, pixelRatio: 2 })` |

---

## 新增文件

```
src/
├── utils/
│   └── qrcode.ts                   # 封装 generateQRDataURL(url)
├── composables/
│   └── useShareExport.ts           # 整合：复制链接 + QR + 导出长图
└── components/
    └── ShareCard.vue               # 长图布局组件（离屏渲染，不进路由）
```

### `src/utils/qrcode.ts` 接口

```ts
export async function generateQRDataURL(url: string): Promise<string>
// 内部选项：width=128, margin=1, errorCorrectionLevel='M', color.dark='#1d2129'
```

### `src/components/ShareCard.vue` Props

```ts
interface ShareCardProps {
  shareId: string
  title: string            // h1
  subtitle?: string        // h2
  body?: string
  templateType: TemplateType
  images: string[]         // 图片 URL 列表（显示最多 4 张）
  qrDataUrl: string        // 已生成的 QR DataURL
  inviteType: 'view' | 'edit'
}
```

模板主题色（用于 ShareCard 文案区背景/字色）：

| TemplateType | 背景 | 主字色 | 装饰色 |
|---|---|---|---|
| food | `#fdf6ec` | `#8b4513` | `#d4a574` |
| work | `#0f0f0f` | `#ffffff` | `#ff0033` |
| sports | `#0a0a1a` | `#00ff87` | `#ff00ff` |
| entertainment | `#1a0a2e` | `#ec4899` | `#a855f7` |
| hobby | `#0f1729` | `#6366f1` | `#8b5cf6` |
| reflection | `#f8f9fa` | `#374151` | `#a78bfa` |
| pixel_surf | `#ffffff` | `#1d2129` | `#4361ee` |

### `src/composables/useShareExport.ts` 接口

```ts
export function useShareExport(opts: {
  shareId: Ref<string>
  episode: Ref<Episode | null>
}) {
  const isExporting = ref(false)
  const exportError  = ref('')
  async function exportShare(type: 'view' | 'edit', link: string): Promise<void>
  return { isExporting, exportError, exportShare }
}
// 流程：
// 1. navigator.clipboard.writeText(link)
// 2. qrDataUrl = await generateQRDataURL(link)
// 3. container = document.createElement('div') → body.appendChild
// 4. app = createApp(ShareCard, props) → app.mount(container)
// 5. await nextTick()
// 6. dataUrl = await htmlToImage.toPng(container.firstChild, { width: 750, pixelRatio: 2 })
// 7. 触发 <a download> 保存文件
// 8. app.unmount() → body.removeChild(container)
```

---

## 改动现有文件

### `ShareModal.vue`（仅分享 Tab）

| 原来 | 改后 |
|------|------|
| `SHARE_MSG` 常量（长段分享文案） | 删除 |
| `INVITE_EXTRA` 常量 | 删除 |
| `copyViewLink()` → 复制链接+长文案 | `exportShare('view', viewLink)` |
| `copyInviteLink()` → 复制链接+长文案 | `exportShare('edit', inviteLink)` |

按钮 loading 状态：导出时显示"生成中…"，完成后恢复。

edit/history tab 完全不受影响。

### `PixelSurfCard.vue`（整体重写样式）

详见任务 P6。保持相同的 Props 接口 + useLightbox + 横竖屏切换逻辑，重写模板结构和样式为知乎/互联网论坛风格（白底黑字，清洁排版）。

---

## 任务列表

- [x] **P1** · 安装依赖：`npm install qrcode html-to-image` + `npm install -D @types/qrcode` ✓ done
  - 文件：`package.json`
  - 验证：`npm ls qrcode html-to-image` 输出正确版本
  - 风险：**极低**

- [x] **P2** · 新建 `src/utils/qrcode.ts`：封装 `generateQRDataURL(url)` ✓ done
  - 使用 `import QRCode from 'qrcode'`，配置 `width: 128, margin: 1, color.dark: '#1d2129'`
  - 导出单函数，加 JSDoc 注释
  - 验证：TypeScript 编译无报错
  - 风险：**极低**

- [x] **P3** · 新建 `src/components/ShareCard.vue`：长图布局组件 ✓ done
  - 宽 750px，fixed 离屏位置（`position:fixed; left:-9999px; top:-9999px; visibility:hidden`）
  - 图片区：flex row，`height:180px`，`object-fit:cover`，最多 4 张等宽
  - 文案区：根据 `templateType` 切换背景色+主字色+装饰色（见技术选型主题色表）
  - 底部区：左邀请语（2 句），右 `<img :src="qrDataUrl" width="128">`，左下角"片语 · 年度回忆"
  - 无交互元素，无动画，纯静态布局（导出用）
  - 验证：视觉检查各 templateType 渲染正确
  - 风险：**低**

- [ ] **P4** · 新建 `src/composables/useShareExport.ts`：整合导出流程
  - 依赖：`qrcode.ts`、`ShareCard.vue`、`html-to-image`
  - 导出 `exportShare('view'|'edit', link)` 函数
  - 离屏挂载 → `htmlToImage.toPng` → `<a download>` → 卸载
  - 错误处理：失败时 `exportError.value = err.message`
  - 验证：控制台无报错，PNG 文件正常保存
  - 风险：**低中**（html-to-image 截图时需等待图片加载完成，可能需要 `waitForDomStability`）

- [ ] **P5** · 修改 `src/components/ShareModal.vue`：接入 `useShareExport`
  - 文件：`src/components/ShareModal.vue`
  - 删除 `SHARE_MSG`、`INVITE_EXTRA` 两个常量
  - 在 `<script setup>` 顶部 import `useShareExport`
  - `copyViewLink` 函数替换为 `exportShare('view', viewLink.value)`
  - `copyInviteLink`（或等效）替换为 `exportShare('edit', inviteLink.value)`
  - 按钮模板：导出时绑定 `:disabled="isExporting"`，文案改为"生成中…"
  - 验证：分享 Tab 点击按钮 → 剪贴板有链接 + PNG 文件弹出保存
  - 风险：**低**

- [ ] **P6** · 重写 `src/components/templates/PixelSurfCard.vue` 样式
  - 文件：`src/components/templates/PixelSurfCard.vue`
  - 保留：Props 接口、`useLightbox`、横竖屏切换逻辑、lightbox Teleport
  - 删除：fake 评论数据 `comments`、赞/回复按钮、post-aside（avatar + 匿名用户）
  - 新模板结构（知乎/互联网论坛风格，白底黑字）：
    ```
    ┌─ card（白底，1px 边框，微阴影）─────────────────┐
    │ ┌─ image-section ──────────────────────────────┐│
    │ │  [图片，object-fit:cover]                    ││
    │ └──────────────────────────────────────────────┘│
    │ ┌─ text-section（左 4px 深蓝色 accent border）─┐│
    │ │  [tag]  互联网冲浪   ─   2025               ││
    │ │                                              ││
    │ │  《h1 主标题》（粗黑，1.5rem）               ││
    │ │  ─────────────────────                       ││
    │ │  h2 副标题（灰色，1rem）                     ││
    │ │  body 正文（浅灰，0.9rem）                   ││
    │ │                                              ││
    │ │  ─────────────────────                       ││
    │ │  片语 · 年度回忆                [slot]       ││
    │ └──────────────────────────────────────────────┘│
    └─────────────────────────────────────────────────┘
    ```
  - 字体：`'Inter', 'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif`
  - 主色：`#1d2129`（近黑），副色：`#374151`，body：`#6b7280`，accent：`#4361ee`
  - 背景：`#ffffff`，card border：`1px solid #e8eaed`，shadow：`0 2px 12px rgba(0,0,0,0.06)`
  - 字体大小与其他模板对齐：h1 `1.5rem`，h2 `1rem`，body `0.9rem`
  - 验证：竖屏/横屏切换正常，图片可点击放大，与其他模板视觉比例协调
  - 风险：**低**（纯样式重写，不影响数据流）

- [ ] **P7** · 联调测试
  - 查看链接 → 剪贴板 ✓ + 长图 PNG 下载 ✓（QR 指向查看链接）
  - 邀请链接 → 剪贴板 ✓ + 长图 PNG 下载 ✓（QR 指向编辑链接）
  - 1 张图 / 多张图 / 0 张图的长图布局均正常
  - 各 templateType 在 ShareCard 中主题色正确
  - PixelSurfCard 横竖屏切换、lightbox 放大均正常
  - 风险：**低**

---

## 任务依赖关系

```
P1 (安装依赖，独立)
P2 (依赖 P1：需要 qrcode 包)
P3 (依赖 P1：需要 html-to-image 包；独立于 P2)
P4 (依赖 P2 + P3：使用 generateQRDataURL + ShareCard)
P5 (依赖 P4：使用 useShareExport)
P6 (独立，可随时执行)
P7 (依赖 P1-P6 全部完成)
```

---

## 当前状态

**已完成**：P1（安装依赖）、P2（新建 `src/utils/qrcode.ts`）、P3（新建 `src/components/ShareCard.vue`，TSC 无报错）。

**下一次执行**：P4 — 新建 `src/composables/useShareExport.ts`，整合导出流程。
- 依赖：`src/utils/qrcode.ts`、`src/components/ShareCard.vue`、`html-to-image`
- 流程：复制链接到剪贴板 → 生成 QR DataURL → 离屏挂载 ShareCard → `htmlToImage.toPng` → `<a download>` → 卸载
- 注意：挂载后先等待图片加载完成（`Promise.all(images.map(loadImage))`），再截图
- 导出 `{ isExporting, exportError, exportShare }` 供 ShareModal 使用

---

## 注意事项

**图片加载时机**：`html-to-image` 截图前需确保图片已加载完毕。在 `useShareExport` 中挂载 ShareCard 后，应等待 `Promise.all(images.map(src => loadImage(src)))` 再调用 `toPng`。

**Web Font 加载**：ShareCard 使用系统字体，无需等待 Google Fonts，规避字体截图问题。

**后端无需改动**：长图生成纯前端完成，QR 指向现有的 `/share/:id` 路由，无需新 API。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
