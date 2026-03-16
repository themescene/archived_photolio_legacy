# 修复与增强计划：9 大问题修复 + 体验升级

> **基于**：plan2.md E 阶段全部完成后
> **目标**：修复导出长图配色、文风滤镜重复套用、群组角标、评论区深色、自邀请消失、草稿保护等问题，并新增原图模式与片语设置面板

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 plan4.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 设计决策 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**（F → G → H → I → J → K → L → M → N 顺序）
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`fix: <任务简述>` 或 `feat: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 plan4.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏任何现有功能（播放器、群组导航、对联游戏、ASR）
- 后端数据文件向后兼容：旧 JSON 缺少新字段时安全降级
- 每次开始前先 Read 标注的所有源文件，理解现状再动手

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端）/ `f:\xiedao\vue\demo\arbackend`（后端）
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**后端**：Python Flask 3 层架构（Presentation / Business / Data）

**核心文件当前行数**：
| 文件 | 约行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~1400 | 主页 + 上传 + COMPOSE 流程 |
| `src/components/ShareModal.vue` | ~1200 | 分享/编辑/协同弹窗 |
| `src/stores/report.ts` | ~600 | 报告数据 + API 调用 |
| `src/views/PlayView.vue` | ~700 | 播放器主页面 |
| `src/views/SharePlayView.vue` | ~750 | 公开分享播放页 |
| `src/components/ShareCard.vue` | ~180 | 导出长图布局 |
| `src/components/GroupFolderCard.vue` | ~200 | 群组文件夹卡片 |
| `src/components/CollectionCard.vue` | ~150 | 片语卡片 |
| `src/composables/useSegmentEditor.ts` | ~200 | 文本分段编辑器 |
| `src/constants/editor.ts` | ~50 | 文风类型定义 |

---

## 设计决策（已确认，请勿修改）

### 决策 F-D1 · ShareCard 导出长图配色同步方案

**问题**：ShareCard.vue 的 `THEMES` 映射表中，work/sports/entertainment/hobby 4 个模板使用深色背景 + 浅色文字（如 `#0f0f0f`、`#0a0a1a`、`#1a0a2e`、`#0f1729`），而对应的 7 个模板组件现在已**全部改为浅色主题**。

**决策**：将 ShareCard 的 `THEMES` 全部同步为对应模板的**实际浅色配色**：

| TemplateType | 新 bg | 新 text | 新 accent | 来源模板 |
|---|---|---|---|---|
| food | `#f5f1e8` | `#8b4513` | `#d4a574` | FoodCard 暖米色 |
| work | `#fafafa` | `#1a1a1a` | `#ff0033` | WorkCard 浅灰 |
| sports | `#f7f7f7` | `#1a1a1a` | `#10b981` | SportsCard 浅灰 |
| entertainment | `#ffffff` | `#1a1a1a` | `#ec4899` | EntertainmentCard 白 |
| hobby | `#fdfcf9` | `#2a2a2a` | `#8b5cf6` | HobbyCard 米白 |
| reflection | `#f8f9fa` | `#374151` | `#a78bfa` | ReflectionCard 浅灰（不变）|
| pixel_surf | `#ffffff` | `#1d2129` | `#4361ee` | PixelSurfCard 白（不变）|

**副标题色**统一用 `#6b7280`（灰色），**正文色**用各自 text 色但保留 `opacity: 0.75`。底部区保持 `#f8f9fa` 浅灰不变。

---

### 决策 F-D2 · 文风滤镜"完成"按钮解耦

**问题**：当前 `handleFinish()` 在检测到 ≥10 字符差异时，会**自动重新套用 activeStyle**。这导致：用户选了"独白"→ LLM 转化 → 用户手动编辑修改 → 点"完成" → 又被套了一层独白风。

