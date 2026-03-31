# 重构计划 3 — annualreport（第三轮）

> **基于**：`docs/class.md` 3.8 / 3.17 / 3.20 / 3.21 / 3.24（霰弹式修改、过长消息链、过大的类、异曲同工的类、注释）
> **前提**：`refactor2.md` 的 T9–T14 全部完成（第二轮异味已清除）

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 refactor3.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 分析 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行重构**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`refactor: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 refactor3.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**（同 refactor2.md）：
- 不改变任何业务行为，只改结构
- 每个任务都是独立可验证的（改前改后功能完全一样）
- 遇到不确定的地方先读代码再动手

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4

**核心文件当前行数（T9–T14 完成后）**：
| 文件 | 当前行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~645行（script ~645 + template ~235） | 视图状态机 + 报告生成 |
| `src/components/ShareModal.vue` | ~1028行 | 分享/编辑/历史弹窗 |
| `src/stores/report.ts` | ~577行 | 报告数据管理 + API 调用 |
| `src/stores/auth.ts` | ~137行 | 用户认证 |
| `src/composables/useRecorder.ts` | ~70行 | 录音 composable（T11 提取） |
| `src/composables/useSegmentEditor.ts` | ~120行 | 段落编辑器 composable（T12 提取） |
| `src/utils/sse.ts` | ~43行 | SSE 流读取工具（T8 提取） |
| `src/utils/image.ts` | ~93行 | 图片压缩工具（T13 提取） |

---

## 代码异味分析（本轮：对照 class.md 3.8 / 3.17 / 3.20 / 3.21 / 3.24）

### 3.8 霰弹式修改 — API Base URL 四处分散

| 位置 | 内容 |
|---|---|
| `src/stores/auth.ts:14` | `const apiBaseUrl = import.meta.env.VITE_API_BASE_URL \|\| '/api'` |
| `src/stores/report.ts:43` | `const apiBaseUrl = ref<string>(import.meta.env.VITE_API_BASE_URL \|\| '/api')` |
| `src/components/ShareModal.vue:35` | `const apiBase = import.meta.env.VITE_API_BASE_URL \|\| '/api'` |
| `src/views/UploadView.vue:80` | `fetch('/api/share/${deleteConfirmId.value}'` — 硬编码 `/api` |

每次修改 API 根路径（如从 `/api` 改为 `/v2`）必须改四处，极易漏改。

**修复方向**：新建 `src/constants/api.ts`，导出 `API_BASE` 常量（T15）。

---

### 3.21 异曲同工的类 — ShareModal 重复造轮子（图片压缩）

`ShareModal.vue:577–600` 有私有函数 `_compressForEdit(file)`：
```ts
const _compressForEdit = (file: File): Promise<File> => {
  // ... 创建 canvas，1920px 宽，90% 质量，输出 JPEG
}
```

这与 `src/utils/image.ts` 中 `compressImageForUpload()` 的 `highQuality` 路径**逻辑完全相同**（同为 1920px × 90% JPEG）。T13 已将 UploadView 的相同逻辑提取到 utils，但 ShareModal 未跟进。

**修复方向**：ShareModal 改用 `compressImageForUpload` 取 `.highQuality`，删除 `_compressForEdit`（T16）。

---

### 3.21 异曲同工的类 — ShareModal 手写 SSE 解析循环

`ShareModal.vue` 中：
- `applyStyle`（L443–469）：手写 `reader.read()` while 循环 + `buf.split('\n')` + `data: ` 解析
- `runASR`（L542–568）：同样一套手写 SSE 解析

两处与 `src/utils/sse.ts` 的 `readSSEStream` **完全等价**。T8 已将 UploadView 的相同逻辑提取到 utils，但 ShareModal 未跟进。

**修复方向**：两处手写循环替换为 `readSSEStream` 调用（T17）。

---

### 3.20 过大的类 + 3.10 数据泥团 — ShareModal 内嵌录音模块

`ShareModal.vue:483–526` 拥有完整的录音状态群，与 T11 前 UploadView 的情况一模一样：

```
isRecording / recordingTime         ← 响应式
_mediaRecorder / _mediaStream / _audioChunks / _recTimer  ← 非响应式 let
startRecording / stopRecording / formatRecTime            ← 函数
onUnmounted 中的清理代码                                  ← 生命周期
```

T11 已将这套逻辑提取为 `useRecorder` composable，ShareModal 作为"过大的类"的典型案例，应跟进使用。

**修复方向**：删除 ShareModal 内的录音状态群，改为 `useRecorder({ onAudioReady: ... })` 调用（T18）。

---

### 3.17 过长消息链 — UploadView 重复的 episode 查找循环

`UploadView.vue` 中两处相同的 "在当前 Round 对应的 Episodes 中找匹配 episode" 循环：

| 位置 | 函数 | 用途 |
|---|---|---|
| `_generateReport` (约 L481-487) | `const roundIdx = reportStore.currentRound?.round_index ?? 0; for (ep of reportData.episodes) if (ep.round_index === roundIdx) { ...; break }` | 写入 `original_body` |
| `handleFinish` (约 L532-538) | 同上结构 | 写入 `body` |

六行 for-loop 逻辑完全相同，属于"消息链 + 重复代码"的叠加。

**修复方向**：在 UploadView 提取单行辅助 `findCurrentEp()` → 两处循环替换为 `.find()` 调用（T19）。

---

## 重构任务列表

优先级从高到低（改动最小、收益最大的先做）：

- [x] **T15** · [3.8] 提取 `API_BASE` 常量，消除四处分散的 `VITE_API_BASE_URL || '/api'` ✓ done
  - 新文件：`src/constants/api.ts`，内容：`export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'`
  - 修改 `src/stores/auth.ts:14`：`const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'` → `import { API_BASE } from '@/constants/api'`，并将后续所有 `${apiBaseUrl}/` 替换为 `${API_BASE}/`
  - 修改 `src/stores/report.ts:43`：`ref<string>(import.meta.env.VITE_API_BASE_URL || '/api')` → `ref(API_BASE)`（类型自动推断），import 追加
  - 修改 `src/components/ShareModal.vue:35`：`const apiBase = import.meta.env.VITE_API_BASE_URL || '/api'` → `import { API_BASE } from '@/constants/api'`，并将后续所有 `${apiBase}/` 替换为 `${API_BASE}/`
  - 修改 `src/views/UploadView.vue:80`：`fetch('/api/share/${...}'` → `fetch(\`${API_BASE}/share/${...}\``（消除硬编码），import 追加
  - 验证：TypeScript 编译无报错，四个文件不再出现 `VITE_API_BASE_URL`
  - 风险：**极低**，纯常量提取

- [x] **T16** · [3.21] ShareModal `_compressForEdit` 改用 `compressImageForUpload` ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 现状：L577–600 的私有函数 `_compressForEdit(file)` 与 `src/utils/image.ts` 中 `compressImageForUpload` 的 highQuality 路径逻辑完全重复
  - 改动：
    1. 在 `<script setup>` 顶部 import 追加 `import { compressImageForUpload } from '@/utils/image'`
    2. 删除 `_compressForEdit` 函数（L577–600，共24行）
    3. `uploadEpisodeImage` 中调用 `_compressForEdit(file)` 的一行改为：`const { highQuality: compressed } = await compressImageForUpload(file)`
  - 验证：上传图片功能正常，压缩质量不变（同为 1920px × 90% JPEG）
  - 风险：**极低**，逻辑等价替换，`compressImageForUpload` 已在 UploadView 验证

- [x] **T17** · [3.21] ShareModal `applyStyle` / `runASR` 手写 SSE 循环改用 `readSSEStream` ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 现状：`applyStyle`（L443–469）和 `runASR`（L542–568）各有一套手写 `reader.read()` SSE 解析循环（`while true` + `buf.split('\n')` + `data:` 前缀解析），与 `src/utils/sse.ts` 的 `readSSEStream` 完全等价
  - 接口确认：`readSSEStream(resp, (msg) => boolean | void)`，回调返回 `true` 提前停止
  - 改动（`applyStyle`）：
    - 删除手写 while 循环（约26行）
    - 改为 `await readSSEStream(res, (msg: any) => { if (msg.type === 'token') {...} else if (msg.type === 'done') { return true } else if (msg.type === 'error') {...} })`
  - 改动（`runASR`）：
    - 删除手写 while 循环（约26行）
    - 改为 `await readSSEStream(res, (msg: any) => { if (msg.type === 'text') {...} else if (msg.type === 'done') {...} })`
  - 在 `<script setup>` 顶部追加 `import { readSSEStream } from '@/utils/sse'`
  - 验证：文风应用和语音转写功能正常，流式输出行为不变
  - 风险：**低**，逻辑等价替换，`readSSEStream` 已在 UploadView 验证；注意 `applyStyle` 中 `streamDone` 标志需用回调返回 `true` 代替

- [x] **T18** · [3.20 + 3.10] ShareModal 录音模块改用 `useRecorder` composable ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 现状：L483–526 有完整的录音状态群（`isRecording`、`recordingTime`、`_mediaRecorder`、`_mediaStream`、`_audioChunks`、`_recTimer`、`startRecording`、`stopRecording`、`formatRecTime`、`onUnmounted` 中的清理代码），共约44行，与 T11 前 UploadView 完全一致
  - 改动：
    1. 删除上述变量/函数（约44行）
    2. 在 `<script setup>` 顶部追加 `import { useRecorder } from '@/composables/useRecorder'`
    3. 改为调用：
       ```ts
       const { isRecording, recordingTime, formatRecordingTime, startRecording, stopRecording } = useRecorder({
         onAudioReady: (audioFile) => runASR(audioFile, editBody, url => { editAudioUrl.value = url }),
         onError: (msg) => { editError.value = msg },
       })
       ```
    4. `onUnmounted` 中删除录音相关清理代码（composable 内部已处理）
    5. 模板中 `formatRecTime(recordingTime)` 改为 `formatRecordingTime(recordingTime)`
  - 验证：录音、停止、ASR 转写功能正常；onUnmounted 清理正确释放 MediaStream
  - 风险：**低中**（需确认 `onAudioReady` 回调中 `runASR` 的参数顺序与 useRecorder 预期一致）

- [x] **T19** · [3.17] UploadView 提取 `findCurrentEp()` 消除重复的 episode 查找循环 ✓ done
  - 文件：`src/views/UploadView.vue`
  - 现状：`_generateReport`（约 L481–487）和 `handleFinish`（约 L532–538）各有相同的 6 行 for 循环，查找 `reportData.episodes` 中 `round_index` 等于当前 round 的 episode
  - 提取（在 `_setupRoundForGeneration` 上方）：
    ```ts
    const findCurrentEp = () =>
      reportStore.reportData?.episodes.find(
        ep => (ep as any).round_index === (reportStore.currentRound?.round_index ?? 0)
      ) ?? null
    ```
  - `_generateReport` 中的 for 循环替换为：
    ```ts
    const ep = findCurrentEp()
    if (ep) (ep.copywriting as any).original_body = snapshotOriginalText
    ```
  - `handleFinish` 中的 for 循环替换为：
    ```ts
    const ep = findCurrentEp()
    if (ep) ep.copywriting.body = textContent.value
    ```
  - 验证：报告生成后 `original_body` 写入正确；`handleFinish` 小改动直接跳转正常
  - 风险：**低**，纯逻辑等价简化，不引入新状态

---

## 任务依赖关系

```
T15 (独立，可随时执行)
T16 (独立，依赖 T13 已完成 ✓)
T17 (独立，依赖 T8 已完成 ✓；建议在 T16 之后，ShareModal 更小更清晰)
T18 (独立，依赖 T11 已完成 ✓；建议在 T17 之后)
T19 (独立，可随时执行)
```

---

## 当前状态

**已完成**：
- T15 — 新建 `src/constants/api.ts`，导出 `API_BASE`；`auth.ts` / `report.ts` / `ShareModal.vue` / `UploadView.vue` 四处分散的 `VITE_API_BASE_URL || '/api'` 统一替换为常量引用
- T16 — ShareModal 删除 `_compressForEdit` 函数（24行），改用 `compressImageForUpload` 工具函数，消除重复代码
- T17 — ShareModal 的 `applyStyle` 和 `runASR` 两处手写 SSE 循环（共约52行）替换为 `readSSEStream` 工具函数调用，消除重复代码
- T18 — ShareModal 删除 44 行录音状态群（`isRecording`、`recordingTime`、`_mediaRecorder`、`_mediaStream`、`_audioChunks`、`_recTimer`、`formatRecTime`、`startRecording`、`stopRecording`），改用 `useRecorder` composable；同时删除 `handleClose` 和 `onUnmounted` 中的手动清理代码（composable 内部已处理）

- T19 — UploadView 提取 `findCurrentEp()` 单行辅助函数，`_generateReport` 和 `handleFinish` 两处相同的 6 行 for 循环各替换为 2 行（`.find()` + 赋值），消除重复代码

**下一次执行**：T15–T19 全部完成，第三轮重构结束。如需继续，参考文末"元 Prompt"开启 refactor4.md。

---

## 元 Prompt（下一轮重构文档自我维护指引）

当 T15–T19 全部完成后，如需开启**第四轮**重构，创建 `refactor4.md` 时参考以下方向：

1. **class.md 3.19 内幕交易**：`ShareModal.vue` 直接构造多达 10+ 处 `fetch('/api/share/...')` 调用，与 `report.ts` store 的职责边界模糊。可考虑将 `ShareModal` 的 API 调用（`fetchPerms`、`acquireEditLock`、`saveEdit`、`fetchVersions`、`restoreVersion` 等）统一到 `src/services/shareService.ts`。
2. **class.md 3.20 过大的类**：`ShareModal.vue` 仍有三个独立关注点（分享链接、编辑表单、版本历史）。T16/T17/T18 完成后重新评估是否拆分为 `ShareTab.vue`、`EditTab.vue`、`HistoryTab.vue` 子组件。
3. **class.md 3.8 霰弹式修改（续）**：`ShareModal.vue` 中多处硬编码 `localStorage.getItem('auth_token')` 获取 token，应统一使用 `authStore.token`（已有 store 提供）。
4. **过长模板**：`ShareModal.vue` 模板约 310 行；`UploadView.vue` 模板约 235 行。T18 完成后重新评估模板拆分可行性。
5. **refactor4.md 应同样包含**：自动化协议（与本文件相同格式）+ 新一轮分析 + 任务列表 + 元 Prompt（指向第五轮方向）。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
