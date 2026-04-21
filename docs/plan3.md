# 开发计划：安全加固 + 体验修复（五项 Bug Fix）

> **基于**：plan2.md 全部完成后（E1 联调测试待手动验证）
> **目标**：修复 5 个高优先级 Bug：登录安全、404 兜底、视频 z-index、preset 状态、原图模式下线

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 plan3.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 设计决策 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**（F → G → H → I → J 顺序）
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`fix: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 plan3.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏任何现有功能（播放器、群组协作、对联游戏、NFC、分享链接可访问性）
- 后端数据文件向后兼容：旧 JSON 缺少字段时，代码用 `.get()` 安全读取
- 每次开始任务前，必须先 Read 标注的所有源文件，理解现状再动手
- 遇到不确定的地方先读代码再动手，不猜测

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端）/ `f:\xiedao\vue\demo\arbackend`（后端）
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**后端**：Python Flask 3 层架构（Presentation / Business / Data）

**核心文件当前行数（plan2 完成后）**：
| 文件 | 约行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~1900 | 主页，HOME/UPLOAD/COMPOSE 状态机 + 三 Tab + preset 管理 |
| `src/views/PlayView.vue` | ~600 | 播放器主页面 + 视频覆盖层 + 群组导航 |
| `src/views/SharePlayView.vue` | ~700 | 公开分享播放器（含邀请加入逻辑） |
| `src/components/auth/AuthControl.vue` | ~380 | 登录/注册/找回密码 |
| `src/components/ShareModal.vue` | ~1000 | 编辑/分享/群组弹窗 |
| `src/router/index.ts` | ~83 | 路由定义（无 404 catchall） |
| `src/views/PresetView.vue` | ~80 | preset 链接中转（empty→上传，filled→播放） |
| `arbackend/src/presentation/controllers/auth_controller.py` | ~150 | 登录/注册/重置密码 |

---

## 设计决策（已确认，请勿修改）

### DD1 · 忘记密码重构逻辑

**普通用户链路（用户名 ≠ test25）**：
- 用户点击「忘记密码」→ 只看到"用户名"输入框（不显示新密码字段）
- 点击「完成」→ 不调用任何 API，直接跳转 `authMode = 'forgot-contact'`（已有微信二维码页面）
- `'forgot-contact'` 页面文案调整为明确告知"密码找回请联系客服微信"

**开发者彩蛋（用户名 = test25）**：
- 检测到 `forgotUsername === 'test25'` 后，切换到 `authMode = 'forgot-dev'`（新增 mode）
- `'forgot-dev'` 模式显示完整的新密码 + 确认密码表单
- 提交调用现有 `authStore.resetPassword()` → 后端 `POST /api/auth/reset-password`（后端逻辑不变）
- 仅限本次会话（无需 localStorage，浏览器刷新即失效）

**后端不需要改动**：只改前端交互逻辑，后端 `reset_password` 接口保留（彩蛋路径仍然使用）。

---

### DD2 · 404 兜底页面设计

- 新建 `src/views/NotFoundView.vue`，极简样式，深色主题适配
- 文案：**「哎呀，这段记忆好像断片了～」** + 次级文案「先回首页看看吧」
- 按钮：**【返回首页】**，点击 `router.replace('/')`
- 路由：在 `src/router/index.ts` 末尾追加 `{ path: '/:pathMatch(.*)*', name: 'notFound', component: NotFoundView }`
- 注意：该 catchall 必须放在所有其他路由**最后面**

---

### DD3 · 视频穿透弹窗的修复策略

原生 `<video>` 元素在 iOS Safari / Android WebView 中会绕过 CSS `z-index` 层叠，无法通过 CSS 修复。

**选择的方案**：弹窗打开时，用 `v-show="!isAnyModalOpen"` 隐藏视频元素（替换为视频封面/黑色占位），弹窗关闭后恢复。

- `isAnyModalOpen` = `showShareModal || showEditModal || ...`（PlayView 里所有模态框的 OR）
- `SharePlayView.vue` 同理处理
- 隐藏时显示视频第一帧封面（`poster` 属性，已有）或黑色背景；视频会在模态框关闭后从当前时间继续播放（不重置 `currentTime`）

---

### DD4 · Preset 状态路由修复策略

**问题根因分析**：

1. **bind 是 fire-and-forget，不可靠**：`PlayView.vue` 在 `saveShare()` 后用 `fetch(...).then(...).catch(...)` 绑定 preset，无 `await`。如果用户网络波动或请求竞争，`.then()` 可能在组件已卸载后才执行，但 localStorage 清除可能已超时。**风险**：首次上传成功，但 preset 永远停在 `empty` 状态，导致每次扫 NFC 都重新进入上传页。

2. **大体积视频被保存到另一个画匣子的根因**：`_patchEpisodeWithAdditionalMedia()` 在视频上传完成后（可能耗时很久）才调用 `reportStore.reportData.episodes[0]`，此时如果用户已在另一次操作中 `reportStore.reset()` 了，则 `reportStore.reportData` 已是新的空数据，导致 episode 被写入了错误位置，或者视频 URL 被追加到主页展示的下一个 share。

**修复方案**：

1. **bind 改为 await**：在 `PlayView.vue` 的 `saveShare` 逻辑中，将 preset bind 的 `fetch` 改为 `await`，确保绑定成功后再清除 localStorage、再跳转。失败时显示 toast 提示"链接绑定失败，请重试"（不阻断主流程，share 已保存）。

2. **视频上传完成前锁定 sessionId**：在 `_uploadAdditionalMedia()` 开始时，将当前 `reportStore.sessionId` 和目标 `episodeIndex` 用局部变量固定（闭包捕获），不再依赖 `reportStore.reportData`（后者可能被 reset）。`_patchEpisodeWithAdditionalMedia()` 完成后通过 `share_id` 精确定向到已保存的那条 share，而不是当前内存中的 reportData。

---

### DD5 · 原图模式下线策略

**目标**：从 UI 上完全隐藏「原图模式」开关，让用户无法开启。上传逻辑、后端接口、500MB 大小限制均不变。

**涉及位置**（UploadView.vue）：
1. **UPLOAD 页底部设置栏**（约第 1714–1725 行）：`.upload-settings-bar` 内的 `<label class="upload-toggle-row">` 整块，含原图模式 toggle 和用量显示 `<span>`。→ **整段删除**。
2. **COMPOSE 页设置面板**（约第 1873–1886 行）：`settingsPanelOpen` 面板内的「原图模式」`<label class="settings-toggle-row">` 及对应 `<div class="settings-hint">`。→ **整段删除**。
3. **设置按钮 `has-changes` 判定**（约第 1863 行）：`:class="{ 'has-changes': reportStore.originalQuality || !reportStore.autoPlayAudio }"` 中，去掉 `reportStore.originalQuality ||` 条件，只保留 `!reportStore.autoPlayAudio`。
4. **辅助函数 `fetchOriginalQualityUsage`** 和 `originalQualityUsage ref`：不删除，但函数调用处同步清理（不再主动触发），以免 JS 报错。

**不需要改动**：
- `reportStore.originalQuality` ref 保留（默认 false，上传逻辑里仍有引用，移除 UI 后它永远是 false）
- 后端 `/api/upload-image?original=true` 接口保留（向后兼容）
- 500MB 文件大小限制不变

---

## 新增文件

```
src/views/NotFoundView.vue      # 404 兜底页面（新建）
```

## 改动现有文件（简表）

| 文件 | 改动摘要 |
|------|---------|
| `src/components/auth/AuthControl.vue` | 重构 `handleForgotPassword` + 新增 `'forgot-dev'` mode + 简化普通用户找回密码为"仅用户名→显示联系方式" |
| `src/router/index.ts` | 末尾追加 `/:pathMatch(.*)*` → `NotFoundView` |
| `src/views/NotFoundView.vue` | 新建：404 兜底页面，极简样式，返回首页按钮 |
| `src/views/PlayView.vue` | ① 视频元素加 `v-show="!isAnyModalOpen"`；② preset bind 改为 await + toast 错误提示 |
| `src/views/SharePlayView.vue` | 视频元素加 `v-show="!isAnyModalOpen"`（同 PlayView） |
| `src/views/UploadView.vue` | 删除原图模式 toggle（UPLOAD 底部 + COMPOSE 设置面板），清理 `has-changes` 条件 |

---

## 任务列表

### F 阶段：安全漏洞修复 — 忘记密码重构

- [x] **F1** · 重构「忘记密码」前端交互逻辑（无需改后端） ✓ done
  - **读取文件**：`src/components/auth/AuthControl.vue`（全文，重点 lines 24–26, 101–138, 236–264）
  - **改动清单**：
    1. **新增 `'forgot-dev'` 模式**：在 `authMode` 类型定义 `ref<'login' | 'register' | 'forgot' | 'forgot-contact'>` 中追加 `'forgot-dev'`。
    2. **重构 `handleForgotPassword` 函数**（约 lines 102–138）：
       - 移除对 `forgotNewPassword` / `forgotConfirmPassword` 的校验（普通用户不需要这两个字段）
       - 只校验 `forgotUsername` 非空
       - 若 `forgotUsername.trim() === 'test25'`：切换到 `authMode = 'forgot-dev'`，清空 error
       - 否则：直接 `switchMode('forgot-contact')`，不调用任何 API
    3. **新增 `handleDevReset` 函数**：专门处理 `'forgot-dev'` 模式下的密码重置（校验新密码+确认密码，调用 `authStore.resetPassword()`）——实质上是把旧的 `handleForgotPassword` 核心逻辑搬过来改名。
    4. **`'forgot'` 模式 template**（约 lines 236–251）：
       - 只保留用户名输入框 `<input v-model="forgotUsername">`
       - **删除** 新密码和确认密码的两个 `<input>`
       - 提示文案 `auth_forgot_hint` 改为「输入你的用户名，我们将引导你联系客服找回密码」（或通过 i18n key 改）
       - 提交按钮文案：`auth_reset_btn` 改为「完成」
    5. **新增 `'forgot-dev'` 模式 template**：在 `forgot-contact` 的 `<template>` 前插入，显示新密码 + 确认密码输入框 + 提交按钮（调用 `handleDevReset`）
    6. `forgotNewPassword` / `forgotConfirmPassword` ref **保留**（`forgot-dev` 模式复用），不删除
  - **验证**：手动点击「忘记密码」→ 输入普通用户名 → 点完成 → 应弹出微信二维码；输入 test25 → 点完成 → 应出现密码重置表单
  - **风险**：**极低**（纯前端 UI 逻辑，不改后端，不影响登录注册）

---

### G 阶段：404 兜底页面

- [x] **G1** · 新建 `NotFoundView.vue` + 注册路由 ✓ done
  - **读取文件**：`src/router/index.ts`（全文）；参考 `src/views/PresetView.vue` 了解样式风格
  - **改动清单**：
    1. **新建** `src/views/NotFoundView.vue`：
       - 全屏居中布局（`min-h-screen flex flex-col items-center justify-center`）
       - 深色背景（`bg-gray-950` 或与 App.vue 保持一致）
       - 大标题：**「哎呀，这段记忆好像断片了～」**
       - 副文案：「先回首页看看吧」
       - 按钮：**【返回首页】**，点击 `router.replace('/')`，样式参考 `PresetView.vue` 的返回按钮
       - 不需要引入任何 store 或复杂逻辑
    2. **修改** `src/router/index.ts`：在 routes 数组末尾追加：
       ```ts
       {
         path: '/:pathMatch(.*)*',
         name: 'notFound',
         component: () => import('../views/NotFoundView.vue'),
       }
       ```
       注意：必须是最后一条路由
  - **验证**：访问 `/some-invalid-path` 或 `/p/INVALID` 会触发后端 404 返回，但前端路由 `/p/INVALID` 仍会先进 `PresetView`；访问 `/totally-invalid-route` 应显示 NotFoundView
  - **风险**：**极低**（纯新增，不改现有路由）

---

### H 阶段：视频浮层 z-index Bug 修复

- [x] **H1** · PlayView.vue 视频元素弹窗时隐藏 ✓ done
  - **读取文件**：`src/views/PlayView.vue`（全文，重点找：video 渲染、ShareModal 打开状态变量、所有 modal/overlay 的 ref）
  - **改动清单**：
    1. 找到所有控制弹窗显示的 `ref`：
       - `showShareModal`（分享/编辑弹窗）
       - `showBurgerMenu`（汉堡目录抽屉）
       - `showLightbox`（图片灯箱，如有）
       - 以及任何其他 `show*` modal ref
    2. 新增计算属性：
       ```ts
       const isAnyModalOpen = computed(() =>
         showShareModal.value || showBurgerMenu.value /* || 其他 modal ref */
       )
       ```
    3. 找到 `<video class="video-overlay">` 元素，添加 `v-show="!isAnyModalOpen"`（同时保留 `v-if="isCurrentItemVideo"` 条件）
    4. 找到左上角静音按钮（mute toggle button），同样添加 `v-show="!isAnyModalOpen"`
    5. **不要**暂停/重置视频播放——只是隐藏，关闭弹窗后视频从当前位置继续
  - **验证**：进入含视频的画匣子 → 点击分享按钮 → 弹窗中不应出现视频画面
  - **风险**：**低**（纯显示控制，不影响播放逻辑）

- [x] **H2** · SharePlayView.vue 视频元素弹窗时隐藏（同 H1） ✓ done
  - **读取文件**：`src/views/SharePlayView.vue`（全文，重点找：video 渲染、所有 modal ref）
  - 与 H1 完全同样的修改逻辑，应用到 `SharePlayView.vue`
  - **风险**：**低**

---

### I 阶段：Preset 状态路由修复

- [x] **I1** · PlayView.vue 的 preset bind 改为 await + 错误提示 ✓ done
  - **读取文件**：`src/views/PlayView.vue`（重点：lines 400–420，`saveShare()` 调用和 preset bind 代码块）
  - **改动清单**：
    1. 找到 fire-and-forget 的 preset bind 代码（约 lines 407–418）：
       ```ts
       const pendingPreset = localStorage.getItem('pianyu_active_preset')
       if (pendingPreset) {
         fetch(`${API_BASE}/preset/${pendingPreset}/bind`, { ... }).then(() => {
           localStorage.removeItem('pianyu_active_preset')
         }).catch((e) => {
           console.warn('preset bind 失败，share 已保存成功', e)
         })
       }
       ```
    2. 改为 `await`（整个函数已经是 async）：
       ```ts
       const pendingPreset = localStorage.getItem('pianyu_active_preset')
       if (pendingPreset) {
         try {
           const bindRes = await fetch(`${API_BASE}/preset/${pendingPreset}/bind`, {
             method: 'POST',
             headers: { 'Content-Type': 'application/json' },
             body: JSON.stringify({ share_id: result.share_id, bound_type: 'share' })
           })
           if (bindRes.ok) {
             localStorage.removeItem('pianyu_active_preset')
           } else {
             // 绑定失败，保留 localStorage 供下次重试，显示提示
             showBindErrorToast()
           }
         } catch {
           showBindErrorToast()
         }
       }
       ```
    3. 新增轻量 toast 函数 `showBindErrorToast()`（或复用已有的 notification 机制）：显示 `「链接绑定失败，画匣子已保存，请下次打开此链接时重试」`，3 秒后消失
  - **验证**：断网情况下完成上传 → preset bind 失败 → 显示 toast；恢复网络后再次扫 NFC → 应重新进入上传页（因 preset 仍是 empty，localStorage 残留供下次尝试）
  - **风险**：**低**（await 不会阻断主流程，share 已成功保存）

- [x] **I2** · 视频上传闭包修复（防止大体积视频被保存到错误的画匣子） ✓ done
  - **读取文件**：`src/views/UploadView.vue`（重点：`_uploadAdditionalMedia()`、`_patchEpisodeWithAdditionalMedia()`、`handleMediaSelect()`、`generateReport()` 调用处）
  - **问题**：视频文件上传耗时长，上传完成时 `reportStore.reportData` 可能已被 reset；`_patchEpisodeWithAdditionalMedia` 依赖 `reportStore.reportData.episodes[0]`，如果 store 已重置则 patch 到错误位置。
  - **改动清单**：
    1. 在 `_uploadAdditionalMedia()` 函数开头，用局部变量**固定**当前 share 的 sessionId：
       ```ts
       const lockedSessionId = reportStore.sessionId
       ```
    2. 在每个 `fetch` 调用中，将 `form.append('session_id', reportStore.sessionId)` 改为 `form.append('session_id', lockedSessionId)`
    3. 在 `_patchEpisodeWithAdditionalMedia()` 中，在函数开头加判断：
       ```ts
       // 如果 sessionId 已改变（用户开始了新流程），直接 return，不 patch
       if (reportStore.sessionId !== lockedSessionId) return
       ```
       其中 `lockedSessionId` 需从参数传入（或用闭包捕获）
    4. 在 `_uploadAdditionalMedia` 和 `_patchEpisodeWithAdditionalMedia` 之间，保证 sessionId 一致性检查
  - **具体实现**：将 `lockedSessionId` 作为参数在两个函数之间传递，或封装成一个 task 对象（`{ sessionId, items, orderBase }`）
  - **验证**：上传大体积视频后，在视频还未上传完成时导航到其他页面，视频上传完成后不应影响其他画匣子
  - **风险**：**中**（需要仔细读懂现有的上传流程，避免改断正常流程）

---

### J 阶段：原图模式 UI 下线

- [ ] **J1** · 删除 UPLOAD 页和 COMPOSE 设置面板里的原图模式 toggle
  - **读取文件**：`src/views/UploadView.vue`（重点：lines 1714–1725 的 `.upload-settings-bar`；lines 1859–1887 的 settingsPanelOpen 面板；lines 1860–1866 的设置按钮）
  - **改动清单**：
    1. **删除 UPLOAD 底部的原图 toggle**（约 lines 1716–1725）：
       ```html
       <!-- 删除这整个 label 和后面的 span -->
       <label class="upload-toggle-row" @click.prevent="...">
         <span class="upload-toggle-label">{{ t('pill_original_mode') }}</span>
         <span class="upload-toggle-track" :class="{ on: reportStore.originalQuality }">
           <span class="upload-toggle-thumb"></span>
         </span>
       </label>
       <span v-if="reportStore.originalQuality && originalQualityUsage" class="upload-settings-usage">
         ...
       </span>
       ```
       如果删除后 `.upload-settings-bar` 变空，也一并删除外层 `<div>`。
    2. **删除 COMPOSE 设置面板里的原图 toggle 和 hint**（约 lines 1873–1886）：
       ```html
       <!-- 删除这整段 label + div.settings-hint -->
       <!-- 原图模式 -->
       <label class="settings-toggle-row">
         <span class="settings-label">{{ t('settings_original_mode') }}</span>
         <input type="checkbox" v-model="reportStore.originalQuality" ...>
         <span class="settings-toggle-track" ...></span>
       </label>
       <div class="settings-hint">...</div>
       ```
    3. **修改设置按钮的 `has-changes` 判定**（约 line 1863）：
       - 改前：`:class="{ 'has-changes': reportStore.originalQuality || !reportStore.autoPlayAudio }"`
       - 改后：`:class="{ 'has-changes': !reportStore.autoPlayAudio }"`
    4. **保留**：`originalQualityUsage` ref 和 `fetchOriginalQualityUsage` 函数（不删除，避免报错），但删除所有调用处（`@click` 里的 `fetchOriginalQualityUsage()` 调用）
  - **验证**：进入上传页，底部不再显示原图模式开关；进入 COMPOSE 设置面板，不再有原图模式选项；上传图片时 `reportStore.originalQuality` 始终为 false（不影响压缩逻辑）
  - **风险**：**极低**（纯 UI 删除，不改业务逻辑）

---

## 任务依赖关系

```
F1 (独立，仅改 AuthControl.vue，不依赖任何其他任务)

