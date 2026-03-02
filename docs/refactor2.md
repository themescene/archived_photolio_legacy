# 重构计划 2 — annualreport（第二轮）

> **基于**：`docs/class.md` 第 3.7–3.19 节（发散式变化、霰弹式修改、依恋情结、数据泥团等）
> **前提**：`refactor.md` 的 T1–T8 全部完成（代码异味 3.1–3.6 已清除）

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 refactor2.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 分析 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行重构**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`refactor: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 refactor2.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**（同 refactor.md）：
- 不改变任何业务行为，只改结构
- 每个任务都是独立可验证的（改前改后功能完全一样）
- 遇到不确定的地方先读代码再动手

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4

**核心文件当前行数（T1-T8 完成后）**：
| 文件 | 当前行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~1082行 | 视图状态机 + 录音 + ASR + 段落编辑 + 文风 + 报告生成 |
| `src/components/ShareModal.vue` | ~700行 | 分享/编辑/历史弹窗 |
| `src/stores/report.ts` | ~370行 | 报告数据管理 + API 调用 |
| `src/composables/useThumbnailCache.ts` | ~120行 | IndexedDB 缩略图缓存（T7 提取） |
| `src/utils/sse.ts` | ~30行 | SSE 流读取工具（T8 提取） |

---

## 代码异味分析（本轮：对照 class.md 3.7–3.19）

### 3.7 发散式变化 — UploadView.vue 是"上帝组件"

`UploadView.vue` 同时负责以下互相独立的关注点，任何一个改动都可能波及其余：

| 关注点 | 所在行范围 | 行数 |
|---|---|---|
| 视图状态机 HOME/UPLOAD/COMPOSE | 33–34 | 2 |
| 背景图轮播 | 37–39 | 3 |
| 片语集（fetchShares、删除、缩略图） | 56–133 | 78 |
| 图片选择 + 双路 canvas 压缩 | 143–260 | 118 |
| 段落着色编辑器（segments、renderEditor…） | 288–408 | 121 |
| ASR 即时转写（startImmediateASR） | 414–493 | 80 |
| 文风滤镜（applyStyleFilter） | 520–637 | 118 |
| 报告生成辅助（_setupRound、_generateReport） | 645–698 | 54 |
| **录音模块**（startRecording、stopRecording…） | **700–805** | **106** |
| handleFinish 完成逻辑 | 822–890 | 69 |
| 生命周期 onMounted/onUnmounted/watch | 917–954 | 38 |

**修复方向**：将"录音模块"和"段落着色编辑器"分别提取为独立 composable（对应 T11、T12）。

### 3.8 霰弹式修改 — StyleKey / TemplateId 两处定义

| 位置 | 内容 |
|---|---|
| `src/constants/editor.ts` | `export type StyleKey` / `export type TemplateId`（权威来源） |
| `src/components/ShareModal.vue:18-20` | `type StyleKey = '家书' \| '独白' \| '给兄弟' \| '给闺蜜'`（本地副本） |
| `src/components/ShareModal.vue:20` | `type TemplateId = 'food' \| 'work' \| ...`（本地副本） |

当你新增文风时，必须同时修改 `constants/editor.ts` 和 `ShareModal.vue`，极易漏改。

**修复方向**：ShareModal.vue 改为从 `@/constants/editor` 导入，删除本地重定义（T9）。

### 3.9 依恋情结 — handleImageSelect 在 UploadView 做图像处理

`handleImageSelect`（L143–260）中有约 80 行 canvas 压缩逻辑（高清版 + 3:1 裁切缩略图）。这些是纯数据处理，完全不依赖 Vue 响应式，但被困在视图组件里，既难单测又导致函数过长。

**修复方向**：提取 `compressImageForUpload()` 到 `src/utils/image.ts`（T13）。

### 3.10 数据泥团 — 录音状态变量群

以下变量**总是一起出现**（同时声明、同时用于 startRecording/stopRecording、同时在 onUnmounted 清理），却分散在 setup 顶层：

```
isRecording / recordingTime / recordingCompleted     ← 响应式
mediaRecorder / mediaStream / audioChunks / recordingTimer  ← 非响应式 let
MAX_RECORDING_SECONDS                               ← 常量
formatRecordingTime / startRecording / stopRecording ← 函数
```

**修复方向**：提取 `useRecorder` composable，作为 T11 的一部分。

### 3.16 临时字段 — 跨函数共享的 let 变量

| 变量 | 声明位置 | 使用位置 | 问题 |
|---|---|---|---|
| `_generatedTextSnapshot` | L277 (`let`) | `_setupRoundForGeneration:L655`、`handleFinish:L829` | 两个函数的暗耦合信使 |
| `_navigateWhenReady` | L279 (`let`) | `_generateReport:L678`、`handleFinish:L851` | 同上 |
| `_editorUpdating` | L299 (`let`) | `renderEditor`、`onSegmentEditorInput`、`startImmediateASR`、`applyStyleFilter` | 与段落编辑器高度绑定，适合收进 composable |

**修复方向**：`_editorUpdating` 随 T12 收进 `useSegmentEditor`；`_generatedTextSnapshot`/`_navigateWhenReady` 随 T14 明确化。

### 3.3 过长函数（延续 refactor.md 分析，本轮处理）

| 函数 | 行数 | 可拆分点 |
|---|---|---|
| `handleImageSelect` | ~118行 | 压缩逻辑可提取为 `compressImageForUpload`（T13） |
| `handleFinish` | ~69行 | 三分支的 isGenerating 模板重复，可提取 `runGenerateAndNavigate` 内部函数（T14） |

---

## 重构任务列表

优先级从高到低（改动最小、收益最大的先做）：

- [x] **T9** · [3.8] 消除 `StyleKey`/`TemplateId` 在 ShareModal 的本地重定义 ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 现状：L18 `type StyleKey = '家书' | '独白' | '给兄弟' | '给闺蜜'`、L20 `type TemplateId = 'food' | 'work' | ...` 是本地副本
  - 改动：删除 L18-20 两行本地类型，在文件顶部 import 语句中追加 `import type { StyleKey, TemplateId } from '@/constants/editor'`
  - 验证：TypeScript 编译无报错，运行时行为不变
  - 风险：**极低**，纯类型层面改动

- [x] **T10** · [3.1] 重命名 `_segId` → `genSegId` ✓ done
  - 文件：`src/views/UploadView.vue`
  - 现状：L301 `const _segId = () => ...`，L319/L388/L469 共 3 处调用
  - 改动：函数名 `_segId` → `genSegId`，同步更新 3 处调用
  - 备注：此函数将在 T12 中整体迁入 `useSegmentEditor`，T10 先把名字改对
  - 风险：**极低**，纯改名

- [x] **T11** · [3.7 + 3.10] 提取录音逻辑为 `useRecorder` composable ✓ done
  - 新文件：`src/composables/useRecorder.ts`
  - 从 `UploadView.vue` 提取的内容：
    - 响应式：`isRecording`、`recordingTime`、`recordingCompleted`
    - 非响应式：`mediaRecorder`、`mediaStream`、`audioChunks`、`recordingTimer`
    - 常量：`MAX_RECORDING_SECONDS = 300`
    - 函数：`startRecording`、`stopRecording`、`formatRecordingTime`
  - 接口设计：`useRecorder(options: { onAudioReady: (file: File) => void })`
    - `onAudioReady` 是 `mediaRecorder.onstop` 回调中触发 ASR 的钩子，解耦录音与 ASR 逻辑
  - 导出：`{ isRecording, recordingTime, recordingCompleted, formatRecordingTime, startRecording, stopRecording }`
  - 生命周期：composable 内部 `onUnmounted` 自动释放 `mediaStream`/`recordingTimer`，UploadView 无需手动清理
  - UploadView 改动：
    1. 删除上述变量和函数（~106行）
    2. 改为 `const { isRecording, recordingTime, recordingCompleted, formatRecordingTime, startRecording, stopRecording } = useRecorder({ onAudioReady: startImmediateASR })`
    3. `onUnmounted` 中删除录音相关清理代码
  - 风险：**中**（需要正确处理 `onstop` 回调的解耦，和 `onUnmounted` 清理顺序）

- [x] **T12** · [3.7 + 3.10 + 3.16] 提取段落着色编辑器为 `useSegmentEditor` composable ✓ done
  - 新文件：`src/composables/useSegmentEditor.ts`
  - 从 `UploadView.vue` 提取的内容：
    - 类型：`SegmentInfo` interface（L289-294）
    - 变量：`segments`（L295）、`_editorUpdating`（L299 → 收进 composable 内部，不导出）
    - 函数：`genSegId`（即 T10 改名后的 `_segId`，L301）、`getSegDisplay`（L304）、`getSegDisplayStyle`（L310）、`initSegmentsFromText`（L316）、`renderEditor`（L325）、`syncTextContent`（L353）、`onSegmentEditorInput`（L366）、`onEditorPaste`（L404）
  - 接口设计：
    ```ts
    useSegmentEditor(options: {
      editorEl: Ref<HTMLDivElement | null>
      activeStyle: Ref<StyleKey | null>
      themeStore: { isDark: boolean }
      onTextChange?: (text: string) => void  // 同步 textContent 的钩子
    })
    ```
  - 导出：`{ segments, textContent, syncTextContent, renderEditor, initSegmentsFromText, onSegmentEditorInput, onEditorPaste, getSegDisplay }`
  - UploadView 改动：
    1. 删除上述变量和函数（~121行）
    2. 改为 composable 调用，解构出所需的响应式量
    3. `applyStyleFilter` 和 `startImmediateASR` 中对 `segments`/`renderEditor` 等的引用改为使用 composable 导出值
  - 风险：**中**（`renderEditor` 依赖 `themeStore.isDark`、`activeStyle`、`STYLE_COLORS`，这些需要作为参数传入或在 composable 内部接收）

- [x] **T13** · [3.9 + 3.3] 提取图片压缩工具函数到 `src/utils/image.ts` ✓ done
  - 新文件：`src/utils/image.ts`
  - 提取内容（来自 `UploadView.vue:160-233`）：
    ```ts
    export async function compressImageForUpload(file: File): Promise<{
      highQuality: File    // 1920px宽，90%质量，JPEG
      thumbnail?: Blob     // 600×200px（3:1裁切），20%质量，JPEG
    }>
    ```
  - 改动：`handleImageSelect` 中 80 行 canvas 代码替换为 `await compressImageForUpload(file)`
  - `handleImageSelect` 改后结构（≤35行）：
    1. 初始化状态变量
    2. `const { highQuality, thumbnail } = await compressImageForUpload(file)`
    3. `reportStore.setCurrentImages([highQuality])`
    4. `imageAnalysis.value = await reportStore.analyzeImage(highQuality, thumbnail)`
  - 风险：**低**（纯函数提取，canvas 逻辑原样移动，仅去掉了 `console.log` 压缩结果打印）

- [x] **T14** · [3.3 + 3.16] 重构 `handleFinish`，消除三分支重复的 isGenerating 管理 ✓ done
  - 文件：`src/views/UploadView.vue`
  - 现状：`handleFinish`（L822-890）三条分支（预生成+小改动 / 预生成+大改动 / 未生成兜底）各有独立的 `isGenerating = true / try / catch / finally` 包裹，模板高度重复
  - 提取内部辅助：
    ```ts
    // 在 handleFinish 内部或 handleFinish 上方提取
    const _runGenerateAndNavigate = async (setup?: () => void) => {
      isGenerating.value = true
      errorMessage.value = ''
      try {
        setup?.()
        _setupRoundForGeneration()
        await reportStore.generateReport()
        router.push('/play')
      } catch (e: any) {
        errorMessage.value = e.message || '生成失败，请重试'
      } finally {
        isGenerating.value = false
      }
    }
    ```
  - 改后各分支直接调用 `await _runGenerateAndNavigate()` 或 `await _runGenerateAndNavigate(() => { ... })`
  - `handleFinish` 目标行数：≤40行
  - 风险：**低**（逻辑等价提取，无新 await 链引入）

---

## 任务依赖关系

```
T9  (独立，可随时执行)
T10 (独立，应在 T12 之前执行，因为 T12 会整体搬走此函数)
T11 (独立)
T12 (依赖 T10 先完成，确保函数名已改正确)
T13 (独立)
T14 (独立，但建议在 T12 之后，因为 T12 后 UploadView 结构更清晰)
```

---

## 当前状态

**已完成**：
- T9 ✓ 删除 `ShareModal.vue:18-20` 本地 `type StyleKey` / `type TemplateId`，改为 `import type { StyleKey, TemplateId } from '@/constants/editor'`

- T10 ✓ `UploadView.vue:301` `_segId` → `genSegId`，3 处调用同步更新

- T11 ✓ 新建 `src/composables/useRecorder.ts`，提取录音相关变量/函数（~106行 → ~9行），`onUnmounted` 清理移入 composable；`UploadView` 通过 `onAudioReady` / `onError` 回调解耦

- T12 ✓ 新建 `src/composables/useSegmentEditor.ts`，提取 SegmentInfo 类型、segments/textContent/originalText 响应式、genSegId/getSegDisplay/getSegDisplayStyle/initSegmentsFromText/renderEditor/syncTextContent/setRawHtml/onSegmentEditorInput/onEditorPaste 函数（~121行 → ~9行解构）；修复 `applyStyleFilter` 残留的 `_editorUpdating` 直接引用，改为 `setRawHtml()` 调用

- T13 ✓ 新建 `src/utils/image.ts`，导出 `compressImageForUpload(file)`（返回 `{ highQuality: File, thumbnail?: Blob }`）；`handleImageSelect` 中 ~80 行 canvas 逻辑替换为一行 `await compressImageForUpload(file)`，函数从 ~118 行缩减至 ~37 行

- T14 ✓ 在 `UploadView.vue` 的 `handleFinish` 上方提取 `_runGenerateAndNavigate` 辅助函数（统一管理 `isGenerating`/`errorMessage`/`_setupRoundForGeneration`/`generateReport`/`router.push`）；原函数中两处完全相同的 try/catch/finally 块替换为 `await _runGenerateAndNavigate()`，`handleFinish` 从 ~69 行缩减至 ~46 行

**下一次执行**：T9–T14 全部完成。如需继续，请参考本文件底部的 `## 元 Prompt` 创建 `refactor3.md`。

---

## 元 Prompt（下一轮重构文档自我维护指引）

当 T9–T14 全部完成后，如需开启**第三轮**重构，创建 `refactor3.md` 时参考以下方向：

1. **class.md 3.17 过长的消息链**：`reportStore.currentRound?.round_index` 等链式访问在多处出现，考虑 `useCurrentRound()` 帮助函数封装。
2. **class.md 3.19 内幕交易**：`ShareModal.vue` 直接构造 API 请求（`fetch('/api/...')`），与 `report.ts` 的 API 调用并列独立存在，可考虑统一到 service 层。
3. **class.md 3.8 霰弹式修改**：多处 `import.meta.env.VITE_API_BASE_URL || '/api'` 分散在 `auth.ts`/`report.ts`/`ShareModal.vue`，可提取为 `src/constants/api.ts` 的 `API_BASE` 常量。
4. **过长视图（UploadView 模板）**：T11/T12/T13 完成后重新评估 `<template>` 部分是否还有可拆分为子组件的区域（例如 compose-view 的编辑卡片区）。
5. **refactor3.md 应同样包含**：自动化协议（与本文件相同格式）+ 新一轮分析 + 任务列表 + 元 Prompt（指向第四轮方向）。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