**决策**：彻底解耦。规则如下：
1. **"完成"按钮永远不触发文风滤镜**——它只做保存+生成报告，与文风无关
2. **唯一触发文风滤镜的方式**：用户**手动在文风下拉菜单中再次点击**某个文风选项
3. 删除 `handleFinish()` 中的 `diff >= 10 → applyStyleFilter` 分支
4. `handleFinish()` 新行为：
   - 如果 `reportStore.reportData` 已存在：直接用当前文本更新 episode body → 导航到 /play
   - 如果 `reportStore.reportData` 不存在：调用 `_generateReport()`（原文模式生成，不套滤镜）→ 导航到 /play
5. 用户如果编辑完了想重新套滤镜：必须自己打开下拉菜单再点一次文风，这是显式操作

**影响范围**：仅 `UploadView.vue` 的 `handleFinish()` 函数（约 850-910 行区域）

---

### 决策 F-D3 · 群组角标样式重设计

**问题**：GroupFolderCard 右上角显示 `(1)` 很丑，而且显示的是 member_count（成员数），用户想改为片语数（实际就是 member_count，因为一人一片语）。

**决策**：
- **功能**：member_count 本身就是"创建了片语的成员数"（后端 `get_member_count` 动态统计），无需改后端
- **样式**：改为圆角状态角标（pill badge），不用括号：
  - 位置：卡片右上角，与封面图重叠部分
  - 背景：半透明白色 `rgba(255, 255, 255, 0.85)` + `backdrop-filter: blur(8px)`
  - 文字：深色 `#374151`，14px，`font-weight: 600`
  - 格式：`N人` 或 `N/M人`（有上限时）
  - 圆角：`border-radius: 12px`
  - padding: `2px 10px`
- 移除旧的 `(N)` 括号格式

---

### 决策 F-D4 · 评论区和按钮区统一浅色

**问题**：CommentSection 默认深色背景 `rgba(15, 15, 20, 0.95)`，PlayView 中 food 和独白风覆盖为浅色，但其余模板未覆盖，导致不一致。

**决策**：
- CommentSection 组件默认改为浅色：`background: rgba(248, 249, 250, 0.98)`（近白），文字 `#374151`
- 按钮区（播放控制栏）也统一浅色背景
- 删除 PlayView/SharePlayView 中各模板单独覆盖 CommentSection 颜色的 CSS（因为默认已经是浅色）
- 按钮文字/图标：深灰色 `#4b5563`，hover 态 `#1f2937`

---

### 决策 F-D5 · 自邀请（同账号打开邀请链接）处理

**问题**：用户用同一账号打开自己的邀请链接 → `join-group` 成功 → 写入双边 → 但因为 `is_owner=true` 导致权限识别冲突 → 片语追加后消失。

**决策**：
1. **后端 `join-group` 接口**：检测 `requesting_user_id == creator_user_id`（即自己邀请自己），直接返回 `{ status: 'success', group_id, group_name, is_self: true }`，**不创建新片语**，不改变任何数据
2. **前端 `SharePlayView.vue`**：收到 `is_self: true` 时，显示提示"这是你自己的片语，无需加入"，不显示"开始写片语"横幅，不设置 `pendingGroupId`
3. 这样完全避免了自邀请产生的脏数据

---

### 决策 F-D6 · 追加章节入口 + 片语储存范围编辑

**问题**：没有方便的入口来追加章节（往群组再添一个自己的新片语）和修改片语储存范围。

**决策**：
- **追加章节**：在 PlayView / SharePlayView 按钮区新增"续写一章"按钮（仅在群组模式 + 已登录时显示）
  - 点击后跳转到首页 UPLOAD 流程，自动携带 `pendingGroupId`
  - 按钮文案："续写一章"（引导性文案）
  - 条件：`isGroupMode && authStore.isLoggedIn`
- **储存范围编辑**：在 ShareModal 编辑 Tab 中（已有"也显示在我的片语"复选框的基础上）扩展为下拉选择：
  - 选项 1："仅群组"（`personal_pinned = false`）
  - 选项 2："我的片语 + 群组"（`personal_pinned = true`）
  - 选项 3："仅我的片语（设为私立）"：将 `group_id` 置 null + `personal_pinned` 无关（因为已脱离群组）
    - 后端需新增 `PUT /api/share/:id/leave-group` 接口
  - 选项 4："同时放入多个片语集"（**本轮不做**，标记 TODO，因为需要多对多关系重构）

