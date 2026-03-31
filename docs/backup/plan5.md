# 开发计划：预置链接 — 先有链接，再填内容

> **基于**：plan4.md 全部完成后
> **目标**：新增"预置链接"功能——商家预先生成稳定 URL、嵌入 NFC 卡片寄给用户，用户碰一下即可填入任意内容。一层极薄的映射/跳转，模块化接入，不触碰现有系统

---

## 🤖 给下一个 Claude 的自动化协议

**触发词**：用户说"读 plan5.md 然后执行"时，你必须：

1. **通读本文件全部内容**（协议 + 背景 + 设计决策 + 任务列表）
2. **定位第一个 `[ ]` 状态的任务**（P → Q → R → S 顺序）
3. **用 Read 工具读取该任务标注的所有源文件**，理解上下文（行号精确到位）
4. **执行开发**（Edit / Write 工具修改/新建代码）
5. **将该任务标记为 `[x]`**，在任务行末追加 ` ✓ done`
6. **更新本文件底部的 `## 当前状态`** 一节（本次做了什么、下次是什么）
7. **git commit**，message 格式：`feat: <任务简述>` 或 `fix: <任务简述>`
8. **保存本文件**（Write 工具覆盖写入更新后的 plan5.md）
9. 向用户输出：完成了什么 + 下一次执行会做什么

**约束**：每次只完成**一个任务**。完成后停止，等待用户再次触发。

**安全底线**：
- 不破坏任何现有功能（播放器、群组、对联游戏、NFC 视频上传、ASR、文风切换、分享链接）
- 后端数据文件向后兼容：旧 JSON 缺少新字段时安全降级（`.get()` + 默认值）
- 预置链接是**独立模块**，与 ShareEntity / GroupEntity 无字段耦合
- 每次开始任务前，必须先 Read 标注的所有源文件，理解现状再动手
- 遇到不确定的地方先读代码再动手，不猜测

---

## 项目背景（当前状态快照）

**路径**：`f:\xiedao\vue\demo\annualreport`（前端）/ `f:\xiedao\vue\demo\arbackend`（后端）
**栈**：Vue 3.5 + TypeScript + Pinia + Vite 7 + Tailwind CSS v4
**后端**：Python Flask 3 层架构（Presentation / Business / Data）

**核心文件当前行数**：
| 文件 | 约行数 | 主要职责 |
|---|---|---|
| `src/views/UploadView.vue` | ~1500 | 主页 + 上传 + COMPOSE 流程 |
| `src/components/ShareModal.vue` | ~1200 | 分享/编辑/协同弹窗 |
| `src/stores/report.ts` | ~600 | 报告数据 + API 调用 |
| `src/views/PlayView.vue` | ~700 | 播放器主页面 |
| `src/views/SharePlayView.vue` | ~750 | 公开分享播放页 |
| `src/views/NfcVideoView.vue` | ~400 | NFC 视频/音频/文件上传 |
| `arbackend/src/data/entities/share_entity.py` | ~70 | 分享数据实体 |
| `arbackend/src/business/services/share_service.py` | ~500 | 分享业务逻辑 |
| `arbackend/src/presentation/controllers/share_controller.py` | ~400 | 分享 API 路由 |
| `arbackend/src/infrastructure/container.py` | ~80 | 依赖注入容器 |

---

## 核心概念

### 什么是"预置链接"

**现有流程**：先有内容 → 生成链接 → 放入 NFC 卡片
**新增流程**：先生成链接（空壳）→ 放入 NFC 卡片 → 寄给用户 → 用户碰一下 → 填入内容

预置链接（Preset Link）是一个**极薄的映射层**：

```
preset_id  →  bound_share_id (初始为 null)
```

- `bound_share_id == null` → 空壳状态，跳转到上传/创建流程
- `bound_share_id != null` → 已填充，跳转到对应的分享页面

预置链接本身不关心内容是什么格式（画匣子、春联、NFC 视频、纯文本……），它只是一个从固定 URL 到动态内容的**指针**。

### 与现有系统的关系

