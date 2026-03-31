# 开发计划：群组·片语集 — 多人共创与分享体验重构

> **基于**：plan1.md P1–P7 全部完成后的下一阶段
> **目标**：引入"群组"概念，重构主页 Tab 体系，让多人共创体验系统化、自洽

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 plan2.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 设计决策 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**（A → B → C → D → E 顺序）
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`feat: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 plan2.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏任何现有功能（播放器、对联游戏、文风切换、ASR、分享链接可访问性）
- 后端数据文件向后兼容：旧 share JSON 缺少新字段时，代码用 `.get('group_id')` 安全读取
- 每次开始任务前，必须先 Read 标注的所有源文件，理解现状再动手
- 遇到不确定的地方先读代码再动手，不猜测

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端）/ `f:\xiedao\vue\demo\arbackend`（后端）
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**后端**：Python Flask 3 层架构（Presentation / Business / Data）

**核心文件当前行数（plan1 完成后）**：
| 文件 | 约行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~645 | 主页，三状态机 HOME/UPLOAD/COMPOSE |
| `src/components/ShareModal.vue` | ~946 | 分享/编辑/协同弹窗 |
| `src/stores/report.ts` | ~577 | 报告数据 + API 调用 |
| `src/views/PlayView.vue` | ~500 | 播放器主页面 |
| `src/views/MySharesView.vue` | ~200 | 片语集列表页（当前方案，本轮废弃/重构） |
| `src/components/CollectionCard.vue` | ~150 | 片语集卡片 |
| `arbackend/src/data/entities/share_entity.py` | ~60 | 分享数据实体 |
| `arbackend/src/business/services/share_service.py` | ~200 | 分享业务逻辑 |
| `arbackend/src/presentation/controllers/share_controller.py` | ~150 | 分享 API 路由 |

---

## 设计决策（已确认，请勿修改）

### D1 · 群组的形成方式

- 一个"群组"由一个原始片语（`origin_share_id`）标识
- 当有人通过邀请链接加入该片语后，系统自动创建 Group 记录
- Group 的 `group_id` = 原始片语的 `share_id`（不新增 ID 体系）
- 所有加入该群的成员**新建自己的片语**（独立 share_id），并在该片语上设置 `group_id`
- 原始片语也属于该 group（`group_id = share_id` 自引用），是第 1 章

### D2 · "追加章节" 的新含义

- **旧行为**：`/api/share/:id/append-section` 把别人的 episode 追加到原始 share 的 episodes 数组里
- **新行为**：接受邀请后，系统引导用户**新建一个完整的片语**（走完 UPLOAD → COMPOSE → SAVE 流程），保存时带上 `group_id`。该片语作为群组的新"章"
- 旧的 `append-section` 接口**废弃**（保留代码兼容旧数据，不再从 UI 暴露）
- 新接口：`POST /api/share/:share_id/join-group`（接受邀请，返回 group_id 供前端新建片语时携带）

### D3 · 合并片语标题格式废除

- 旧格式：CollectionCard 标题 `"标题A · 标题B · 标题C"`（多 episode 合并）
- 新格式：每个片语卡片只显示自己的标题，无论是否在群组里
- 群组文件夹卡片（GroupFolderCard）单独展示群组级信息

### D4 · 播放器"章"的新定义

- 旧"章"= episode（一个 share 里的多个段落）
- 新"章"= 群组里的每个成员片语（即每个 share）
- "第 N/M 章"中 M = 群组里的片语数，N = 当前片语在群组中的排序位
- 上一章/下一章 = 切换到群组中相邻的片语（通过路由跳转 `/share/:other_share_id`）
- 一个 share 内部仍可有多个 episode（如用户多次追加），使用原有的 episode 导航
- 汉堡目录显示群组所有片语（按创建时间排序），点击直接跳转

### D5 · 人数显示规则

- `max_members = null`（默认）：显示 `(N)` 其中 N = 该群组已有片语数（含创始人）
- `max_members = M`（已设限）：显示 `(N/M)`
- 注意：N 是**创建了片语的成员数**，不是浏览链接的人数

### D6 · 主页三 Tab 定义

| Tab | 显示内容 | 数据来源 |
|-----|---------|---------|
| **我的片语** | 当前用户创建的、未加入任何群组的片语（`group_id = null`） | `GET /api/user/shares?type=personal` |
| **活动** | 所有对联挑战记录（含已完成、等待对方） | `GET /api/couplet-game/list`（已有） |
| **群组·片语集** | 当前用户所在的所有群组，每个群组显示为一个文件夹卡片 | `GET /api/user/groups` |

> **"活动"Tab 不在本轮开发**（对联功能已完善，Tab 入口只需挪位，不改业务逻辑）。本轮重点：A（后端群组模型）+ B（主页 Tab）+ C（播放器群组导航）+ D（ShareModal 更新）。

### D7 · 作者署名规则

- 如果片语所在群组有 `group_id`（即是群组成员），播放时**在 episode 右上角**显示：
  - 该片语的作者（创建者）username 或 display_name（如已自定义署名）
- 纯个人片语（`group_id = null`）不显示作者标签（行为同旧版）

---

## 新增文件

```
arbackend/src/
├── business/
│   ├── services/
│   │   └── group_service.py       # 群组业务逻辑（创建/查询/更新/成员管理）
│   └── models/
│       └── group.py               # GroupData dataclass
├── data/
│   ├── entities/
│   │   └── group_entity.py        # GroupEntity dataclass
│   └── repositories/
│       ├── interfaces/
│       │   └── i_group_repository.py
│       └── file/
│           └── file_group_repository.py  # data/groups/{group_id}.json