---

### 决策 F-D7 · 未保存退出提示 + 草稿缓存机制

**问题**：用户在"回忆中"状态返回主页无警告，草稿丢失。

**决策**：
1. **浏览器退出提示**：
   - `UploadView.vue` 在 COMPOSE/UPLOAD 阶段 + 有内容修改时（`isDirty` flag），注册 `window.onbeforeunload`
   - `ShareModal.vue` 在编辑模式 + 有未保存修改时，注册 `onbeforeunload`
   - 离开组件时（`onUnmounted`）移除监听
2. **Vue Router 守卫**：
   - `onBeforeRouteLeave` 守卫：在 COMPOSE 阶段有草稿时 `confirm("确认退出吗？你的修改尚未保存")`
3. **草稿缓存到本地**：
   - 如果用户确认退出或浏览器关闭，在 `beforeunload` handler 中将当前草稿存入 `localStorage`
   - Key: `pianyu_draft_v1`
   - 内容：`{ text, imageUrls (blob→base64太大，只存服务器URL), templateType, activeStyle, groupId, timestamp }`
   - 如果有原始文件（本地 blob），**不缓存文件本身**（太大）——只缓存文本和已上传的服务器 URL
   - TTL: 7 天
4. **主页草稿卡片**：
   - 复用"未登录状态的缓存卡片"样式，在"新建片语"卡片下方展示
   - 卡片显示：截断的草稿文本 + "草稿" 标签 + 时间
   - 提示文案："本地缓存，更换设备或清空浏览器数据后将消失"
   - 点击 → 恢复草稿进入 COMPOSE
   - 右上角 × 按钮 → 删除草稿
5. **赞过 Tab 移除功能**：
   - "我赞过的" Tab 中每个 CollectionCard 加"移除"按钮（非删除原片语，仅从本地列表移除）
   - 调用 `DELETE /api/share/:id/unlike`（后端取消点赞记录）
   - 移除后从列表中响应式删除

---

### 决策 F-D8 · 视频封面与 Edit 界面修复

**问题**：仅上传视频时 CollectionCard 无封面；Edit 界面视频和 thumbnail 同时出现且一个是破损图标。

**决策**：
1. **CollectionCard 封面**：
   - 后端 `save_share` 时，如果 episode 仅含视频，自动将视频 `thumbnail_url` 写入 `cover_image` 字段
   - 前端 CollectionCard 已有 `coverImage` prop，无需改动——只要后端给了正确的 cover_image 就行
2. **Edit 界面（ShareModal）**：
   - 媒体列表中，如果一个 item 有 `media_type === 'video'`：
     - 显示其 `thumbnail_url`（如有）作为缩略图
     - 缩略图上叠加一个半透明三角形播放图标（▶），表示"这是视频"
     - **不显示** video URL 本身（因为 `<img src="xxx.mp4">` 会是破损图标）
   - 如果 `is_cover_only === true`（自动截帧的封面图），在 Edit 界面隐藏不显示

---

### 决策 F-D9 · 原图模式 + 片语设置面板

**问题**：用户想要原图/高清模式，以及一个聚合各种设置的面板。

**决策**：

#### 片语设置面板
- **位置**：文风下拉选择框的右边，新增一个"设置"按钮（齿轮 icon）
- **点击展开**：一个面板/抽屉，包含：
  1. **原图模式开关**（Toggle）— 默认关闭
  2. **语音自动播放开关**（Toggle）— 复用已有的语音播放逻辑
  3. **模板选择**（下拉选框）— 复用已有的模板选择逻辑，只是搬到这里多一个入口
- 这些设置通过 ref 管理，与片语一起保存（`POST /api/share/save` body 新增可选字段）