```
┌──────────────────────────────────────────────────┐
│                   现有系统（不修改）                  │
│                                                    │
│  ShareEntity ─── GroupEntity ─── NFC ─── Couplet   │
│       ↑                                            │
│       │ bound_share_id（唯一连接点）                  │
│       │                                            │
│  ┌────┴──────────────────┐                         │
│  │   PresetLink（新模块）  │                         │
│  │  preset_id → share_id  │                         │
│  │  独立存储，独立接口      │                         │
│  └───────────────────────┘                         │
└──────────────────────────────────────────────────┘
```

---

## 设计决策（已确认，请勿修改）

### P5-D1 · 预置链接数据模型

**实体**：`PresetLinkEntity`（新建，不修改现有 Entity）

| 字段 | 类型 | 说明 |
|------|------|------|
| `preset_id` | `str` | 8 位字母数字短码，URL 友好（如 `pR3kX9mZ`） |
| `creator_user_id` | `str` | 创建该预置链接的商家/用户 ID |
| `created_at` | `str` | ISO 8601 创建时间 |
| `bound_share_id` | `Optional[str]` | 绑定的片语 ID（null = 空壳） |
| `status` | `str` | `'empty'` \| `'filled'` |
| `label` | `Optional[str]` | 商家备注标签（如"送给小明的"），仅商家可见 |

**存储**：`data/presets/{preset_id}.json`（与 shares/groups 同级，独立目录）

**设计要点**：
- PresetLink 不在 ShareEntity 上新增任何字段——零耦合
- 一个 preset 最多绑定一个 share（1:1），绑定后不可解绑
- preset_id 采用与 share_id 相同的生成策略（8 位随机字母数字，碰撞检测）

---

### P5-D2 · URL 格式与前端路由

**URL 格式**：`/p/{presetId}`

- 短小精悍，适合写入 NFC 标签（NFC 存储空间有限）
- 示例完整 URL：`https://pianyu.example.com/p/pR3kX9mZ`

**前端路由**：

```typescript
{
  path: '/p/:presetId',
  name: 'preset',
  component: PresetView  // 轻量跳转组件
}
```

**PresetView.vue 行为**（纯跳转，无自有 UI）：

```
onMounted:
  1. GET /api/preset/{presetId} → { status, bound_share_id }
  2. if status === 'empty':
       router.replace({ name: 'upload', query: { preset: presetId } })
       // → 进入 UploadView 的上传流程
  3. if status === 'filled':
       router.replace({ name: 'share', params: { shareId: bound_share_id } })
       // → 进入 SharePlayView 查看内容
  4. if 404:
       显示"链接无效"提示
```

**为什么不直接在 UploadView 里加逻辑**：
- 关注点分离：PresetView 只做"查状态 + 跳转"，不污染 UploadView
- 已填充的 preset 直接跳 SharePlayView，完全不经过 UploadView
- 以后如果要支持跳转到春联/NFC 等不同格式，只改 PresetView 即可

---

### P5-D3 · 填充流程（用户碰 NFC → 创建内容）

**触发**：用户手机碰 NFC → 浏览器打开 `/p/{presetId}` → PresetView 检测到 empty → 跳转 `/?preset={presetId}`

**UploadView 的 preset 模式**：

1. 检测到 `route.query.preset` 存在时：
   - 将 `presetId` 存入组件状态 `activePresetId`
   - 正常进入上传流程（HOME → UPLOAD → COMPOSE → 保存）
   - **不要求登录**——无论是否登录都能完成全流程

2. 保存时（`reportStore.saveShare()` 成功后）：
   - 额外调用 `POST /api/preset/{presetId}/bind` 传入 `share_id`
   - 后端将 preset 状态更新为 `filled`，绑定 `bound_share_id`
   - 绑定成功后清除 `activePresetId`

3. 保存后跳转到 `/play` 正常查看刚创建的内容

**边界情况**：
- 用户中途退出浏览器 → 下次碰 NFC 还是 empty → 重新进入创建流程
- 用户刷新页面 → `route.query.preset` 仍在 URL 中 → 保持 preset 模式
- preset 已被别人填充 → PresetView 直接跳到 SharePlayView 查看内容（不重复填充）

---

### P5-D4 · 账号关联机制（填充后的内容归属）

**场景 A：用户已登录时填充**
- `saveShare()` 带 `user_id` → share 直接归属该用户
- 自动出现在"我的片语集" Tab ✓

