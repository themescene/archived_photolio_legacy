# 前端架构升级指南

## 📋 改动总结

本次升级将项目从**单轮次上传**模式改造为**多轮次增量上传**模式，实现了类似纪录片的"多章节叙事"体验。

### 核心改动

| 模块 | 旧版本 | 新版本 |
|------|--------|--------|
| **上传方式** | 一次性上传所有素材 | 支持多轮次增量上传 |
| **数据结构** | StoryPage（单页面） | Episode（章节）+ Round（轮次） |
| **图片展示** | 单张静态图片 | 1-5张图片溶解轮播 |
| **文案字段** | h1 + h3 | h1 + h2 + body（3个层级） |
| **后端接口** | 单接口 | 接口A（预处理）+ 接口B（全局决策） |
| **缓存机制** | 无 | localStorage离线缓存 |

---

## 🏗️ 新架构概览

```
用户流程：
┌──────────────────────────────────────────────────────────────┐
│                        上传页面                               │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  Round 1: 上传音频 + 图片 (1-5张)                             │
│           ↓                                                   │
│  选择: [继续录音] 或 [生成报告]                                │
│           ↓                                                   │
│  如果选择"继续录音":                                          │
│    - 调用接口A (ASR + OCR)                                    │
│    - 保存到localStorage                                       │
│    - 进入Round 2                                              │
│                                                               │
│  如果选择"生成报告":                                          │
│    - 调用接口B (LLM全局决策)                                  │
│    - 跳转到播放页面                                           │
│                                                               │
└──────────────────────────────────────────────────────────────┘
           ↓
┌──────────────────────────────────────────────────────────────┐
│                        播放页面                               │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  Episode 1: 播放音频 + 图片轮播 (溶解转场)                    │
│           ↓                                                   │
│  Episode 2: 自动切换下一章                                    │
│           ↓                                                   │
│  Episode N: 播放完成                                          │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

---

## 📂 文件结构

### 新增/修改的文件

```
annualreport/
├── API_SPEC.md                      # ✨ 新增：详细的API接口规范
├── FRONTEND_GUIDE.md                # ✨ 新增：本文档
├── src/
│   ├── types/index.ts               # 🔄 大幅修改：新增Episode、Round等类型
│   ├── stores/report.ts             # 🔄 完全重写：支持多轮次管理
│   ├── views/
│   │   ├── UploadView.vue           # 🔄 大幅修改：双按钮模式
│   │   └── PlayView.vue             # 🔄 完全重写：Episode连续播放
│   └── components/templates/        # ⚠️ 需要升级：增加body和图片轮播支持
│       ├── FoodCard.vue
│       ├── WorkCard.vue
│       └── ...
```

---

## 🔑 关键数据结构

### 1. Round（轮次）

用户每次录制的原始数据：

```typescript
interface Round {
  round_index: number               // 轮次索引（0开始）
  audioFile: File | null            // 音频文件
  imageFiles: File[]                // 图片文件数组（1-5张）

  // 接口A返回后填充
  asr_text?: string                 // ASR识别的文字
  audio_duration?: number           // 音频时长（秒）
  image_tags?: ImageTag[]           // 图片标签

  // 前端预览用
  audioPreviewUrl?: string          // 音频预览URL
  imagePreviewUrls?: string[]       // 图片预览URL数组
}
```

### 2. Episode（章节）

后端返回的播放单元：

```typescript
interface Episode {
  episode_id: number                // 章节ID
  round_index: number               // 对应的原始轮次
  template_id: TemplateType         // 模板类型
  audio_url: string                 // 音频URL
  audio_start_time: number          // 全局时间轴起始位置
  audio_duration: number            // 音频时长
  images: EpisodeImage[]            // 图片数组（已排序）
  image_transition: ImageTransition // 图片转场配置
  copywriting: Copywriting          // 文案内容
}
```

### 3. ImageTransition（图片转场）

```typescript
interface ImageTransition {
  type: 'dissolve' | 'static'       // dissolve=溶解, static=静态
  interval: number                  // 切换间隔（秒）
}
```

**示例**：
- 1张图片：`{ type: 'static', interval: 0 }`
- 5张图片，30秒音频：`{ type: 'dissolve', interval: 6 }` → 每6秒切换一张

### 4. Copywriting（文案）

```typescript
interface Copywriting {
  h1: string      // 主标题（3-12字）  - 大标题，最醒目
  h2: string      // 副标题（5-17字） - 补充情感细节
  body?: string   // 正文（10-24字）  - 简短描述（可选）
}
```

---

## 🎯 Pinia Store API

### 状态（State）

```typescript
const reportStore = useReportStore()

// 核心状态
reportStore.sessionId              // 会话ID（UUID）
reportStore.rounds                 // 所有轮次数组
reportStore.currentRoundIndex      // 当前轮次索引
reportStore.currentRound           // 当前轮次对象（computed）
reportStore.reportData             // 生成的报告数据
reportStore.isProcessing           // 是否正在处理中
```

### 操作（Actions）

#### 轮次管理

```typescript
// 初始化新轮次
reportStore.initNewRound()