#### 原图模式
- **每账号每天 5 次限制**：
  - 后端新增字段 `ShareEntity.original_quality: bool = False`
  - 后端新增接口 `GET /api/user/original-quality-usage` → `{ used_today: int, limit: 5 }`
  - 后端保存片语时检查：如果 `original_quality=true`，检查当天已使用次数 < 5
  - 前端面板中显示"今日剩余 N/5 次"
- **图片规则**：
  - 原图模式 ON：图片 ≤20MB 且为常见格式（jpg/jpeg/png/webp/bmp）→ 不压缩直接上传
  - 原图模式 ON：图片 >20MB → 压缩到 20MB 以内
  - 原图模式 OFF（默认）：保持现有压缩逻辑不变
- **视频规则**：
  - 原图模式 ON/OFF 都一样压缩视频，但目标上限不同：
    - 原图模式 ON：≤200MB 且本身是 MP4 → 不压缩；>200MB → 压缩到 200MB；非 MP4 → 转码为 MP4
    - 原图模式 OFF：保持现有逻辑
  - 服务器不支持 >200MB 文件
- **CollectionCard 封面**：无论是否原图模式，首页卡片封面**始终压缩**（用户体验优先）
- **加载提示**：开了原图模式后，在 PlayView 加载时显示提示条："已开启原图模式，加载可能较慢，请保持网络通畅"

#### 后端改动
- `ShareEntity` 新增：`original_quality: bool = False`，`auto_play_audio: bool = True`
- `save_share` 接口接收新字段
- 新增 `GET /api/user/original-quality-usage`：统计当天（UTC）该用户 `original_quality=true` 的片语数
- 上传接口（`/api/upload-image`）新增可选 query param `?original=true`：跳过服务端压缩（但仍校验 ≤20MB）
- 上传接口（`/api/upload-video`）新增可选 query param `?original=true`：≤200MB 且 MP4 不压缩，否则仍转码

---

## 新增文件

```
无新文件（所有改动在现有文件上进行）
```

> 若片语设置面板 UI 过于复杂，可拆出 `src/components/PianyuSettings.vue`，但优先尝试内联在 UploadView 中。

---

## 任务列表

### F 阶段：ShareCard 导出长图配色同步

- [x] **F1** · 同步 ShareCard THEMES 为浅色配色 ✓ done
  - 文件：`src/components/ShareCard.vue`
  - 改动：将 `THEMES` 对象中 7 个模板的 bg/text/accent 更新为决策 F-D1 的值
  - 验证：导出各模板长图，视觉检查背景为浅色、文字清晰可读
  - 风险：**极低**（纯色值替换）

---

### G 阶段：文风滤镜"完成"按钮解耦

- [x] **G1** · 修改 handleFinish() 彻底解耦文风滤镜 ✓ done
  - 文件：`src/views/UploadView.vue`（`handleFinish` 函数，约 850-910 行区域）
  - 改动：
    1. 删除 `diff >= 10 → applyStyleFilter(activeStyle)` 分支
    2. 新逻辑：`reportStore.reportData` 存在 → 直接更新 episode body + 导航 /play；不存在 → `_generateReport()` 原文模式 + 导航 /play
    3. 完成按钮**永远不**触发 `applyStyleFilter`
  - 验证：选独白风 → LLM转化 → 手动加 20 字 → 点完成 → 不会再套一层
  - 风险：**低**（行为简化，减少代码路径）

---

### H 阶段：群组角标样式重设计

- [x] **H1** · 重构 GroupFolderCard 人数角标 ✓ done
- [x] **H2** · 重做 GroupFolderCard 角标+按钮为文字按钮 + 成员浮窗 ✓ done
  - 文件：`src/components/GroupFolderCard.vue`、`arbackend/src/business/services/group_service.py`、`arbackend/src/presentation/controllers/share_controller.py`
  - 改动：
    1. 角标、分享、删除按钮全部改为"我的片语"风格的文字按钮（`card-action-btn`），位于卡片底部右侧
    2. 移除旧的圆形 icon 按钮和右上角 pill badge
    3. 人数按钮可点击，弹出浮窗显示所有作者头像+署名（fallback 到用户名/首字母）
    4. 后端新增 `GET /api/group/<group_id>/members` 接口返回成员信息
  - 风险：**低**