src/
├── components/
│   └── GroupFolderCard.vue        # 群组文件夹卡片（点击进入群组）
└── views/
    └── GroupView.vue              # 群组内部列表页（展示该群组的所有片语）
```

---

## 改动现有文件（简表）

| 文件 | 改动摘要 |
|------|---------|
| `arbackend/src/data/entities/share_entity.py` | 新增 `group_id: Optional[str]`、`max_members: Optional[int]` 字段 |
| `arbackend/src/business/services/share_service.py` | 新增 `join_group()`，废弃 UI 层 `append_section()`，保留代码兼容旧数据 |
| `arbackend/src/presentation/controllers/share_controller.py` | 新增 `POST /join-group`，`GET /api/user/groups` |
| `arbackend/src/infrastructure/container.py` | 注入 GroupRepository + GroupService |
| `src/views/UploadView.vue` | 添加三 Tab 切换逻辑 + Tab UI |
| `src/views/PlayView.vue` | 群组章节导航（prev/next 切换 share_id + 汉堡目录） |
| `src/views/SharePlayView.vue` | 同 PlayView，公开分享页也支持群组导航 |
| `src/components/ShareModal.vue` | 人数显示改造 + max_members 设置（默认无限） + 移除旧 append-section UI |
| `src/stores/report.ts` | 保存片语时携带 `group_id`（如果是通过邀请加入） |
| `src/router/index.ts` | 新增 `/group/:groupId` 路由 |
| `src/types/index.ts` | 新增 `GroupInfo`、`GroupMemory` 类型 |

---

## 任务列表

### A 阶段：后端 — 群组数据模型与接口

- [x] **A1** · 扩展 ShareEntity，新增 group 相关字段 ✓ done
  - 文件：`arbackend/src/data/entities/share_entity.py`
  - 改动：
    - `group_id: Optional[str] = None` — 所属群组 ID（= 发起邀请的原始 share_id）
    - `max_members: Optional[int] = None` — None 表示无限制
    - `author_display_name: Optional[str] = None` — 作者自定义署名（覆盖 username）
  - 向后兼容：`from_dict` 用 `.get('group_id')` 安全读取，旧数据默认 None
  - 验证：`pytest arbackend/tests/data/repositories/test_file_share_repository.py -v`
  - 风险：**极低**（纯加字段，不改已有逻辑）

- [x] **A2** · 新建 GroupEntity + FileGroupRepository ✓ done
  - 新文件：
    - `arbackend/src/data/entities/group_entity.py`
    - `arbackend/src/data/repositories/interfaces/i_group_repository.py`
    - `arbackend/src/data/repositories/file/file_group_repository.py`
  - GroupEntity 字段：
    ```python
    @dataclass
    class GroupEntity:
        group_id: str        # = 原始 share_id
        creator_user_id: str
        max_members: Optional[int]  # None = 无限制
        created_at: str      # ISO 8601
        invite_code: str     # 邀请码（复用原 share 的 invite_code）
    ```
  - 存储：`data/groups/{group_id}.json`（仅存群组元数据，成员列表从 shares 动态查询）
  - IGroupRepository 方法：`create_group`, `find_by_group_id`, `update_group`
  - 风险：**低**（纯新增文件）

- [x] **A3** · 新建 GroupService ✓ done
  - 新文件：`arbackend/src/business/services/group_service.py`
  - 方法：
    - `create_group(share_id, creator_user_id, invite_code) → GroupEntity` — 首次有人接受邀请时调用
    - `get_group_memories(group_id) → List[dict]` — 返回按 created_at 排序的所有 shares（`group_id` 匹配 + 原始 share_id 匹配），附带作者信息
    - `get_user_groups(user_id) → List[dict]` — 返回用户参与的所有群组（含成员数、封面等）
    - `update_max_members(group_id, max_members, requesting_user_id) → GroupEntity` — 任意成员可修改
    - `get_member_count(group_id) → int` — 动态统计（不缓存）
  - 风险：**低**（新文件，不改现有服务）

- [x] **A4** · 新建 join-group 接口，改造保存片语接口 ✓ done
  - 文件：`arbackend/src/presentation/controllers/share_controller.py`
  - 新增端点：
    - `POST /api/share/<share_id>/join-group` — 验证邀请码有效 + 人数未满 → 返回 `{group_id, group_name}` 供前端新建片语时携带
    - `GET /api/user/groups` — 返回当前用户所在的所有群组列表（含成员数、最新封面、群组名）
    - `GET /api/group/<group_id>/memories` — 返回该群组所有片语（公开，无需登录，用于播放器导航）
    - `PUT /api/group/<group_id>/max-members` — 更新人数上限（@require_auth，任意成员可改）
  - 修改 `POST /api/share/save`（现有）：请求体新增可选字段 `group_id`；若有则同时创建/加入 group
  - 废弃但保留：`POST /api/share/<id>/append-section` 接口代码保留（旧数据兼容），不在新 UI 暴露
  - 风险：**中**（新增接口，需注意权限校验和人数限制逻辑）

- [x] **A5** · 注入 GroupService，更新 container.py，补充测试 ✓ done
  - 文件：`arbackend/src/infrastructure/container.py`
  - 改动：注册 `FileGroupRepository` → `GroupService`，确保依赖链正确
  - 新增测试：`arbackend/tests/business/services/test_group_service.py`（覆盖创建群组、查询成员、人数限制）
  - 验证：`pytest arbackend/tests/ -v`（原 131 个测试全部通过 + 新增测试通过）
  - 风险：**低**

---

### B 阶段：前端 — 主页三 Tab 体系

- [x] **B1** · 新增 Tab 状态 + 类型定义 ✓ done
  - 文件：`src/views/UploadView.vue`、`src/types/index.ts`
  - 在 `types/index.ts` 末尾追加：
    ```ts
    export type HomeTab = 'personal' | 'activity' | 'groups'
    export interface GroupInfo {
      group_id: string
      group_name: string      // = 发起片语的 h1 标题
      member_count: number
      max_members: number | null
      cover_url: string
      latest_created_at: string
      my_role: 'creator' | 'member'
    }
    export interface GroupMemory {
      share_id: string
      title: string
      author_name: string
      created_at: string
      cover_url: string
      chapter_index: number   // 在群组中的排序位（1-based）
    }
    ```
  - `UploadView.vue` 新增：`const activeTab = ref<HomeTab>('personal')`
  - 风险：**极低**

- [x] **B2** · 主页 Tab UI（含移动端滑动） ✓ done
  - 文件：`src/views/UploadView.vue`、`src/styles/UploadView.css`
  - 在 `NewPianyuCard` 下方、片语集列表上方，新增 Tab 栏 HTML：
    ```html
    <div class="home-tabs" @touchstart="onTabTouchStart" @touchend="onTabTouchEnd">
      <button :class="{active: activeTab==='personal'}" @click="activeTab='personal'">我的片语</button>
      <button :class="{active: activeTab==='activity'}" @click="activeTab='activity'">活动</button>
      <button :class="{active: activeTab==='groups'}" @click="activeTab='groups'">群组·片语集</button>
    </div>
    ```
  - 触摸滑动：`onTabTouchStart` 记录 startX，`onTabTouchEnd` 若位移 > 50px 则切换相邻 Tab
  - CSS：Tab 栏左对齐，`gap: 8px`，激活项带下划线/色块，不可换行
  - 风险：**低**

- [x] **B3** · "我的片语" Tab 内容 ✓ done
  - 文件：`src/views/UploadView.vue`、`src/stores/report.ts`（或 `src/stores/auth.ts`）
  - `fetchShares()` 现有逻辑改为按 Tab 过滤：调用 `GET /api/user/shares?type=personal`（后端只返回 `group_id = null` 的 shares）
  - Tab 内容通过 `v-show="activeTab === 'personal'"` 控制显示（已有片语集列表直接复用 CollectionCard，无需重写）
  - 风险：**低**（改查询参数，后端现有接口加可选 `type` 过滤）
  - 后端对应：`GET /api/user/shares` 新增可选 query param `?type=personal`（无此参数返回全部，向后兼容）

- [x] **B4** · "活动" Tab 内容 ✓ done
  - 文件：`src/views/UploadView.vue`
  - 复用现有 CoupletGameView 的卡片展示逻辑，或简单列表展示对联记录
  - 调用已有接口 `GET /api/couplet-game/list`（如不存在则暂显示"暂无活动"占位文案）
  - 风险：**低**（主要是搬运已有逻辑到 Tab 下方）

- [x] **B5** · 新建 GroupFolderCard 组件 ✓ done
  - 新文件：`src/components/GroupFolderCard.vue`
  - Props：`GroupInfo`（含 group_id, group_name, member_count, max_members, cover_url）
  - 样式：类似 CollectionCard，但右上角显示人数标签 `(N)` 或 `(N/M)`
  - 点击整张卡片 → 路由跳转 `/group/:group_id`
  - 右侧操作按钮：「分享」（复制邀请链接）、「删除」（仅 creator 可见）
  - 风险：**低**（纯新增组件，参考 CollectionCard 写法）

- [x] **B6** · "群组·片语集" Tab 内容 + GroupView 页面 ✓ done
  - 文件：`src/views/UploadView.vue`（Tab 数据加载）、新建 `src/views/GroupView.vue`
  - `UploadView.vue`：`activeTab === 'groups'` 时调用 `GET /api/user/groups`，渲染 `<GroupFolderCard>` 列表
  - `GroupView.vue`（`/group/:groupId` 路由）：
    - 顶部：群组名称 + 人数标签 + 编辑人数上限按钮（所有成员可见）
    - 列表：调用 `GET /api/group/:groupId/memories`，渲染 CollectionCard 列表（每个成员的片语）
    - 点击卡片 → 进入播放（传递 group_id 以便播放器知道群组上下文）
  - 路由注册：`src/router/index.ts` 新增 `{ path: '/group/:groupId', component: GroupView }`
  - 风险：**低中**（新页面，涉及新 API 调用）

---

### C 阶段：前端 — 播放器群组章节导航

- [x] **C1** · 播放器加载群组上下文 ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 如果当前 share 有 `group_id`，则在加载 share 数据后，额外调用 `GET /api/group/:group_id/memories` 拿到群组章节列表（`groupMemories: GroupMemory[]`）
  - 计算当前 share 在章节列表中的位置：`currentChapterIndex = groupMemories.findIndex(m => m.share_id === shareId) + 1`
  - 风险：**低**（仅加载数据，不改现有渲染逻辑）

- [x] **C2** · 播放器群组章节导航按钮 ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 现有的"上一章/下一章"改为在有群组上下文时，导航到群组中相邻 share（路由跳转到 `/share/:other_share_id`）
  - 无群组上下文时，按原 episode 导航逻辑（向后兼容）
  - 章节标签改为：有群组时显示 `第 N/M 章`（N=当前章，M=群组总章数）；无群组时显示 `第 N/M 段`（原 episode 导航）
  - 风险：**中**（需要准确区分两种导航模式，注意不破坏纯个人片语的播放）

- [x] **C3** · 播放器汉堡菜单（目录） ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 播放器右上角（现有位置附近）增加汉堡图标按钮（`≡`），点击打开侧边/底部目录抽屉
  - 目录内容：列出 `groupMemories` 中所有片语（章节 N · 标题 · 作者名），当前章高亮
  - 点击目录项 → 路由跳转到对应 share
  - 无群组时汉堡按钮不显示（纯个人片语不需要目录）
  - 风险：**低中**（新增 UI 元素，不影响数据流）

- [x] **C4** · 播放器作者署名显示 ✓ done
  - 文件：`src/views/PlayView.vue`、`src/views/SharePlayView.vue`
  - 如果 share 有 `group_id`（群组成员片语）：在卡片右下角或右上角显示「作者：${author_display_name || username}」标签
  - 如果 share 无 `group_id`（纯个人）：不显示作者标签（同旧版）
  - 风险：**低**（纯 UI 新增，不改数据流）

---

### D 阶段：前端 — ShareModal 更新

- [x] **D1** · ShareModal 人数显示改造 ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 在分享 Tab 的"邀请编辑"区域，根据 share 是否有 group_id：
    - 无 group_id（尚未有人加入）：显示「还没有人加入」提示
    - 有 group_id：调用 `GET /api/group/:group_id/memories` 拿到成员数 N，显示 `(N)` 或 `(N/M)`
  - 风险：**低**

- [x] **D2** · ShareModal 人数上限设置 ✓ done
  - 文件：`src/components/ShareModal.vue`
  - 在邀请编辑区域新增「设置人数上限」折叠输入（默认不展开）：
    - 不设置 = 无限制（默认，显示为"不限"）
    - 输入数字（≥ 当前成员数）→ 调用 `PUT /api/group/:group_id/max-members`
  - 旧的 max_participants（10 人上限）逻辑废弃，改为本新逻辑
  - 风险：**低**

- [x] **D3** · 移除旧合并片语 UI + append-section 入口 ✓ done
  - 文件：`src/components/ShareModal.vue`、`src/views/MySharesView.vue`（如有合并 UI）
  - 删除 ShareModal 中"追加章节"按钮（旧 append-section 入口）
  - 删除 MySharesView 中手动合并片语的 UI（如有）
  - 保留后端接口代码（旧数据兼容），仅移除前端入口
  - 风险：**低**（删除 UI，不破坏数据）

- [x] **D4** · 接受邀请后引导新建片语（含 group_id 传递） ✓ done
  - 文件：`src/views/SharePlayView.vue`、`src/views/UploadView.vue`、`src/stores/report.ts`
  - 访问 `/share/:shareId/:inviteCode` 时：
    1. 调用 `POST /api/share/:shareId/join-group`（验证邀请码+人数），返回 `group_id`
    2. 提示用户「已加入群组！开始写你的片语」，点击后跳转首页 UPLOAD 流程
    3. `group_id` 存入 Pinia（`report.pendingGroupId`）
    4. 保存片语时，`POST /api/share/save` body 附带 `group_id`
  - 风险：**中**（涉及多文件联动，需要仔细读懂现有的邀请链接处理逻辑再动手）

---

### E 阶段：联调测试

- [ ] **E1** · 联调测试（用户手动验证）
  - 群组创建：A 用户创建片语 → 生成邀请链接 → B 用户访问链接 → B 新建片语 → 片语集出现群组文件夹
  - 章节导航：进入群组文件夹 → 点击 B 的片语 → 播放器显示「第 2/2 章」→ 点上一章跳到 A 的片语
  - 汉堡目录：打开目录，显示 A、B 各一章，点击 A 的章节跳转
  - 人数显示：邀请链接设置 5 人上限，2 人加入后显示 `(2/5)` ；无上限显示 `(2)`
  - "我的片语" Tab：A 的群组片语不出现在"我的片语"Tab（因为有 group_id），只出现在"群组·片语集"
  - 旧数据兼容：旧片语（无 group_id）在"我的片语" Tab 正常显示，播放器无汉堡菜单，上一章/下一章按旧 episode 逻辑
  - 作者署名：群组片语播放时右下角显示作者名，纯个人片语不显示
  - 风险：**低**

- [x] **E5** · 默认文件夹模式修复 + 视频/多媒体支持 ✓ done
  - **Task 1 — 默认文件夹模式修复**：接受群组邀请后进入 COMPOSE 页面时，`folderMode` 应默认为 `'both'`（两边都放），而非需要手动勾选。
    - `UploadView.vue` `handleMediaSelect` 函数：进入 COMPOSE 后检测 `reportStore.pendingGroupId`，若 `folderMode` 仍为 `'personal'` 则自动设为 `'both'` 并将 `reportStore.personalPinned = true`。
    - `startNewPianyu` 重置为 `'personal'`，防止状态在下次创建时泄漏。
  - **Task 2 — 视频/多媒体支持**：
    - `src/types/index.ts`：`EpisodeImage` 新增 `media_type?: 'image' | 'video'` 字段（旧数据缺省时视为图片）。
    - `src/components/globals/UploadDropzone.vue`：改为多文件选择（`multiple`），`accept` 新增主流视频格式（MP4 / MOV / WebM / AVI / MKV / 3GP / M4V），提示文案更新为"点击选择图片或视频"。
    - `src/assets/icon-mute.svg` / `icon-unmute.svg`：新增静音/取消静音 SVG 图标资源。
    - `src/composables/usePlayer.ts`：新增模块级 `isVideoItem()` helper（按 `media_type` 字段或 URL 扩展名判断）；新增 `currentMediaItem` computed 和 `isCurrentItemVideo` computed；`startImageRotation` 在当前项为视频时提前返回，计时器切换到视频项时自动停止；以上新增项均加入 return 对象。
    - `src/views/UploadView.vue`：多媒体状态（`selectedMediaFiles[]`、`additionalMediaItems`、`showMediaHint`）替换原单图 ref；`selectedImageUrl` 改为 computed；新增 `handleMediaSelect`（处理多文件 FileList，替换旧 `handleImageSelect`）、`_uploadAdditionalMedia`（后台上传额外图片至 `/api/upload-image`、视频至 `/api/upload-video`）、`_patchEpisodeWithAdditionalMedia`（`generateReport` 返回后将额外媒体合并到 `episodes[0].images` 并按 `display_order` 排序）；有视频或 3+ 图时点击"完成"显示处理提示 toast（4 秒后自动消失）。
    - `src/views/PlayView.vue` / `SharePlayView.vue`：card-container 内新增 `<video class="video-overlay" autoplay playsinline @ended="handleVideoEnded">`（仅 `isCurrentItemVideo` 时渲染）和左上角静音切换按钮（`isVideoMuted` ref）；`handleVideoEnded` 驱动前进到下一媒体项或下一段落。
    - `src/styles/UploadView.css`：新增 `.media-count-badge`、`.compose-media-strip`、`.compose-media-thumb`、`.compose-thumb-el`、`.compose-thumb-badge`、`.media-hint-text` 样式。
    - 后端 `arbackend/src/presentation/controllers/media_controller.py`：新增 `POST /api/upload-video` 端点，校验扩展名（`.mp4/.mov/.webm/.avi/.mkv/.3gp/.m4v/.wmv`），直接存储（不做服务端压缩），返回 `{ status: 'success', data: { video_url } }`。

- [x] **E2** · Bug 修复与体验完善（E 阶段实测后发现的问题） ✓ done
  - **对联 icon 去除叉叉**：`UploadView.vue` 中的 SVG 去掉 `<path d="M4.5 4.5l15 15M4.5 19.5L19.5 4.5"/>` (X 形路径），只保留三个 `<rect>` 方框。
  - **群组删除权限**：
    - 后端 `share_service.py` 新增 `delete_my_share_in_group(group_id, user_id)`：creator 删除原始片语，member 查找自己在该 group 的片语删除。
    - 后端 `share_controller.py` 新增 `DELETE /api/group/<group_id>/my-share` 端点。
    - `GroupFolderCard.vue` 删除按钮对所有成员可见（去除 `v-if="my_role==='creator'"`），title 区分角色。
    - `UploadView.vue` 新增群组删除对话框（文案区分 creator/member），调用新端点；删除成功后刷新群组列表。
  - **新建/编辑时选择保存位置（文件夹选择）**：
    - 后端 `ShareEntity` 新增 `personal_pinned: bool = False`，`save_share` / `update_share_content` / `get_user_shares(type=personal)` 均支持；`GET /api/share/:id` 响应含 `personal_pinned`；`POST /api/save-share` 接收 `personal_pinned`。
    - 前端 `report.ts` 新增 `personalPinned` ref，`saveShare()` 携带并在成功后清除。
    - `UploadView.vue` COMPOSE 阶段新增"保存到"文件夹选择器（我的片语 / 仅群组 / 两边都放），用户可从已有群组 select 中主动选择放入目标群组。
    - `ShareModal.vue` 编辑 Tab 新增"也显示在我的片语"复选框（仅群组片语可见），保存时更新 `personal_pinned`。
  - **ShareModal 人数上限输入行显示修复**：将内联 `style` 改为 CSS 类 `.sm-max-members-input-row`，加 `flex-wrap: nowrap`、"不限"按钮 `white-space: nowrap`、"确认"按钮 `margin-top: 0`，解决移动端换行问题。

---

## 任务依赖关系

```
A1 (扩展 ShareEntity，独立)
A2 (依赖 A1，新增 GroupEntity + Repository)
A3 (依赖 A2，新增 GroupService)
A4 (依赖 A3，新增 API 接口)
A5 (依赖 A1-A4，注入 + 测试)