// 设置当前轮次的音频
reportStore.setCurrentAudio(file: File)

// 设置当前轮次的图片
reportStore.setCurrentImages(files: File[])

// 重置当前轮次
reportStore.resetCurrentRound()
```

#### API调用

```typescript
// 处理当前轮次（调用接口A）
await reportStore.processCurrentRound()

// 生成完整报告（调用接口B）
await reportStore.generateReport()

// Mock模式（开发测试用）
await reportStore.mockProcessCurrentRound()
await reportStore.mockGenerateReport()
```

#### 缓存管理

```typescript
// 保存到localStorage
reportStore.saveToCache()

// 从localStorage恢复
reportStore.restoreFromCache()

// 清除缓存
reportStore.clearCache()

// 重置所有数据
reportStore.reset()
```

---

## 🎨 模板组件升级指南

### 旧版本Props

```vue
<script setup lang="ts">
interface Props {
  h1: string
  h3: string
  imageUrl: string
}
</script>
```

### 新版本Props（需要升级）

```vue
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'

interface Props {
  h1: string              // 主标题（3-12字）
  h3?: string             // 兼容旧版，映射到h2
  h2?: string             // 副标题（5-17字）
  body?: string           // 正文（10-24字）
  imageUrl?: string       // 兼容旧版单图
  images?: string[]       // 新版：图片数组（1-5张）
  currentImageIndex?: number  // 当前显示的图片索引
}

const props = withDefaults(defineProps<Props>(), {
  images: () => [],
  currentImageIndex: 0
})

// 处理兼容性
const displayH2 = computed(() => props.h2 || props.h3 || '')
const displayImages = computed(() => {
  if (props.images && props.images.length > 0) {
    return props.images
  }
  return props.imageUrl ? [props.imageUrl] : []
})
const currentImage = computed(() => {
  return displayImages.value[props.currentImageIndex || 0] || ''
})
</script>

<template>
  <div class="template-card">
    <!-- 背景图片层（支持轮播） -->
    <div class="bg-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>

    <!-- 内容层 -->
    <div class="content">
      <h1 class="h1">{{ h1 }}</h1>
      <h2 class="h2">{{ displayH2 }}</h2>
      <p v-if="body" class="body">{{ body }}</p> <!-- 新增正文 -->
    </div>
  </div>
</template>

<style scoped>
/* 正文样式（建议） */
.body {
  font-size: 14px;
  line-height: 1.6;
  margin-top: 1rem;
  padding: 0.75rem 1rem;
  background: rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(5px);
  border-radius: 8px;
  max-width: 80%;
  margin-left: auto;
  margin-right: auto;
}

/* 移动端适配 */
@media (max-width: 768px) {
  .body {
    font-size: 12px;
    padding: 0.5rem 0.75rem;
  }
}
</style>
```

### 图片轮播CSS（溶解效果）

如果需要在模板内部实现图片切换动画：

```vue
<template>
  <div class="template-card">
    <!-- 方式1：使用单张图片，由父组件控制切换 -->
    <div class="bg-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>

    <!-- 方式2：使用transition-group实现溶解效果 -->
    <div class="bg-carousel">
      <transition-group name="dissolve">
        <div
          v-for="(img, idx) in displayImages"
          :key="idx"
          v-show="idx === currentImageIndex"
          class="bg-layer"
          :style="{ backgroundImage: `url(${img})` }"
        />
      </transition-group>
    </div>
  </div>
</template>