---

### I 阶段：评论区和按钮区统一浅色

- [x] **I1** · CommentSection 默认改为浅色主题 ✓ done
  - 文件：
    - `src/components/CommentSection.vue`（如有独立组件）或 `src/views/PlayView.vue` + `src/views/SharePlayView.vue` 中内联的评论区样式
    - PlayView.vue 和 SharePlayView.vue 中各模板特定的评论区 CSS 覆盖
  - 改动：
    1. 评论区默认 background 改为 `rgba(248, 249, 250, 0.98)`，文字 `#374151`
    2. 输入框、按钮等子元素同步浅色
    3. 删除 food/reflection 等模板单独覆盖评论区为浅色的冗余 CSS（因为默认已浅色）
    4. 按钮控制栏 background 统一浅色
  - 验证：7 个模板的播放页评论区和按钮区全部为浅色
  - 风险：**低**（CSS 改动，不影响数据流）

---

### J 阶段：自邀请处理

- [x] **J1** · 后端 join-group 自邀请检测 ✓ done
  - 文件：`arbackend/src/presentation/controllers/share_controller.py`（join-group 端点）
  - 改动：在 `join-group` handler 开头，检测请求者 == 原始片语创建者 → 返回 `{ status: 'success', group_id, group_name, is_self: true }`
  - 验证：自邀请不产生新数据，不创建重复群组
  - 风险：**低**

- [x] **J2** · 前端自邀请提示 ✓ done
  - 文件：`src/views/SharePlayView.vue`（`consumeInviteCode` 函数）
  - 改动：收到 `is_self: true` → 显示轻提示"这是你自己的片语哦"，不显示加入横幅，不设置 `pendingGroupId`
  - 验证：同账号打开邀请链接不触发写入和章节创建
  - 风险：**极低**

---

### K 阶段：追加章节入口 + 储存范围编辑

- [x] **K1** · 播放器"续写一章"按钮 ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 改动：
    1. 在按钮区新增"续写一章"按钮（条件：`isGroupMode && authStore.isLoggedIn`）
    2. 点击 → `reportStore.pendingGroupId = groupId` + `router.push('/?action=upload')`
    3. 按钮样式：次要按钮（outline），不抢占主交互
  - 验证：群组播放时可见按钮，点击跳转到上传流程并携带群组 ID
  - 风险：**低**

- [x] **K2** · ShareModal 储存范围下拉编辑 ✓ done
  - 文件：`src/components/ShareModal.vue`、后端 `share_controller.py`
  - 改动：
    1. 编辑 Tab 中，将"也显示在我的片语"复选框升级为下拉选择（仅群组 / 我的片语+群组 / 脱离群组设为私立）
    2. "脱离群组设为私立"需调用新接口 `PUT /api/share/:id/leave-group`
    3. 后端新增 `leave-group`：将 share 的 `group_id` 置 null，检查群组是否变空（空则删除群组 JSON）
  - 验证：编辑界面可切换储存范围，脱离群组后片语出现在"我的片语"
  - 风险：**中**（涉及群组成员变更，需处理边界：创建者脱离 / 最后一人脱离）

---

### L 阶段：未保存退出提示 + 草稿缓存

- [x] **L1** · beforeunload 退出提示 ✓ done
  - 文件：`src/views/UploadView.vue`、`src/components/ShareModal.vue`
  - 改动：
    1. `UploadView.vue`：新增 `isDirty` computed（COMPOSE 阶段 + 有文本/媒体变更）；`watch(isDirty)` 注册/移除 `window.onbeforeunload`
    2. `ShareModal.vue`：编辑模式 + 文本有变更时注册 `onbeforeunload`
    3. `onUnmounted` 中移除所有 listener
  - 验证：COMPOSE 阶段关闭标签页/刷新 → 浏览器弹出"确认离开？"
  - 风险：**低**