**场景 B：用户未登录时填充，之后在同一设备注册/登录**
- `saveShare()` 不带 `user_id` → share 的 `user_id = null`，但有 `session_id`
- 用户随后注册/登录 → 前端自动调用 `claimPendingSession()`
- 后端 `claim_session_shares()` 扫描所有 `session_id` 匹配且 `user_id == null` 的 share → 设置 `user_id`
- share 自然出现在"我的片语集" Tab ✓
- **这是现有机制，无需任何修改**

**场景 C：用户未登录时填充，换设备登录**
- 无法自动关联（session_id 不同）
- 内容仍然通过 preset 链接可访问
- 可通过增加"认领"功能解决，但 **本轮不做**（标记 TODO）
- 实际场景中，用户大概率在同一手机上完成"碰 NFC → 创建 → 注册"的全流程

**关键点：内容出现在"我的片语集"而不是"我赞过的"**
- "我赞过的" = `editors` 列表中非 owner 的 share → 这里不会出现
- "我的片语集" = `user_id == current_user` 且 `group_id == null` → 通过 claim 机制自然满足 ✓
- 无需特殊处理

---

### P5-D5 · 权限模型

| 操作 | 是否需要登录 | 说明 |
|------|-------------|------|
| 创建预置链接 | ✅ 需要 | 只有注册用户（商家）可以创建 |
| 批量创建预置链接 | ✅ 需要 | 同上 |
| 查看预置链接状态 | ❌ 不需要 | 任何人碰 NFC 都能查状态 |
| 填充预置链接（创建内容） | ❌ 不需要 | 任何人都能创建内容（匿名 OK） |
| 绑定 preset → share | ❌ 不需要 | 填充动作的一部分，无需登录 |
| 查看已填充的内容 | ❌ 不需要 | 跳转到公开的 SharePlayView |
| 查看自己创建的预置链接列表 | ✅ 需要 | 商家管理自己的预置链接 |

**安全考虑**：
- 预置链接 ID 是 8 位随机字符（62^8 ≈ 2180 亿种组合），几乎不可能被猜到
- 一旦 filled 就不可再次填充（幂等保护）
- 绑定操作要求 preset 状态为 empty（防止覆盖）

---

### P5-D6 · 商家管理入口

**位置**：UploadView 主页的"更多玩法" Tab（已有 NFC 记录和对联活动）

**新增区域**："预置链接"卡片区

**功能**：
1. **创建按钮**："生成预置链接" → 调用 `POST /api/presets` → 返回新链接
2. **批量创建**：可选输入数量（1-20），一次生成多个
3. **链接列表**：显示已创建的预置链接
   - 每个项显示：短链接 URL、状态（空/已填充）、备注标签、创建时间
   - 空状态：可复制链接、可编辑备注、可删除
   - 已填充：可复制链接、可点击查看内容、显示填充时间
4. **复制链接**：一键复制完整 URL（含域名前缀）

**样式**：复用 NFC 记录卡片的设计风格，保持一致

---

### P5-D7 · 与现有缓存机制的交互

**localStorage 新增 key**：

| Key | 用途 | TTL |
|-----|------|-----|
| `pianyu_active_preset` | 当前正在填充的 preset_id（防刷新丢失） | 填充完成后清除 |

**不影响的现有缓存**：
- `annual_report_cache_v2`（24h 报告缓存）→ 正常使用，preset 模式下也会被缓存机制保护
- `pianyu_draft_v1`（7d 草稿）→ 正常使用
- `pianyu_pending_session`（匿名 session）→ 正常使用，claim 机制自动关联
- `pianyu_nfc_videos`（NFC 历史）→ 无关
- `pianyu_nfc_deleted`（NFC 删除黑名单）→ 无关

**缓存安全**：
- preset 模式下保存的内容和普通模式完全相同（都是 share）
- 唯一额外步骤是保存后的 bind 调用
- 如果 bind 失败（网络错误），share 已成功保存但 preset 未绑定 → 用户下次碰 NFC 会再次进入创建流程 → 此时 preset 仍为 empty → 用户可以重新创建
- 之前未绑定的 share 成为一个"孤儿"share，但不影响系统运行（通过 claim 机制仍可归属账号）

---

## 新增文件

### 后端新增

