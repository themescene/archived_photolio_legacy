# 更新日志

## 2026-02-10 — 核心交互重写

**前端**
- Tailwind CSS v4 接入，配置 `vite.config.ts` 和 `main.css`
- 新增 `stores/theme.ts`：深/浅色主题，localStorage 持久化
- `UploadView.vue` 全面重写，三状态机（HOME / UPLOAD / COMPOSE）：
  - HOME：片语集主页，卡片列表，未登录预览
  - UPLOAD：全屏图片选择区（`UploadDropzone` 组件）
  - COMPOSE：图片预览 + AI 引导（comment + memory_questions）+ 录音 + 文风滤镜
- 新增文风滤镜系统（家书 / 独白 / 给兄弟 / 给闺蜜），段落级缓存 + 增量处理
- 新增 IndexedDB 缩略图缓存（7天 TTL，并发压缩）
- 新增 ASR 即时转写（流式 SSE），录音完成后自动触发
- `types/index.ts`：新增 `ImageAnalysis`，`Round` 扩展 `textContent` / `imageAnalysis`
- `stores/report.ts`：新增 `setCurrentText()`、`analyzeImage()`；`processCurrentRound()` 支持纯文字模式和预上传图片

**后端**
- 新增 `POST /api/analyze-image`
- 新增 `POST /api/user/claim-session`
- `process-round` 支持可选音频 + 文字字段

---

## 2026-02-08 — 交互优化 + 视觉体系

- **修复图片轮播 bug**：章节切换后轮播停止的问题，移除冲突的 `watch`，确保每次切换重启定时器
- **手动切换图片**：左右滑动手势（阈值 50px）+ 箭头按钮（多图时显示），手动后自动重启轮播
- **横屏滚动修复**：`UploadView` 横屏时底部按钮不可见，添加 `overflow-y: auto`
- **SVG 图标系统**：新增 8 个描边风格图标组件（`IconMicrophone` / `IconCamera` / `IconPlay` / `IconPause` / `IconPlus` / `IconSparkles` / `IconRefresh` / `IconList`），替换所有 emoji
- **青烟 + 红火设计体系**：去除所有渐变，改用双色线条系统（`#5F707A` 青烟副色 + `#C62828` 红火主色），Editorial 风格留白

---

## 2025-02-07 — 加载流程优化

- 点击"生成"后立即跳转 PlayView 封面页，不再等待 API 返回
- PlayView 封面页显示加载状态 + 脉冲动画，处理完成后解锁"开启"按钮
- 背景图每 5 秒自动轮播

---

## 2024-01-15 — 模板体系升级

- 新增 `ReflectionCard.vue`（极简留白 / 独白时刻）和 `PixelSurfCard.vue`（像素赛博风）
- 升级 `FoodCard`（非对称布局 + 宣纸底纹）、`WorkCard`（条形码装饰 + 黑白红）、`SportsCard`（荧光色块 + 霓虹动画）
- `EntertainmentCard` / `HobbyCard` 降低遮罩透明度，优化视觉层次
- `types/index.ts`：`TemplateType` 新增 `reflection` 和 `pixel_surf`
- 新增 `LLM_DATA_SPEC.md`（后端数据规范）、`DESIGN_GUIDE.md`（模板设计指南）
- 新增 `TEMPLATE_TEST_DATA.json`（7 种测试场景）