- [x] **L2** · Vue Router 路由守卫 ✓ done
  - 文件：`src/views/UploadView.vue`
  - 改动：`onBeforeRouteLeave` 守卫，COMPOSE 阶段 + `isDirty` 时 `confirm("确认退出吗？你的修改尚未保存")`
  - 验证：COMPOSE 阶段点浏览器返回 → 弹出确认框
  - 风险：**极低**

- [x] **L3** · 草稿 localStorage 缓存 + 主页草稿卡片 ✓ done
  - 文件：`src/views/UploadView.vue`、`src/stores/report.ts`
  - 改动：
    1. `report.ts` 新增 `saveDraft()` / `loadDraft()` / `clearDraft()` 方法
    2. 缓存 key `pianyu_draft_v1`，内容：`{ text, serverImageUrls, templateType, activeStyle, groupId, timestamp }`
    3. TTL 7 天，超期自动清除
    4. `beforeunload` handler 中调用 `saveDraft()`
    5. `UploadView.vue` 主页区域：检测到草稿时在"新建片语"卡片下方显示草稿卡片
    6. 草稿卡片样式复用未登录缓存卡片，显示截断文本 + "草稿" 标签 + 时间 + 提示"本地缓存，更换设备或清空浏览器数据后将消失"
    7. 点击恢复，右上角 × 删除
  - 验证：退出 → 重新打开 → 草稿卡片可见 → 点击恢复 → 文本和状态恢复
  - 风险：**中**（需要精确恢复 COMPOSE 状态，包括已上传的服务器 URL）

- [x] **L4** · "我赞过的" Tab 移除功能 ✓ done
  - 文件：`src/views/UploadView.vue`、后端 `share_controller.py`
  - 改动：
    1. CollectionCard 组件在"我赞过的" Tab 下加"移除"操作（小 × 或长按菜单）
    2. 调用 `DELETE /api/share/:id/unlike`（后端取消该用户的点赞记录）
    3. 后端新增 `unlike` 端点：从 share 的 `liked_by` 列表中移除 user_id
    4. 前端移除后响应式从列表中删除
  - 验证：赞过的片语可从列表移除，原片语不受影响
  - 风险：**低**

---

### M 阶段：视频封面与 Edit 界面修复

- [x] **M1** · 视频 thumbnail 作为 CollectionCard 封面 ✓ done
  - 文件：后端 `share_service.py`（`save_share` 函数）
  - 改动：保存片语时，如果 episode 中无 `cover_image` 但有视频项带 `thumbnail_url`，自动将第一个 `thumbnail_url` 写入 `cover_image`
  - 验证：仅上传视频的片语，CollectionCard 有封面显示
  - 风险：**极低**

- [x] **M2** · ShareModal Edit 界面视频显示修复 ✓ done
  - 文件：`src/components/ShareModal.vue`（媒体列表渲染区域）
  - 改动：
    1. 渲染 episode.images 列表时，`media_type === 'video'` 的项：显示 `thumbnail_url` + 播放三角叠加层
    2. `is_cover_only === true` 的项：在 Edit 界面隐藏
    3. 不再尝试用 `<img>` 加载 `.mp4` URL
  - 验证：Edit 界面视频项显示缩略图+播放标志，无破损图标
  - 风险：**低**

---

### N 阶段：原图模式 + 片语设置面板

- [x] **N1** · 后端：原图模式字段 + 使用量接口 ✓ done
  - 文件：
    - `arbackend/src/data/entities/share_entity.py`
    - `arbackend/src/business/services/share_service.py`
    - `arbackend/src/presentation/controllers/share_controller.py`
  - 改动：
    1. `ShareEntity` 新增 `original_quality: bool = False`、`auto_play_audio: bool = True`
    2. `save_share` 接收并存储新字段；如果 `original_quality=true`，检查当天使用次数 < 5
    3. 新增 `GET /api/user/original-quality-usage` → `{ used_today, limit: 5 }`
    4. `/api/upload-image` 新增 `?original=true` 参数：跳过服务端压缩（但校验 ≤20MB）
    5. `/api/upload-video` 新增 `?original=true` 参数：≤200MB 且 MP4 不转码，否则压缩/转码
  - 验证：API 测试
  - 风险：**中**