B1 (独立，加类型定义)
B2 (依赖 B1，Tab UI)
B3 (依赖 B2 + A4，"我的片语" Tab)
B4 (依赖 B2，"活动" Tab，独立)
B5 (独立，GroupFolderCard 组件)
B6 (依赖 B2 + B5 + A4，群组 Tab + GroupView)

C1 (依赖 A4，加载群组上下文)
C2 (依赖 C1，章节导航)
C3 (依赖 C1，汉堡目录)
C4 (依赖 C1，作者署名)

D1 (依赖 A4，人数显示)
D2 (依赖 A4，人数上限设置)
D3 (独立，移除旧 UI)
D4 (依赖 A4 + B1，接受邀请新建片语)

E1 (依赖 A1-A5 + B1-B6 + C1-C4 + D1-D4)
```

---

## API 变更速查

### 新增接口

| 接口 | 方法 | 认证 | 说明 |
|------|------|------|------|
| `/api/share/<id>/join-group` | POST | 可选 | 验证邀请码，返回 group_id。Body: `{invite_code}` |
| `/api/user/groups` | GET | 必须 | 返回用户所在的所有群组（含成员数、封面、最新片语时间） |
| `/api/group/<id>/memories` | GET | 无 | 返回群组所有片语（按 created_at 升序），含作者名 |
| `/api/group/<id>/max-members` | PUT | 必须（任意成员） | 更新人数上限。Body: `{max_members: int \| null}` |
| `/api/group/<id>/my-share` | DELETE | 必须 | 删除当前用户在该群组中自己的片语（creator 删原始片语，member 删自己的贡献片语） |
| `/api/share/<id>/author-name` | PUT | 必须（creator 或 editor） | 更新署名（无需 edit lock）。Body: `{author_display_name: str}` |

### 修改接口

| 接口 | 方法 | 改动 |
|------|------|------|
| `/api/share/save` | POST | 新增可选字段 `group_id: str`（有则加入/创建群组）、`personal_pinned: bool`（同时显示在"我的片语"） |
| `/api/share/<id>` | GET | 响应新增 `personal_pinned: bool`、`author_display_name: str` 字段 |
| `/api/share/<id>/update` | PUT | 支持 `personal_pinned: bool` 字段更新 |
| `/api/user/shares` | GET | `?type=personal` 过滤逻辑：`group_id` 非 null 但 `personal_pinned=true` 的片语仍会返回 |

### 废弃接口（保留代码，不暴露 UI）

| 接口 | 说明 |
|------|------|
| `/api/share/<id>/append-section` | 旧协作追加，旧数据兼容，新 UI 不使用 |

---

## 注意事项

**旧数据兼容**：旧 share JSON 没有 `group_id`/`max_members` 字段，所有读取处必须用 `.get('group_id')` / `Optional` 默认值，确保旧片语正常工作。

**group_id = share_id 自引用**：原始片语（发起邀请的那条）本身也属于 group，查询 group members 时需要同时匹配 `share_id == group_id`（原始片语）和 `share['group_id'] == group_id`（加入的片语）。

**群组章节排序**：按 `created_at` 升序，原始片语永远是第 1 章。

**播放器两种导航模式**：播放一个有 `group_id` 的 share 时，"上一章/下一章"在群组层面导航（跨 share）；播放一个无 `group_id` 的 share 时，"上一章/下一章"在 episode 层面导航（同旧版）。两种模式互斥，通过 `groupMemories.length > 1` 判断。

**CollectionCard 标题**：所有卡片只显示本片语自己的 h1 标题，不再有 "A · B · C" 合并格式（`CollectionCard.vue` 需删除拼接逻辑）。

---

## 当前状态

**已完成**：
- A1 — 扩展 ShareEntity，新增 `group_id`、`max_members`、`author_display_name` 字段。
- A2 — 新建 `GroupEntity`、`IGroupRepository`、`FileGroupRepository`（存储于 `data/groups/{group_id}.json`）；Config 新增 `GROUPS_FOLDER` 并在 `init_folders` 中自动创建目录。测试：130 passed，1 pre-existing fail（无关）。
- A3 — 新建 `GroupService`（`group_service.py`），实现 `create_group`、`get_group_memories`、`get_user_groups`、`update_max_members`、`get_member_count`、`validate_join`。成员列表从 shares 动态聚合，无缓存。测试：130 passed。
- A4 — 新增 4 个 API 端点：`POST /api/share/<id>/join-group`、`GET /api/user/groups`、`GET /api/group/<id>/memories`、`PUT /api/group/<id>/max-members`。同时：`container.py` 注入 `FileGroupRepository` + `GroupService`；`ShareService.save_share()` 新增可选 `group_id` 参数；`ShareService.get_user_shares()` 新增 `share_type` 过滤（`?type=personal`）。测试：130 passed，1 pre-existing fail（无关）。
- A5 — 新增 `test_group_service.py`，29 个用例全部通过（`create_group` 幂等、`get_group_memories` 排序+chapter_index、`get_member_count`、`update_max_members` 权限+数量校验、`validate_join` 邀请码+人数限制、`get_user_groups` creator/member 角色）。总计：159 passed，1 pre-existing fail（无关）。

- B1 — `types/index.ts` 新增 `HomeTab`、`GroupInfo`、`GroupMemory` 类型；`UploadView.vue` 新增 `activeTab = ref<HomeTab>('personal')`。
- B2 — `UploadView.vue` 替换 `section-divider-label` 为三 Tab 按钮栏（`home-tabs`）；原 `shares-list-flow` 加 `v-show="activeTab==='personal'"`；新增"活动"和"群组·片语集"占位 div；添加 `onTabTouchStart/End` 移动端滑动切换逻辑。`UploadView.css` 新增 `.home-tabs`、`.tab-content-placeholder` 等样式。

- B3 — `authStore.fetchMyShares()` 新增可选 `type` 参数；`UploadView.vue` 的 `fetchShares()` 改为调用 `fetchMyShares('personal')`，后端 `GET /api/user/shares?type=personal` 已在 A4 实现，只返回 `group_id == null` 的片语。
- B4 — `UploadView.vue` 新增 `isCoupletShare()` 过滤器（标题含"春联"/"对联"即为活动记录）；`myActivities` computed 从 `myShares` 中过滤对联条目；`myPersonalShares` computed 排除对联条目；"我的片语" Tab 改用 `myPersonalShares` 并简化点击路由；"活动" Tab 展示 `myActivities`，空时显示"暂无活动"占位文案。

- B5 — 新建 `GroupFolderCard.vue`（群组文件夹卡片）；Props: `GroupInfo`；右上角人数标签 `(N)` / `(N/M)`；点击跳转 `/group/:group_id`（附 `?name=` query param）；操作按钮：分享（emit share）、删除（仅 creator，emit delete）。
- B6 — `UploadView.vue` 新增 `fetchGroups()`（调用 `GET /api/user/groups`）、`onGroupShare/onGroupDelete` 处理函数、`watch(activeTab)` 懒加载群组；"群组·片语集" Tab 替换为真实 `GroupFolderCard` 列表；新建 `GroupView.vue`（`/group/:groupId`）：顶部群组名+人数+编辑上限按钮，列表调用 `GET /api/group/:groupId/memories` 渲染 `CollectionCard`；路由 `/group/:groupId` 注册。

- C1 — 后端 `GET /api/share/:shareId` + `POST /api/share/save` 响应新增 `group_id` 字段；`ShareInfo` 类型新增 `group_id?: string | null`；`PlayView.vue` + `SharePlayView.vue` 各新增 `groupId`、`groupMemories`、`currentGroupChapterIndex`、`fetchGroupMemories()`，在加载 share 后若 `group_id` 存在则调用 `GET /api/group/:group_id/memories` 填充章节列表。

- C2 — `PlayView.vue` + `SharePlayView.vue` 各新增 `isGroupMode`（`groupMemories.length > 1`）、`navigateToPrevChapter`、`navigateToNextChapter`；群组模式下"上一章/下一章"路由跳转到 `/share/:other_share_id`，指示器显示"第 N/M 章"；单片语模式下 episode 导航改称"上一段/下一段"，指示器显示"第 N/M 段"。

- C3 — `PlayView.vue` + `SharePlayView.vue` 各新增 `onGroupChapterSelect(shareId)`；章节按钮条件改为 `isGroupMode || reportData?.chapters`；目录面板内容双分支：群组模式显示 `groupMemories`（第 N 章 · 标题 · 作者名，当前章高亮，点击路由跳转），旧式 `chapters` 分支保留向后兼容。
- C4 — `PlayView.vue` + `SharePlayView.vue` 各新增 `currentShareAuthorName` computed（`groupId` 存在时从 `groupMemories` 中找当前 share 的 `author_name`，否则 null）；template 中 badge 改为 `v-if="currentShareAuthorName"`，文案改为「作者：${name}」；纯个人片语（无 `group_id`）不显示徽章。

- D1 — 后端 `GET /api/share/:shareId` 新增自引用检测（原始片语若有群组实体则返回 `group_id = share_id`）；`GET /api/group/:id/memories` 响应新增 `max_members` 字段；`ShareModal.vue` 新增 `fetchGroupInfo()`（mount 时 fire & forget），"邀请共同回忆"区域显示：无 `group_id` → "还没有人加入"，有 → `(N)` 或 `(N/M)`。

- D2 — `ShareModal.vue` 新增"设置人数上限"折叠区域（仅群组模式可见）：输入数字或留空（不限）→ 调用 `PUT /api/group/:group_id/max-members`；同时废弃旧的 `inviteMaxEditors` 10人上限 stepper（改为 `max_editors: null` 无限制）；新增 `.sm-text-btn` / `.sm-max-members-form` CSS。

- D3 — `ShareModal.vue` 删除 `canAddSection`、`appendSection` 及"追加我的段落"表单（保留只读提示）；`MySharesView.vue` 删除"合并精彩瞬间"选择模式、merge 对话框及相关 JS/CSS（-447 行）。

- D4 — `SharePlayView.vue` 的 `consumeInviteCode` 改为调用 `POST /api/share/:shareId/join-group`（含 `invite_code` body）；成功后将 `group_id` + `group_name` 存入 `reportStore.pendingGroupId/pendingGroupName`，显示固定横幅「已加入「群组名」·开始写你的片语」并提供跳转按钮（`/?action=upload`）；`report.ts` 新增 `pendingGroupId`/`pendingGroupName` ref，`saveShare()` 保存时自动携带 `group_id` 并在成功后清除；`UploadView.vue` 在 UPLOAD 阶段展示「正在为 xxx 创建你的片语」提示条。

- E2 — **Bug 修复与体验完善**（E 阶段实测后发现 4 个问题，均已修复）：
  1. 对联 icon 叉叉问题：`UploadView.vue` SVG 去掉 X 形 path，只保留三方框。
  2. 群组删除权限：新增 `DELETE /api/group/<id>/my-share`（`share_service.delete_my_share_in_group`）；`GroupFolderCard` 对所有成员显示删除按钮；`UploadView` 新增群组删除对话框（角色区分文案），成功后刷新群组列表。
  3. 文件夹选择（`personal_pinned`）：后端 `ShareEntity` 新增字段，`save_share`/`update_share_content`/`get_user_shares` 均支持；`report.ts` 新增 `personalPinned` ref；COMPOSE 新增"保存到"选择器（我的片语/仅群组/两边都放）；ShareModal 编辑 Tab 新增"也显示在我的片语"复选框。
  4. ShareModal 人数上限输入行：改 CSS 类，修复 `white-space`/`margin-top` 导致的换行显示问题。

- E3 — **E 阶段联调测试续：署名 + 导航 Bug 修复**（实测后发现 6 个问题，均已修复）：
  1. **invite 端点 int(None) TypeError**：`share_controller.py` `create_invite` 中 `int(data.get('max_editors', 1))` → `int(data.get('max_editors') or 1)`（`dict.get(key, default)` 只在 key 缺失时用默认值，不处理值为 None 的情况）。
  2. **"我的片语" Tab 重复条目**：群组创建者在 Tab 下看到两个入口（原始片语和群组本身）。根因：原始片语 JSON 里没有 `group_id` 字段，`get_user_shares(type=personal)` 过滤不掉。修复：`share_service.py` 新增 `mark_as_group_origin(share_id)` 方法，在 `join_group` controller 创建群组后立即调用，将 `group_id=share_id` 写入原始片语 JSON。
  3. **章节导航卡顿/死白**：`SharePlayView.vue` 从 `/share/A` 路由跳转到 `/share/B` 时，Vue Router 复用同一组件实例，`onMounted` 不重新执行，导致数据停留在旧状态。修复：新增 `watch(() => props.shareId, ...)` 监听路由参数变化，变化时重置播放器状态（currentEpisodeIndex、hasStarted、isPlaying 等）并重新调用 `loadReport()` + `fetchPerms()`。同时优化 `loadReport`：同 group 章节切换时跳过重新请求 `groupMemories`（避免重复 API 调用）。
  4. **被邀请者看不到群组名**：`get_user_groups()` 对原始片语做权限检查（非 creator 跳过），导致 `group_name` 始终为空。修复：主循环结束后，若 `group_name` 仍为空，直接用 `share_repo.find_by_share_id(gid)` 无权限检查地读取原始片语标题补填。
  5. **创建新邀请链接后切换章节再切回来丢失编辑权限**：Watch handler 里只调用了 `loadReport()` 而忘记 `fetchPerms()`。修复：Watch handler 末尾补加 `await fetchPerms()`。
  6. **默认署名显示随机哈希用户 ID**：`group_service.py` `_resolve_author_name` 方法中，`find_by_id` 方法名错误（应为 `find_by_user_id`），且用 `.get('username')` 作字典访问（`UserEntity` 是 dataclass，应用 `getattr`）。修复：改为 `self.user_repo.find_by_user_id(user_id)`，用户名访问改为 `getattr(user, 'username', None)`。
  - **署名编辑 UI**（新功能）：
    - `UploadView.vue` UPLOAD 阶段的群组提示条内新增"署名"输入框（群组模式下可见，留空则显示用户名），双向绑定 `reportStore.authorDisplayName`；`UploadView.css` 新增 `.author-name-input` 样式。
    - `report.ts` 新增 `authorDisplayName` ref，`saveShare()` 保存时携带 `author_display_name`（非空时）；保存成功后清除。
    - 后端 `share_service.save_share()` 新增 `author_display_name` 可选参数，存入 share JSON；`update_share_content` 支持 `author_display_name` 字段更新。
    - 后端 `GET /api/share/:id` 响应新增 `author_display_name` 字段（空时返回空字符串）。
    - 后端新增 `PUT /api/share/<id>/author-name` 轻量端点（无需 edit lock，仅鉴权），供 ShareModal 保存署名。
    - `ShareModal.vue` 新增 `authorDisplayName` ref，在 `fetchGroupInfo()` 中从接口加载；Share Tab 新增"我的署名"输入区（登录用户+群组模式可见）；Edit Tab 新增署名输入框（当前片语可编辑时可见）；`saveEdit()` 的 updates payload 附带 `author_display_name`；`saveAuthorName()` 调用新的 `PUT /author-name` 端点。`ShareModal.css` 新增 `.sm-author-section`、`.sm-author-row`、`.sm-author-input` 样式。

- E4 — **生产环境 Bug 修复**：
  1. **"展示录音"开关无效**：`ShareModal.vue` 保存成功后本会 `window.location.reload()`，导致 `PlayView` 从 localStorage 恢复旧 `reportData`（不含 `show_audio: false`），按钮仍然显示。修复：删除 `window.location.reload()` 及已无用的 `prevShowAudio`/`showAudioChanged` 变量；`emit('updated')` 已触发 `PlayView.refreshReportData()` / `SharePlayView.loadReport()` 从 API 重新拉取最新数据，计算属性响应式更新，无需整页刷新。
  2. **头像 Mixed Content 错误**：`auth_controller.py` 生成头像 URL 时使用 `Config.HOST_URL`（默认 `http://localhost:5000`），存入数据库的是 localhost 绝对路径，在 HTTPS 生产站点触发 Mixed Content 拦截。修复：`upload_avatar` 改为存相对路径（`/uploads/avatars/{user_id}{ext}`）；`get_me` 对历史绝对 URL 做兼容处理（`urlparse(url).path`），存量数据无需迁移即可恢复正常。