```
arbackend/
├── src/
│   ├── data/
│   │   ├── entities/
│   │   │   └── preset_link_entity.py        # 预置链接实体
│   │   └── repositories/
│   │       ├── interfaces/
│   │       │   └── i_preset_link_repository.py  # 仓库接口
│   │       └── file/
│   │           └── file_preset_link_repository.py  # 文件存储实现
│   ├── business/
│   │   └── services/
│   │       └── preset_link_service.py        # 预置链接业务逻辑
│   └── presentation/
│       └── controllers/
│           └── preset_controller.py          # 预置链接 API 路由
└── data/
    └── presets/                              # 预置链接存储目录（自动创建）
```

### 前端新增

```
src/
├── views/
│   └── PresetView.vue                       # 预置链接跳转页（极轻量）
└── types/
    └── index.ts                             # 新增 PresetLink 类型（在现有文件中追加）
```

---

## 任务列表

### P 阶段：后端 — 预置链接数据层

- [x] **P1** · 创建 PresetLinkEntity 实体 ✓ done
  - 文件（新建）：`arbackend/src/data/entities/preset_link_entity.py`
  - 改动：
    1. `@dataclass class PresetLinkEntity`，字段见 P5-D1
    2. `to_dict()` / `from_dict()` 序列化方法
    3. `from_dict` 中所有新字段用 `.get()` + 默认值，保证向后兼容
  - 验证：`PresetLinkEntity.from_dict(PresetLinkEntity(...).to_dict())` 往返测试
  - 风险：**极低**（纯新建，不改现有文件）

- [x] **P2** · 创建 IPresetLinkRepository 接口 ✓ done
  - 文件（新建）：`arbackend/src/data/repositories/interfaces/i_preset_link_repository.py`
  - 改动：
    1. `class IPresetLinkRepository(ABC)`
    2. 抽象方法：`create(preset) → PresetLinkEntity`、`find_by_id(preset_id) → Optional[PresetLinkEntity]`、`update(preset_id, updates) → Optional[PresetLinkEntity]`、`find_by_creator(user_id) → List[PresetLinkEntity]`、`delete(preset_id) → bool`
  - 验证：接口定义完整，方法签名清晰
  - 风险：**极低**

- [x] **P3** · 创建 FilePresetLinkRepository 文件存储实现 ✓ done
  - 文件（新建）：`arbackend/src/data/repositories/file/file_preset_link_repository.py`
  - 参考：`file_group_repository.py` 的实现模式（单文件 JSON 存储）
  - 改动：
    1. `class FilePresetLinkRepository(IPresetLinkRepository)`
    2. 存储路径：`{config.DATA_DIR}/presets/{preset_id}.json`
    3. `create()`：写入 JSON 文件
    4. `find_by_id()`：读取单个文件
    5. `update()`：读取 + 合并 + 写回
    6. `find_by_creator()`：遍历目录，过滤 `creator_user_id`
    7. `delete()`：删除文件
    8. `_generate_preset_id()`：8 位随机字母数字，碰撞检测
  - 验证：CRUD 操作正确
  - 风险：**低**（独立目录，不影响 shares/groups）

---

### Q 阶段：后端 — 预置链接业务层与 API

- [x] **Q1** · 创建 PresetLinkService 业务服务 ✓ done
  - 文件（新建）：`arbackend/src/business/services/preset_link_service.py`
  - 依赖注入：`IPresetLinkRepository`
  - 改动：
    1. `create_preset(creator_user_id, label?) → PresetLinkEntity`
       - 生成 preset_id + 创建实体 + 存储
    2. `create_presets_batch(creator_user_id, count, label?) → List[PresetLinkEntity]`
       - 批量创建（count ≤ 20）
    3. `get_preset(preset_id) → Optional[PresetLinkEntity]`
       - 查询单个
    4. `bind_share(preset_id, share_id) → PresetLinkEntity`
       - 校验 status == 'empty'（已 filled 则报错或返回当前状态）
       - 更新 `bound_share_id` + `status = 'filled'`
    5. `get_creator_presets(user_id) → List[PresetLinkEntity]`
       - 查询某用户创建的所有预置链接
    6. `delete_preset(preset_id, user_id) → bool`
       - 校验 creator_user_id == user_id
       - 仅 status == 'empty' 时可删除（已填充不允许删，因为有人的内容绑在上面）
    7. `update_label(preset_id, user_id, label) → PresetLinkEntity`
       - 修改备注标签
  - 验证：各方法逻辑正确，权限校验到位
  - 风险：**低**

