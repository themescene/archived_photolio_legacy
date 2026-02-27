# 重构计划 — annualreport

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 refactor.md 然后执行"时，你必须：

1. **通读本文件全部内容**（包括项目背景、分析结论、任务列表）
2. **定位第一个 `[ ]` 状态的任务**
3. **用 Read 工具读取该任务标注的源文件**，理解上下文
4. **执行重构**（Edit 工具修改代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`refactor: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 refactor.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

---

## 项目背景

**路径**：`f:\xiedao\vue\demo\annualreport`
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**核心文件**：
- `src/views/UploadView.vue` — 主视图，1082行，状态机 HOME/UPLOAD/COMPOSE
- `src/services/coupletService.ts` — AI 对联服务，调用千问 API
- `src/composables/usePlayer.ts` — 播放器逻辑
- `src/stores/report.ts` — 报告数据 Pinia store
- `src/types/index.ts` — 全局类型定义
- `src/constants/editor.ts` — 文风/模板常量

---

## 代码异味分析结论（本对话完成）

### 3.1 神秘命名
| 位置 | 问题 |
|---|---|
| `coupletService.ts:25` | `callZhipuAPI` 实际调千问(Qwen)，名实不符 |
| `UploadView.vue:390` | `_segId()` 含义不明，靠 `_` 前缀伪装私有 |
| `UploadView.vue:374` | `_styleAbort`/`_asrAbort` 用 `_` 伪私有 |
| `UploadView.vue:94-186` | 约100行 IndexedDB 逻辑全埋在视图组件里，函数名全加 `_` 前缀 |

### 3.2 重复代码
| 位置 | 问题 |
|---|---|
| `coupletService.ts:95 vs 200` | `generateRiddleA` 和 `generateMatchB`：recognitionPrompt 完全相同，JSON 解析逻辑完全相同（15行×2） |
| `UploadView.vue:536 vs 682` | `startImmediateASR` 和 `applyStyleFilter` 的 SSE 流读取骨架完全相同（~25行×2） |
| `usePlayer.ts:135 vs 157` | `startImageRotation` 和 `restartImageRotation` 内容完全相同 |
| `types/index.ts:5` vs `constants/editor.ts:1` | `StyleKey` 两处定义；`TemplateType` vs `TemplateId` 语义重叠 |

### 3.3 过长函数
| 函数 | 行数 | 职责 |
|---|---|---|
| `UploadView.vue handleImageSelect` | ~117行 | 校验+高清压缩+缩略图生成+存store+触发AI |
| `UploadView.vue applyStyleFilter` | ~136行 | 缓存检查+SSE流+段落更新+报告生成 |
| `UploadView.vue handleFinish` | ~68行 | 三条分支各有重复的 isGenerating 管理 |
| `coupletService.ts generateRiddleA/B` | ~100行各 | 识图+生成+JSON解析三件事揉在一起 |

### 3.5 全局数据
| 位置 | 问题 |
|---|---|
| `coupletService.ts:19-20` | 模块级 `console.log`，import 时立即执行，污染所有环境 |
| `UploadView.vue` | 8个 `let` 非响应式变量散落在 setup 块（bgTimer/mediaRecorder/mediaStream/audioChunks等）|

### 3.6 可变数据
| 位置 | 问题 |
|---|---|
| `stores/report.ts:214` | 通过 computed.value 直接赋值嵌套属性，状态修改点分散 |
| `stores/report.ts:307` | `saveShare` 直接 `localStorage.getItem('auth_token')` 而非用 `authStore.token` |

---

## 重构任务列表

优先级从高到低（改动小收益大的先做）：

- [x] **T1** · [3.1] 重命名 `callZhipuAPI` → `callVisionAPI` ✓ done
  - 文件：`src/services/coupletService.ts`
  - 改动：函数定义第25行 + 第65行报错字符串 + 第104行、第140行、第207行、第245行调用处（共6处）
  - 风险：低，纯改名

- [x] **T2** · [3.5] 删除模块级 console.log 副作用 ✓ done
  - 文件：`src/services/coupletService.ts`
  - 改动：删除第19-20行两句 `console.log`
  - 风险：极低

- [x] **T3** · [3.2] 删除 `restartImageRotation`，统一用 `startImageRotation` ✓ done
  - 文件：`src/composables/usePlayer.ts`
  - 改动：删除 `restartImageRotation` 函数（L157-168），将 L215/L222 两处调用改为 `startImageRotation()`，并从 return 对象中删除该导出
  - 风险：低，逻辑完全等价

- [x] **T4** · [3.2] 提取 `parseAIJsonResponse()` 工具函数，消除 coupletService 内重复 JSON 解析 ✓ done
  - 文件：`src/services/coupletService.ts`
  - 改动：在文件顶部新增纯函数 `parseAIJsonResponse(content: unknown): unknown`（提取 firstBrace/lastBrace 逻辑），替换 `generateRiddleA` 和 `generateMatchB` 中的两段重复解析代码
  - 风险：低，有完善的 fallback 返回值保护

- [x] **T5** · [3.2+3.1] 提取图片识别步骤，消除 coupletService 内另一处重复 ✓ done
  - 文件：`src/services/coupletService.ts`
  - 改动：提取 `recognizeImage(base64Image: string): Promise<string>` 函数（识图→返回描述文字），供 `generateRiddleA` 和 `generateMatchB` 共用，同时删除两处完全相同的 `recognitionPrompt` 字符串
  - 风险：低

- [x] **T6** · [3.6] 修复 `saveShare` 直接读 localStorage 的问题 ✓ done
  - 文件：`src/stores/report.ts`
  - 改动：在 store 顶部 import `useAuthStore`，将 L307 的 `localStorage.getItem('auth_token')` 替换为 `useAuthStore().token`
  - 注意：Pinia store 内调用另一个 store 需要在 action 内部调用 `useAuthStore()`，不能在 store 顶层调用
  - 风险：低

- [x] **T7** · [3.3+3.1] 提取 IndexedDB 缩略图缓存为独立 composable ✓ done
  - 新文件：`src/composables/useThumbnailCache.ts`
  - 从 `UploadView.vue` 提取：`_DB_NAME/_DB_STORE/_THUMB_TTL/_openThumbDB/_getThumb/_setThumb/_compressToCardThumb/_cacheShareThumbnails/_createdObjectURLs`（约100行）
  - 导出：`{ getThumb, setThumb, compressToCardThumb, cacheShareThumbnails, revokeAll }`
  - UploadView 改为 import 并调用该 composable
  - `cacheShareThumbnails` 改为接受 `onUpdate` 回调，解耦对 `myShares` 的直接依赖
  - `_createdObjectURLs` 生命周期由 composable 内 `onUnmounted` 自动管理，UploadView 无需手动 revokeAll

- [x] **T8** · [3.2] 提取 SSE 流读取工具函数 ✓ done
  - 新文件：`src/utils/sse.ts`
  - 提取通用的 SSE 读取骨架：`readSSEStream(resp: Response, onMessage: (msg: unknown) => boolean | void): Promise<void>`（返回 `true` 表示提前终止，等价于旧代码的 `streamDone = true; break`）
  - 删除 `startImmediateASR` 中的 `!resp.body` 检查 + reader/decoder/buf + while 循环（~25行）
  - 删除 `applyStyleFilter` 中的 `!resp.body` 检查 + reader/decoder/buf/streamDone + while 循环（~30行）
  - 两处业务回调均改为 `await readSSEStream(resp, (msg) => { ... })`
  - 风险：中（需要准确分离通用骨架和业务逻辑回调）

---

## 当前状态

**已完成**：
- T1 ✓ `callZhipuAPI` → `callVisionAPI`，共6处（含报错字符串），`src/services/coupletService.ts`
- T2 ✓ 删除 `coupletService.ts` 第19-20行模块级 `console.log`，消除 import 时的副作用
- T3 ✓ 删除 `usePlayer.ts` 中 `restartImageRotation` 重复函数，L214/L221 改为 `startImageRotation()`
- T4 ✓ 提取 `parseAIJsonResponse()` 工具函数，替换 `coupletService.ts` 中两段相同的 JSON 解析块
- T5 ✓ 提取 `recognizeImage()` 函数，删除 `generateRiddleA`/`generateMatchB` 中两段相同的识图代码
- T6 ✓ `saveShare` 中 `localStorage.getItem('auth_token')` → `useAuthStore().token`
- T7 ✓ 新建 `src/composables/useThumbnailCache.ts`，从 `UploadView.vue` 迁出 ~100 行 IndexedDB 逻辑；`cacheShareThumbnails` 改用 `onUpdate` 回调解耦；ObjectURL 生命周期由 composable 自动管理
- T8 ✓ 新建 `src/utils/sse.ts`，提取 `readSSEStream` 通用函数；`startImmediateASR` 和 `applyStyleFilter` 各删除 ~25行骨架代码，改为回调式 `await readSSEStream(resp, (msg) => { ... })`
- 代码异味 3.1-3.6 全面分析
- MD 文件整理：`docs/` 目录创建，4个文档迁入，3个旧日志合并为 `docs/CHANGELOG.md`，过时的 `PROJECT_GUIDE.md` 删除

**下一次执行**：所有计划任务（T1-T8）均已完成。如需继续优化，可考虑：
- `_segId` 改为 `genSegId`（[3.1] 神秘命名）
- `handleImageSelect` 拆分压缩/缩略图/分析三个子函数（[3.3] 过长函数）
- `handleFinish` 三条分支的 isGenerating 管理提取（[3.3] 过长函数）

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