- E5 — **默认文件夹模式修复 + 视频/多媒体支持**：
  1. **默认文件夹模式修复**：接受群组邀请后进入 COMPOSE 时 `folderMode` 自动改为 `'both'`（`reportStore.pendingGroupId` 存在时触发），无需手动勾选；`startNewPianyu` 重置为 `'personal'` 防止泄漏。
  2. **多媒体上传**：`UploadDropzone.vue` 改为多文件 + 视频 accept；`UploadView.vue` 的单图状态替换为 `selectedMediaFiles[]` 数组；额外图片上传至 `/api/upload-image`，视频上传至新增的 `/api/upload-video`（后端不做压缩）；`generateReport` 返回后调用 `_patchEpisodeWithAdditionalMedia` 合并到 `episodes[0].images`。
  3. **视频播放**：`usePlayer.ts` 新增 `isVideoItem()` / `isCurrentItemVideo`，轮播计时器遇视频时停止；`PlayView.vue` / `SharePlayView.vue` 新增视频覆盖层 + 左上角静音按钮（`icon-mute.svg` / `icon-unmute.svg`），视频播完后自动前进到下一媒体项。
  4. **处理提示**：选中视频或 3+ 图后点击"完成"时显示"媒体较多，处理需要一点时间～"4 秒 toast。

**下一次执行**：E1 — 联调测试（用户手动验证全流程）。

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