- [x] **N2** · 前端：片语设置面板 UI ✓ done
  - 文件：`src/views/UploadView.vue`、`src/views/UploadView.css`
  - 改动：
    1. 文风下拉选择框右侧新增"设置"按钮（齿轮 icon）
    2. 点击展开设置面板（popover 或底部抽屉），含：
       - 原图模式 Toggle + "今日剩余 N/5 次" 提示
       - 语音自动播放 Toggle
       - 模板选择下拉
    3. 设置值存入 ref，保存片语时随 body 一起提交
  - 验证：面板可展开/收起，设置值正确传递
  - 风险：**低中**

- [x] **N3** · 前端：原图模式上传逻辑 ✓ done
  - 文件：`src/views/UploadView.vue`（上传相关函数）、`src/utils/image.ts`
  - 改动：
    1. `originalQualityMode` ref 控制是否跳过前端压缩
    2. 原图模式 ON + 图片 ≤20MB + 常见格式 → 直接上传不压缩
    3. 原图模式 ON + 图片 >20MB → 压缩到 20MB
    4. 视频上传 URL 附加 `?original=true`
    5. CollectionCard 封面始终走压缩逻辑（`useThumbnailCache` 不受影响）
  - 验证：原图模式上传 10MB 图片，播放时图片清晰无压缩痕迹
  - 风险：**低**

- [x] **N4** · 前端：原图模式播放提示 ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 改动：
    1. 加载 share 数据后，如果 `original_quality === true`，显示顶部提示条："已开启原图模式，加载可能较慢，请保持网络通畅"
    2. 提示条 3 秒后自动淡出，或点击关闭
  - 验证：原图模式片语播放时出现提示
  - 风险：**极低**

---

## 任务依赖关系

```
F1 (独立)

G1 (独立)

H1 (独立)

I1 (独立)

J1 (独立)
J2 (依赖 J1)

K1 (独立)
K2 (依赖后端 leave-group 接口，内含)

L1 (独立)
L2 (依赖 L1 的 isDirty computed)
L3 (依赖 L1/L2)
L4 (独立)

M1 (独立)
M2 (独立)

N1 (独立)
N2 (依赖 N1)
N3 (依赖 N1 + N2)
N4 (依赖 N1)
```

**推荐执行顺序**：F1 → G1 → H1 → I1 → J1 → J2 → K1 → K2 → L1 → L2 → L3 → L4 → M1 → M2 → N1 → N2 → N3 → N4

F/G/H/I 四个阶段互相独立，可并行开发。

---

## API 变更速查

### 新增接口

| 接口 | 方法 | 认证 | 说明 |
|------|------|------|------|
| `/api/user/original-quality-usage` | GET | 必须 | 返回当天原图模式使用次数 `{ used_today, limit: 5 }` |
| `/api/share/<id>/leave-group` | PUT | 必须（仅片语作者） | 将片语脱离群组（`group_id` 置 null） |
| `/api/share/<id>/unlike` | DELETE | 必须 | 取消点赞，从 liked_by 移除 |

### 修改接口

| 接口 | 方法 | 改动 |
|------|------|------|
| `/api/share/save` | POST | 新增可选字段 `original_quality: bool`、`auto_play_audio: bool` |
| `/api/share/<id>/join-group` | POST | 自邀请检测：请求者==创建者时返回 `is_self: true` |
| `/api/upload-image` | POST | 新增可选 query `?original=true`（跳过服务端压缩，≤20MB） |
| `/api/upload-video` | POST | 新增可选 query `?original=true`（≤200MB+MP4 不压缩） |

---

## 当前状态