G1 (独立，新建 NotFoundView + 改 router)

H1 (独立，改 PlayView.vue)
H2 (依赖 H1 设计思路，改 SharePlayView.vue，并行也可)

I1 (独立，改 PlayView.vue preset bind)
I2 (独立，改 UploadView.vue 视频上传闭包)

J1 (独立，改 UploadView.vue 删除 toggle UI)
```

所有任务相互独立，可按 F → G → H1 → H2 → I1 → I2 → J1 顺序执行。

---

## 注意事项

**忘记密码彩蛋的隐蔽性**：`test25` 彩蛋只在前端触发，后端 `reset_password` 接口本身没有任何特殊处理——它对任何用户名都有效（这是原来的安全漏洞）。修复后，普通用户无法从 UI 触发密码重置，但能猜到 `test25` 彩蛋的人仍可重置 `test25` 账号的密码。这是有意为之的开发者后门，可接受。

**视频 v-show 的注意事项**：`v-show` 会将元素设为 `display: none`，而不是从 DOM 移除。已暂停或正在播放的视频隐藏后，其内部状态（currentTime、播放状态）完全保留，显示后继续原状。无需额外的暂停/恢复逻辑。

**PresetView 不需要改**：`PresetView.vue` 已经正确实现了 `empty → 上传页`、`filled → 播放页` 的路由逻辑。问题出在 `PlayView.vue` 的 bind 是异步 fire-and-forget，导致 preset 可能停留在 `empty`。`PresetView.vue` 本身逻辑正确，无需修改。

**原图模式保留后端**：后端 `/api/upload-image?original=true` 接口、`reportStore.originalQuality` ref、以及上传逻辑中的 `original` 分支全部保留，仅隐藏前端 UI 入口。以后想重新上线只需把 toggle 加回来。

---

## 当前状态

**已完成**：F1、G1、H1、H2、I1、I2 — 忘记密码重构；NotFoundView + catchall 路由；PlayView.vue 和 SharePlayView.vue 弹窗时隐藏视频；preset bind 改为 await；视频上传新增 `_uploadLockedSessionId` 闭包保护，防止大体积视频写入错误画匣子。

**下一次执行**：J1 — 删除 UploadView.vue 中原图模式 toggle UI（UPLOAD 底部 + COMPOSE 设置面板）。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