- [x] **Q2** · 创建 PresetController API 路由 ✓ done
  - 文件（新建）：`arbackend/src/presentation/controllers/preset_controller.py`
  - 改动：
    1. Blueprint `preset_bp`，url_prefix `/api`
    2. 路由表：

    | 路由 | 方法 | 认证 | 说明 |
    |------|------|------|------|
    | `/api/presets` | POST | `@require_auth` | 创建预置链接（支持 `count` 字段批量） |
    | `/api/preset/<id>` | GET | 无需认证 | 查询预置链接状态 |
    | `/api/preset/<id>/bind` | POST | 无需认证 | 绑定 share_id 到预置链接 |
    | `/api/presets/mine` | GET | `@require_auth` | 查询我创建的所有预置链接 |
    | `/api/preset/<id>` | DELETE | `@require_auth` | 删除空壳预置链接 |
    | `/api/preset/<id>/label` | PUT | `@require_auth` | 修改备注标签 |

    3. 请求/响应格式：
       - `POST /api/presets`：
         ```json
         请求: { "count": 5, "label": "batch-2026-03" }
         响应: { "status": "success", "data": { "presets": [...] } }
         ```
       - `GET /api/preset/<id>`：
         ```json
         响应: { "status": "success", "data": { "preset_id": "xxx", "status": "empty"|"filled", "bound_share_id": null|"yyy" } }
         ```
       - `POST /api/preset/<id>/bind`：
         ```json
         请求: { "share_id": "abc12345" }
         响应: { "status": "success", "data": { "preset_id": "xxx", "bound_share_id": "abc12345", "status": "filled" } }
         ```
  - 验证：各接口 HTTP 状态码正确（200/201/400/404/403）
  - 风险：**低**

- [x] **Q3** · 注册到依赖注入容器 ✓ done
  - 文件（修改）：`arbackend/src/infrastructure/container.py`
  - 改动：
    1. import `FilePresetLinkRepository` + `PresetLinkService`
    2. `init_services()` 中创建 `_preset_link_repo` + `_preset_link_service`
    3. 新增 `get_preset_link_service() → PresetLinkService`
    4. `create_app()` 中注册 `preset_bp` Blueprint
  - 文件（修改）：`arbackend/src/infrastructure/config.py`
  - 改动：
    1. 新增 `PRESETS_FOLDER` 配置项（默认 `data/presets/`）
    2. `init_folders()` 中 `os.makedirs(PRESETS_FOLDER, exist_ok=True)`
  - 验证：应用启动不报错，`data/presets/` 目录自动创建
  - 风险：**低**（只增不改现有逻辑）

---

### R 阶段：前端 — 预置链接跳转与填充

- [x] **R1** · 新增 PresetLink 类型定义 + 路由注册 ✓ done
  - 文件（修改）：`src/types/index.ts`
  - 改动：
    1. 新增类型：
    ```typescript
    export interface PresetLink {
      preset_id: string
      creator_user_id: string
      created_at: string
      bound_share_id: string | null
      status: 'empty' | 'filled'
      label: string | null
    }
    ```
  - 文件（修改）：`src/router/index.ts`
  - 改动：
    1. 新增路由：
    ```typescript
    {
      path: '/p/:presetId',
      name: 'preset',
      component: () => import('../views/PresetView.vue')
    }
    ```
  - 验证：TypeScript 编译无错误
  - 风险：**极低**

- [x] **R2** · 创建 PresetView.vue 跳转组件 ✓ done
  - 文件（新建）：`src/views/PresetView.vue`
  - 改动：
    1. 极轻量组件（< 80 行）
    2. `onMounted`：
       - 显示加载动画（复用 `loading` store 或简单 spinner）
       - `GET /api/preset/{presetId}`
       - `status === 'empty'` → `router.replace({ name: 'upload', query: { preset: presetId } })`
       - `status === 'filled'` → `router.replace({ name: 'share', params: { shareId: bound_share_id } })`
       - 404 或错误 → 显示"链接无效或已过期"提示 + 返回首页按钮
    3. 无需登录，无需 auth header
    4. 模板：居中 spinner + 错误态文案，无其他 UI
  - 验证：
    - 空壳 preset → 跳转到 `/?preset=xxx`
    - 已填充 preset → 跳转到 `/share/yyy`
    - 不存在的 preset → 显示错误
  - 风险：**极低**