**已完成**：
- F1 — ShareCard THEMES 同步为浅色配色
- G1 — handleFinish() 解耦文风滤镜（删除 diff>=10 自动重套文风分支，完成按钮永不触发 applyStyleFilter）
- H1 — GroupFolderCard 人数角标重构为 pill badge（去括号改 `N人` 格式，半透明白底深色文字）
- H2 — GroupFolderCard 角标+按钮重做为"我的片语"风格文字按钮 + 成员浮窗（后端新增 members 接口）
- I1 — 评论区和按钮区统一浅色（CommentSection 默认浅色主题，删除 PlayView/SharePlayView 所有模板特定评论区覆盖CSS，控制栏统一浅灰背景+深色文字按钮）
- J1 — 后端 join-group 自邀请检测（requesting_user_id == creator_user_id 时返回 is_self: true，不创建新数据）
- J2 — 前端自邀请提示（is_self: true 时显示 toast "这是你自己的片语哦"，不设置 pendingGroupId，不显示加入横幅）
- K1 — 播放器"续写一章"按钮（PlayView + SharePlayView ctrl-footer 新增按钮，群组模式+已登录时显示，点击设置 pendingGroupId 并跳转上传）
- K2 — ShareModal 储存范围下拉编辑（复选框升级为三选下拉：仅群组/我的片语+群组/脱离群组设为私立；后端新增 PUT /api/share/:id/leave-group 接口，群组 repo 新增 delete_group 方法）
- L1 — beforeunload 退出提示（UploadView COMPOSE/UPLOAD 阶段有内容时 + ShareModal 编辑模式有未保存修改时，关闭/刷新页面弹出浏览器确认框）

- L2 — Vue Router 路由守卫（UploadView COMPOSE/UPLOAD 阶段有未保存内容时，路由跳转弹出 confirm 确认框）

- L3 — 草稿 localStorage 缓存 + 主页草稿卡片（report.ts 新增 saveDraft/loadDraft/clearDraft，beforeunload 时自动保存草稿，主页显示草稿卡片可恢复/删除，TTL 7 天）
- L4 — "我赞过的" Tab 移除功能（后端新增 DELETE /api/share/:id/unlike 接口，前端 liked tab 加"移除"按钮，响应式从列表删除）

- M1 — 视频 thumbnail 作为 CollectionCard 封面（save_share 自动检测视频 thumbnail 写入 cover_thumbnail；get_user_shares 回退逻辑支持视频 thumbnail）

- M2 — ShareModal Edit 界面视频显示修复（视频项显示 thumbnail + 半透明播放三角叠加层，is_cover_only 项在 Edit 界面隐藏）

- N1 — 后端原图模式字段 + 使用量接口（ShareEntity 新增 original_quality/auto_play_audio 字段；ShareService 新增 get_original_quality_usage 方法 + save_share 每日限额检查；share_controller 新增 GET /api/user/original-quality-usage 路由 + save_share/get_share 传递新字段；media_controller upload-image/upload-video 支持 ?original=true 跳过压缩/转码）

- N2 — 前端片语设置面板 UI（report.ts 新增 originalQuality/autoPlayAudio refs + save-share 传递；UploadView 文风下拉右侧齿轮按钮 + popover 面板含原图模式 Toggle + 用量显示 + 语音自动播放 Toggle + 模板选择；UploadView.css 新增设置面板样式）

- N3 — 前端原图模式上传逻辑（image.ts 新增 canSkipCompression 工具函数；UploadView _uploadAdditionalMedia 中图片上传根据 reportStore.originalQuality + canSkipCompression 判断跳过前端压缩并附加 ?original=true；视频上传动态限额 100MB/200MB 并附加 ?original=true；CollectionCard 封面/缩略图不受影响）

- N4 — 前端原图模式播放提示（PlayView + SharePlayView 加载原图模式片语时显示蓝色顶部 toast "已开启原图模式，加载可能较慢，请保持网络通畅"，3 秒自动淡出或点击关闭）

**所有任务已完成！** plan4.md 全部 18 个任务 (F1~N4) 均已执行完毕。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