<style scoped>
.bg-carousel {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.bg-layer {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
}

/* 溶解转场动画 */
.dissolve-enter-active,
.dissolve-leave-active {
  transition: opacity 1.2s ease-in-out;
}

.dissolve-enter-from,
.dissolve-leave-to {
  opacity: 0;
}

.dissolve-enter-to,
.dissolve-leave-from {
  opacity: 1;
}
</style>
```

---

## 🔌 API对接说明

### 环境变量配置

在 `.env` 文件中配置API地址：

```bash
# 开发环境
VITE_API_BASE_URL=http://localhost:8000/api

# 生产环境
VITE_API_BASE_URL=https://api.example.com/api
```

### Mock模式切换

在 `UploadView.vue` 中：

```typescript
// 开发阶段使用Mock
const useMockMode = ref(true)

// 对接后端后改为false
const useMockMode = ref(false)
```

### 接口A调用示例

```typescript
// 真实调用
await reportStore.processCurrentRound()

// Mock调用（开发测试）
await reportStore.mockProcessCurrentRound()
```

响应数据会自动填充到 `currentRound.value` 中：
- `asr_text`：识别的文字
- `audio_duration`：音频时长
- `image_tags`：图片标签数组

### 接口B调用示例

```typescript
// 真实调用
const report = await reportStore.generateReport()

// Mock调用
const report = await reportStore.mockGenerateReport()
```

返回的 `AnnualReportData` 会保存到 `reportStore.reportData`，包含：
- `report_title`：报告标题
- `total_duration`：总时长
- `episodes`：Episode数组

---

## 🧪 测试清单

### 功能测试

- [ ] 上传第1轮音频+图片
- [ ] 点击"继续录音"，进入第2轮
- [ ] 上传第2轮音频+图片
- [ ] 点击"生成报告"，跳转到播放页面
- [ ] 自动播放Episode 1（音频+图片轮播）
- [ ] 自动切换到Episode 2
- [ ] 暂停/播放控制
- [ ] 上一章/下一章切换
- [ ] 刷新页面后数据恢复（localStorage）

### 边界测试

- [ ] 上传1张图片（应为static模式）
- [ ] 上传5张图片（应为dissolve模式）
- [ ] 音频时长10秒（最短）
- [ ] 音频时长5分钟（最长）
- [ ] 只有1个轮次
- [ ] 有10个轮次

### 错误处理

- [ ] 未上传音频直接点击"继续录音"
- [ ] 未上传图片直接点击"生成报告"
- [ ] API返回错误
- [ ] 网络断开
- [ ] localStorage满

---

## 📱 响应式设计

所有页面均支持移动端适配：

### 断点设计

```css
/* 桌面端 */
@media (min-width: 769px) {
  .upload-card { padding: 4rem; }
  .title { font-size: 3.5rem; }
}

/* 平板/手机 */
@media (max-width: 768px) {
  .upload-card { padding: 3rem 1.5rem; }
  .title { font-size: 2.25rem; }
  .button-group { grid-template-columns: 1fr; } /* 按钮纵向排列 */
}
```

### 移动端优化

- 按钮从横向排列改为纵向排列
- 字体大小缩小20-30%
- 图片预览网格从5列变为3列
- 控制栏按钮合并

---

## 🚀 部署前检查

### 前端

- [ ] 将 `useMockMode` 改为 `false`
- [ ] 配置正确的 `VITE_API_BASE_URL`
- [ ] 测试真实API调用
- [ ] 所有模板组件已升级（支持body和images）
- [ ] localStorage缓存机制正常工作
- [ ] 错误提示友好清晰
- [ ] 移动端适配正常

### 与后端对接

- [ ] 接口A响应格式符合 `ProcessRoundResponse`
- [ ] 接口B响应格式符合 `GenerateReportResponse`
- [ ] 图片URL可直接访问（CORS配置）
- [ ] 音频URL可直接访问
- [ ] 文案字数符合约束（3-12, 5-17, 10-24）
- [ ] 错误码统一

---

## 🐛 常见问题

### Q1: 刷新页面后数据丢失？

**A**: localStorage只保存元数据，File对象不能序列化。用户需要重新上传文件。可以在UI上提示用户"检测到未完成的录制，但需要重新上传文件"。

### Q2: 图片轮播不流畅？

**A**: 检查：
1. 图片是否过大（建议压缩到1MB以内）
2. CSS动画是否使用GPU加速（`transform`, `opacity`）
3. 定时器清理是否正确

### Q3: 模板组件报错？

**A**: 旧模板组件不支持新Props。需要按照[模板组件升级指南](#模板组件升级指南)进行改造。

### Q4: API调用超时？

**A**: 检查：
1. 网络连接
2. 后端服务是否启动
3. `VITE_API_BASE_URL` 配置是否正确
4. CORS跨域设置

### Q5: localStorage满了？

**A**:
```typescript
// 捕获异常
try {
  localStorage.setItem(CACHE_KEY, data)
} catch (e) {
  if (e.name === 'QuotaExceededError') {
    alert('缓存空间不足，请清理浏览器缓存')
    localStorage.clear()
  }
}
```

---

## 📖 相关文档

- [API_SPEC.md](./API_SPEC.md) - 详细的前后端接口规范
- [DESIGN_GUIDE.md](./DESIGN_GUIDE.md) - 视觉设计指南
- [LLM_DATA_SPEC.md](./LLM_DATA_SPEC.md) - LLM数据规范（如果有）

---

## 🎉 下一步计划

### 短期优化（建议1周内完成）

- [ ] 音频录制功能（目前只支持上传）
- [ ] 实时ASR预览
- [ ] 图片裁剪/旋转
- [ ] 更多转场效果（push, slide, zoom）

### 长期规划

- [ ] 分享到社交媒体
- [ ] 导出为视频文件
- [ ] 多语言支持
- [ ] 主题定制
- [ ] 音频波形可视化

---

**📅 文档版本**: v1.0
**🗓️ 更新日期**: 2026-02-08
**👨‍💻 维护者**: 前端开发团队

**🎊 恭喜！你的前端架构已升级完成，准备好对接后端了！**