- [x] **R3** · UploadView 接入 preset 模式 ✓ done
  - 文件（修改）：`src/views/UploadView.vue`
  - 改动：
    1. 新增 `ref`: `activePresetId = ref<string | null>(null)`
    2. `onMounted` 或 `watch(route.query)` 中：
       - 检测 `route.query.preset` → 存入 `activePresetId`
       - 同时存入 `localStorage('pianyu_active_preset')` 防刷新丢失
    3. `handleSaveComplete()` 或 `saveShare()` 成功回调中：
       - 如果 `activePresetId` 不为 null：
         - 调用 `POST /api/preset/{activePresetId}/bind`，body: `{ share_id }`
         - 成功后清除 `activePresetId` + 清除 localStorage
         - 失败时 console.warn（不阻断主流程，share 已保存成功）
    4. 页面加载时从 `localStorage('pianyu_active_preset')` 恢复（应对刷新场景）
  - **不修改**的部分：
    - 上传流程本身（UPLOAD → COMPOSE → SAVE）完全不变
    - `reportStore.saveShare()` 逻辑不变
    - 认证要求不变（`@optional_auth` 已支持匿名保存）
  - 验证：
    - `/?preset=xxx` 进入 → 正常走完上传流程 → 保存后 preset 变为 filled
    - 不带 preset 参数 → 完全不影响现有行为
    - 保存过程中刷新页面 → preset_id 从 localStorage 恢复
  - 风险：**低中**（需要在 UploadView 中找到保存成功的回调点，精确插入 bind 调用）

---

### S 阶段：前端 — 商家管理 UI

- [x] **S1** · "更多玩法" Tab 新增预置链接管理区 ✓ done
  - 文件（修改）：`src/views/UploadView.vue`
  - 改动：
    1. 在"更多玩法" Tab 的 NFC 记录和对联活动下方，新增"预置链接"区域
    2. 区域标题："预置链接（NFC 先埋后填）"
    3. **仅在已登录时显示**（商家功能）
    4. 内容区：
       - "生成链接"按钮 → 调用 `POST /api/presets { count: 1 }` → 新链接加入列表
       - "批量生成"按钮 → 弹出数量输入（1-20）→ 调用 `POST /api/presets { count: N }`
       - 预置链接列表（按创建时间倒序）：
         - 空壳：蓝色圆点 + 短链接 + 备注 + 复制按钮 + 删除按钮
         - 已填充：绿色圆点 + 短链接 + "查看" 按钮 + 备注
       - 列表数据来源：`GET /api/presets/mine`
       - 本地缓存：`localStorage('pianyu_preset_list')`，每次打开 Tab 时拉取最新
    5. 样式：复用 NFC 记录卡片的 CSS 风格
  - 验证：
    - 登录后在"更多玩法"能看到预置链接区域
    - 能创建、复制链接、删除空壳、查看已填充内容
    - 未登录时不显示
  - 风险：**低中**（在现有 Tab 中插入新区域，需注意布局不被破坏）

- [x] **S2** · 预置链接复制时的完整 URL 拼接 ✓ done
  - 文件（修改）：`src/views/UploadView.vue` 或 `src/constants/api.ts`
  - 改动：
    1. 复制链接时拼接完整 URL：`{window.location.origin}/p/{presetId}`
    2. 使用 `navigator.clipboard.writeText()` 复制
    3. 复制成功 toast 提示
  - 验证：复制的链接在浏览器中可直接打开
  - 风险：**极低**

---

## 任务依赖关系

```
P1 (独立)
P2 (独立)
P3 (依赖 P1 + P2)

Q1 (依赖 P3)
Q2 (依赖 Q1)
Q3 (依赖 Q1 + Q2)

R1 (独立，可与 P/Q 并行)
R2 (依赖 R1 + Q2 的 API)
R3 (依赖 R2 + Q2 的 bind API)

S1 (依赖 Q2 的 create/list API + R1 的类型)
S2 (依赖 S1)
```

**推荐执行顺序**：P1 → P2 → P3 → Q1 → Q2 → Q3 → R1 → R2 → R3 → S1 → S2

P1/P2 可并行，R1 可与 Q 阶段并行，其余按序执行。

---

## API 变更速查

### 新增接口

| 接口 | 方法 | 认证 | 说明 |
|------|------|------|------|
| `/api/presets` | POST | 必须 | 创建预置链接（`count` 支持批量，`label` 可选备注） |
| `/api/preset/<id>` | GET | 不需要 | 查询预置链接状态（`status` + `bound_share_id`） |
| `/api/preset/<id>/bind` | POST | 不需要 | 绑定 share_id → 状态变为 filled |
| `/api/presets/mine` | GET | 必须 | 查询当前用户创建的所有预置链接 |
| `/api/preset/<id>` | DELETE | 必须 | 删除空壳预置链接（已填充不可删） |
| `/api/preset/<id>/label` | PUT | 必须 | 修改预置链接备注标签 |

### 现有接口修改

**无**。所有现有接口保持不变。

---

## 未来扩展方向（本轮不做，标记 TODO）

1. **跨设备认领**：已登录用户访问某个已填充但 `user_id == null` 的 preset 时，提供"认领此片语"按钮
2. **支持填充多种内容类型**：preset 跳转到春联创建、NFC 视频上传等不同入口（PresetView 根据参数决定跳转目标）
3. **预置链接过期机制**：超过 N 天未填充的 preset 自动失效
4. **预置链接统计**：访问次数、填充率等
5. **预置链接分组**：按批次管理（适合大量 NFC 卡片寄出的场景）

---

## 当前状态

**已完成**：
- P1 — 创建 PresetLinkEntity 实体（`preset_link_entity.py`，含 `to_dict()` / `from_dict()` 序列化，所有字段向后兼容）
- P2 — 创建 IPresetLinkRepository 接口（`i_preset_link_repository.py`，5 个抽象方法：create / find_by_id / update / find_by_creator / delete）
- P3 — 创建 FilePresetLinkRepository 文件存储实现（`file_preset_link_repository.py`，完整 CRUD + 8 位随机 ID 生成 + 碰撞检测）
- Q1 — 创建 PresetLinkService 业务服务（`preset_link_service.py`，7 个方法：create_preset / create_presets_batch / get_preset / bind_share / get_creator_presets / delete_preset / update_label）
- Q2 — 创建 PresetController API 路由（`preset_controller.py`，6 个接口：POST /presets、GET /preset/<id>、POST /preset/<id>/bind、GET /presets/mine、DELETE /preset/<id>、PUT /preset/<id>/label）
- Q3 — 注册到依赖注入容器（`container.py` 新增 preset_link_repo + preset_link_service + preset_bp；`config.py` 新增 PRESETS_FOLDER + init_folders）

- R1 — 新增 PresetLink 类型定义（`src/types/index.ts` 追加 `PresetLink` interface）+ 路由注册（`src/router/index.ts` 新增 `/p/:presetId` → `PresetView`）
- R2 — 创建 PresetView.vue 跳转组件（`GET /api/preset/{id}` → empty 跳上传 / filled 跳分享 / 错误显示提示，< 80 行）
- R3 — preset 模式接入（UploadView `onMounted` 检测 `?preset=` → localStorage；PlayView `autoSaveShare` 成功后读 localStorage → POST bind → 清除）

- S1 — "更多玩法" Tab 新增预置链接管理区（预置链接卡片列表 + 生成/批量生成/复制/删除/查看；CSS 新增 preset-list-card / preset-status-dot / preset-create-bar 等样式；登录后才可见）

- S2 — 预置链接复制时的完整 URL 拼接（已在 S1 中实现：`window.location.origin + /p/presetId`，`navigator.clipboard.writeText()`，按钮文字"已复制"反馈，S2 验证通过关闭）

**下一步**：全部任务已完成（P1→P2→P3→Q1→Q2→Q3→R1→R2→R3→S1→S2 全部 done）

---

*此文件由 Claude Code 维护，每次完成任务后自动更新。*
