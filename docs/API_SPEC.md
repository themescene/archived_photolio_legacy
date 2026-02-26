# 年度回忆 API 接口规范

## 📋 目录
1. [业务流程概述](#业务流程概述)
2. [接口 A：轮次素材预处理](#接口-a轮次素材预处理)
3. [接口 B：全局导演决策](#接口-b全局导演决策)
4. [数据结构定义](#数据结构定义)
5. [前端实现要点](#前端实现要点)
6. [后端实现要点](#后端实现要点)

---

## 业务流程概述

### 核心逻辑：多轮次增量上传 + 最终合成

用户可以进行**多个轮次（Rounds）**的录制，每次讲述一个故事片段：

```
┌─────────────────────────────────────────────────────────────┐
│                        第一阶段：素材轮次                      │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  Round 1: 音频1 + 图片1~5张                                   │
│           ↓                                                   │
│  调用接口A (只做ASR+OCR)                                       │
│           ↓                                                   │
│  返回：文字内容 + 图片标签                                      │
│           ↓                                                   │
│  用户选择：                                                    │
│     ├─ "继续录音" → Round 2                                   │
│     └─ "生成报告" → 进入第二阶段                               │
│                                                               │
├─────────────────────────────────────────────────────────────┤
│                        第二阶段：终极合片                      │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  将所有 Round 的素材打包发送                                   │
│           ↓                                                   │
│  调用接口B (LLM全局决策)                                       │
│           ↓                                                   │
│  返回：完整的演出表（Episodes + 模板 + 文案）                  │
│           ↓                                                   │
│  前端自动播放（音频驱动 + 图片轮播）                            │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

---

## 接口 A：轮次素材预处理

### 功能说明
用户每完成一轮录制后，前端调用此接口进行**基础处理**（ASR + OCR + 视觉标签），但**不进行LLM润色**，以节省成本和时间。

### 接口信息

**端点**：`POST /api/process-round`

**Content-Type**：`multipart/form-data`

### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `session_id` | string | 是 | 会话唯一标识（前端生成UUID） |
| `round_index` | integer | 是 | 当前轮次索引（从0开始） |
| `audio` | File | 是 | 音频文件（支持格式：mp3, wav, m4a） |
| `images` | File[] | 是 | 图片文件数组（1-5张，支持jpg, png, webp） |

### 响应数据

**成功响应**（200 OK）

```json
{
  "status": "success",
  "data": {
    "session_id": "uuid-1234-5678",
    "round_index": 0,
    "asr_text": "今天吃了沙县小吃，虽然简单但很治愈，那口热腾腾的鸭腿饭让我想起了家乡...",
    "audio_duration": 32.5,
    "image_tags": [
      {
        "image_index": 0,
        "ocr_text": "沙县小吃",
        "visual_tags": ["食物", "餐馆", "鸭腿饭"]
      },
      {
        "image_index": 1,
        "ocr_text": "",
        "visual_tags": ["筷子", "餐具", "桌面"]
      }
    ]
  }
}
```

**错误响应**（400/500）

```json
{
  "status": "error",
  "error_code": "AUDIO_TOO_LONG",
  "message": "音频时长超过5分钟限制"
}
```

### 错误码定义

| 错误码 | 说明 |
|--------|------|
| `AUDIO_TOO_LONG` | 音频时长超过5分钟 |
| `AUDIO_TOO_SHORT` | 音频时长少于10秒 |
| `IMAGE_COUNT_INVALID` | 图片数量不在1-5范围内 |
| `FILE_FORMAT_INVALID` | 文件格式不支持 |
| `ASR_FAILED` | 语音识别失败 |
| `OCR_FAILED` | 图片识别失败 |

---

## 接口 B：全局导演决策

### 功能说明
用户点击"生成报告"后，前端将**所有轮次的素材**一次性发送，后端LLM进行：
1. **全局理解**：分析多个轮次的内容关联和情感起伏
2. **模板匹配**：为每个轮次分配最合适的视觉模板
3. **文案润色**：生成诗意化的标题和副标题
4. **导演编排**：决定音频、图片的对应关系和播放顺序

### 接口信息

**端点**：`POST /api/generate-report`

**Content-Type**：`application/json`

### 请求参数

```json
{
  "session_id": "uuid-1234-5678",
  "rounds": [
    {
      "round_index": 0,
      "audio_url": "https://cdn.example.com/audio/round_0.mp3",
      "asr_text": "今天吃了沙县小吃...",
      "audio_duration": 32.5,
      "images": [
        {
          "image_index": 0,
          "image_url": "https://cdn.example.com/images/round_0_img_0.jpg",
          "ocr_text": "沙县小吃",
          "visual_tags": ["食物", "餐馆"]
        }
      ]
    },
    {
      "round_index": 1,
      "audio_url": "https://cdn.example.com/audio/round_1.mp3",
      "asr_text": "加班到深夜...",
      "audio_duration": 28.0,
      "images": [
        {
          "image_index": 0,
          "image_url": "https://cdn.example.com/images/round_1_img_0.jpg",
          "ocr_text": "23:45",
          "visual_tags": ["办公室", "电脑"]
        }
      ]
    }
  ]
}
```

### 响应数据

**成功响应**（200 OK）

```json
{
  "status": "success",
  "data": {
    "report_title": "平凡日子里的英雄梦",
    "total_duration": 125.8,
    "episodes": [
      {
        "episode_id": 0,
        "round_index": 0,
        "template_id": "food",
        "audio_url": "https://cdn.example.com/audio/round_0.mp3",
        "audio_start_time": 0,
        "audio_duration": 32.5,
        "images": [
          {
            "image_url": "https://cdn.example.com/images/round_0_img_0.jpg",
            "display_order": 0
          },
          {
            "image_url": "https://cdn.example.com/images/round_0_img_1.jpg",
            "display_order": 1
          }
        ],
        "image_transition": {
          "type": "dissolve",
          "interval": 6.5
        },
        "copywriting": {
          "h1": "烟火人间的温度",
          "h2": "沙县小吃里的治愈时光",
          "body": "一碗鸭腿饭，热气腾腾，抚慰了疲惫的心。"
        }
      },
      {
        "episode_id": 1,
        "round_index": 1,
        "template_id": "work",
        "audio_url": "https://cdn.example.com/audio/round_1.mp3",
        "audio_start_time": 32.5,
        "audio_duration": 28.0,
        "images": [
          {
            "image_url": "https://cdn.example.com/images/round_1_img_0.jpg",
            "display_order": 0
          }
        ],
        "image_transition": {
          "type": "static",
          "interval": 0
        },
        "copywriting": {
          "h1": "深夜勋章",
          "h2": "与月色交换的疲惫",
          "body": "键盘敲击声是城市夜晚的钟摆。"
        }
      }
    ]
  }
}
```

### 响应字段说明

#### 顶层字段
| 字段名 | 类型 | 说明 |
|--------|------|------|
| `report_title` | string | 整体报告标题（10-20字） |
| `total_duration` | number | 总时长（秒） |
| `episodes` | Episode[] | 故事章节数组 |

#### Episode 字段
| 字段名 | 类型 | 说明 |
|--------|------|------|
| `episode_id` | integer | 章节唯一标识 |
| `round_index` | integer | 对应的原始轮次 |
| `template_id` | string | 模板类型（7选1） |
| `audio_url` | string | 音频URL |
| `audio_start_time` | number | 在全局时间轴的起始位置（秒） |
| `audio_duration` | number | 音频时长（秒） |
| `images` | Image[] | 图片数组（1-5张） |
| `image_transition` | Transition | 图片转场配置 |
| `copywriting` | Copywriting | 文案内容 |

#### Image 字段
| 字段名 | 类型 | 说明 |
|--------|------|------|
| `image_url` | string | 图片URL |
| `display_order` | integer | 显示顺序（0开始） |

#### Transition 字段
| 字段名 | 类型 | 说明 |
|--------|------|------|
| `type` | string | 转场类型：`dissolve`（溶解）、`static`（静态） |
| `interval` | number | 切换间隔（秒），0表示不切换 |

#### Copywriting 字段
| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| `h1` | string | 3-12字 | 主标题 |
| `h2` | string | 5-17字 | 副标题 |
| `body` | string | 10-24字 | 简略正文 |

#### 模板类型 (template_id)
| 模板ID | 风格 | 适用场景 |
|--------|------|---------|
| `food` | 中国风/治愈系 | 美食、家庭、温暖时刻 |
| `work` | 社畜风/杂志风 | 工作、职场、压力 |
| `sports` | 运动风/潮流 | 运动、激情、活力 |
| `entertainment` | 娱乐风 | 派对、聚会、欢乐 |
| `hobby` | 创意风 | 兴趣、爱好、专注 |
| `reflection` | 极简/感慨 | 深度思考、人生感悟 |
| `pixel_surf` | 像素风/科技 | 互联网、科技、赛博 |

---

## 数据结构定义

### 前端 TypeScript 类型定义

```typescript
// 单个轮次的原始数据
interface Round {
  round_index: number
  audioFile: File
  imageFiles: File[]
  asr_text?: string // 接口A返回后填充
  audio_duration?: number
  image_tags?: ImageTag[]
}

// 图片标签
interface ImageTag {
  image_index: number
  ocr_text: string
  visual_tags: string[]
}

// Episode（章节）
interface Episode {
  episode_id: number
  round_index: number
  template_id: TemplateType
  audio_url: string
  audio_start_time: number
  audio_duration: number
  images: EpisodeImage[]
  image_transition: ImageTransition
  copywriting: Copywriting
}

// Episode 图片
interface EpisodeImage {
  image_url: string
  display_order: number
}

// 图片转场
interface ImageTransition {
  type: 'dissolve' | 'static'
  interval: number
}

// 文案
interface Copywriting {
  h1: string // 3-12字
  h2: string // 5-17字
  body: string // 10-24字
}

// 完整报告数据
interface AnnualReportData {
  report_title: string
  total_duration: number
  episodes: Episode[]
}

// 模板类型
type TemplateType = 'food' | 'work' | 'entertainment' | 'sports' | 'hobby' | 'reflection' | 'pixel_surf'
```

---

## 前端实现要点

### 1. 多轮次状态管理

```typescript
// Pinia Store
interface ReportState {
  sessionId: string
  rounds: Round[]
  currentRoundIndex: number
  reportData: AnnualReportData | null
  isProcessing: boolean
}
```

### 2. 离线缓存策略

为防止用户刷新页面导致素材丢失，需要使用 `localStorage` 缓存：

```typescript
// 每次添加轮次后保存
const saveToCache = () => {
  localStorage.setItem('annual_report_cache', JSON.stringify({
    sessionId: store.sessionId,
    rounds: store.rounds.map(r => ({
      round_index: r.round_index,
      asr_text: r.asr_text,
      audio_duration: r.audio_duration,
      // 注意：File对象不能直接序列化，需要转为base64或URL
    }))
  }))
}

// 页面加载时恢复
const restoreFromCache = () => {
  const cached = localStorage.getItem('annual_report_cache')
  if (cached) {
    const data = JSON.parse(cached)
    // 恢复状态
  }
}
```

### 3. 图片轮播实现

在播放页面，根据 `image_transition` 配置自动切换背景图：

```typescript
// 伪代码
const startImageRotation = (episode: Episode) => {
  if (episode.image_transition.type === 'static') return

  const interval = episode.image_transition.interval * 1000
  const images = episode.images.sort((a, b) => a.display_order - b.display_order)

  let currentIndex = 0
  const timer = setInterval(() => {
    currentIndex = (currentIndex + 1) % images.length
    updateBackgroundImage(images[currentIndex].image_url)
  }, interval)

  // 清理定时器
  onEpisodeEnd(() => clearInterval(timer))
}
```

### 4. 模板组件升级

所有模板组件需要支持：
- **正文显示**：增加 `body` 属性
- **图片轮播**：背景图动态切换

```vue
<!-- 示例：FoodCard.vue -->
<script setup lang="ts">
interface Props {
  h1: string
  h2: string
  body?: string // 新增
  images: string[] // 改为数组
}
</script>

<template>
  <div class="food-card">
    <!-- 背景图轮播层 -->
    <div class="bg-carousel">
      <transition-group name="dissolve">
        <div
          v-for="(img, idx) in images"
          :key="idx"
          v-show="idx === currentImageIndex"
          class="bg-layer"
          :style="{ backgroundImage: `url(${img})` }"
        />
      </transition-group>
    </div>

    <!-- 文案层 -->
    <div class="content">
      <h1>{{ h1 }}</h1>
      <h2>{{ h2 }}</h2>
      <p v-if="body" class="body">{{ body }}</p> <!-- 新增 -->
    </div>
  </div>
</template>

<style scoped>
/* 溶解转场 */
.dissolve-enter-active,
.dissolve-leave-active {
  transition: opacity 1.2s ease-in-out;
}

.dissolve-enter-from,
.dissolve-leave-to {
  opacity: 0;
}

/* 正文样式 */
.body {
  font-size: 14px;
  line-height: 1.6;
  margin-top: 1rem;
  padding: 0.75rem 1rem;
  background: rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(5px);
  border-radius: 8px;
}
</style>
```

### 5. 播放逻辑优化

由于每个Episode有独立的音频，需要连续播放：

```typescript
const playAllEpisodes = async () => {
  for (const episode of reportData.episodes) {
    await playEpisode(episode)
  }
}

const playEpisode = (episode: Episode) => {
  return new Promise<void>((resolve) => {
    const audio = new Audio(episode.audio_url)

    // 启动图片轮播
    startImageRotation(episode)

    // 播放音频
    audio.play()

    audio.onended = () => {
      resolve()
    }
  })
}
```

---

## 后端实现要点

### 1. LLM Prompt 设计

#### 全局决策 Prompt 模板

```
你是一位专业的视频导演，现在要为用户的年度回忆制作一部纪录片。

用户录制了 {round_count} 个故事片段，你需要：

1. **理解故事**：分析每个片段的主题和情感
2. **选择模板**：为每个片段匹配最合适的视觉模板
3. **撰写文案**：生成诗意化的标题和副标题
4. **编排顺序**：决定最佳的叙事顺序
5. **图片分配**：决定每个片段使用哪些图片

## 素材信息

{rounds_data}

## 可用模板

1. food - 中国风/治愈系（适合：美食、家庭）
2. work - 社畜风/杂志风（适合：工作、压力）
3. sports - 运动风/潮流（适合：运动、活力）
4. entertainment - 娱乐风（适合：派对、欢乐）
5. hobby - 创意风（适合：兴趣、专注）
6. reflection - 极简/感慨（适合：思考、感悟）
7. pixel_surf - 像素风/科技（适合：互联网、科技）

## 文案要求

- 主标题（h1）：3-12字，高度凝练，富有意境
- 副标题（h2）：5-17字，补充情感细节
- 正文（body）：10-24字，简短诗意的描述

## 输出格式

请严格按照JSON格式输出：

{
  "report_title": "整体标题",
  "episodes": [...]
}
```

### 2. 图片分配算法

```python
def allocate_images(round_images: List[Image], audio_duration: float) -> Dict:
    """
    根据音频时长智能分配图片数量和切换间隔
    """
    image_count = len(round_images)

    if image_count == 1:
        return {
            "type": "static",
            "interval": 0,
            "images": round_images
        }

    # 计算合理的切换间隔（每张图至少显示5秒）
    interval = max(5.0, audio_duration / image_count)

    return {
        "type": "dissolve",
        "interval": interval,
        "images": round_images
    }
```

### 3. 字数验证

```python
def validate_copywriting(copywriting: Dict) -> bool:
    """
    验证文案字数是否符合规范
    """
    h1_length = len(copywriting['h1'])
    h2_length = len(copywriting['h2'])
    body_length = len(copywriting['body'])

    return (
        3 <= h1_length <= 12 and
        5 <= h2_length <= 17 and
        10 <= body_length <= 24
    )
```

### 4. 错误处理

```python
# 当LLM返回的文案超过字数限制时，自动截断
def truncate_text(text: str, max_length: int) -> str:
    if len(text) <= max_length:
        return text
    return text[:max_length - 1] + '…'
```

---

## 测试用例

### 测试场景 1：单轮次

**输入**：
- Round 0: 30秒音频 + 3张图片（美食主题）

**期望输出**：
- 1个Episode
- template_id: "food"
- 图片切换间隔: 10秒
- 文案符合字数限制

### 测试场景 2：多轮次混合

**输入**：
- Round 0: 美食（3张图）
- Round 1: 工作（1张图）
- Round 2: 运动（5张图）

**期望输出**：
- 3个Episodes
- 正确的模板匹配
- 图片数量 = 1/1/5
- Round 1 为静态图片（type: "static"）

### 测试场景 3：字数边界测试

**输入**：
- LLM 返回 h1: "这是一个超级超级长的标题"（13字）

**期望输出**：
- 自动截断为："这是一个超级超级长的标…"（12字）

---

## 部署检查清单

### 前端
- [ ] 多轮次状态管理实现
- [ ] localStorage 缓存机制
- [ ] 图片轮播组件（溶解转场）
- [ ] 正文显示区域（所有模板）
- [ ] 错误处理和重试机制
- [ ] 加载状态提示
- [ ] 网络异常处理

### 后端
- [ ] 接口A：ASR + OCR 处理
- [ ] 接口B：LLM 决策逻辑
- [ ] 文案字数验证和截断
- [ ] 图片分配算法
- [ ] 音频时长计算
- [ ] 错误码完整覆盖
- [ ] API 性能测试（响应时间 < 3秒）
- [ ] LLM Token 用量监控

---

## 附录：前后端对接自检表

| 检查项 | 前端 | 后端 | 状态 |
|--------|------|------|------|
| session_id 格式统一（UUID v4） | ✓ | ✓ | ⬜ |
| 音频格式支持（mp3/wav/m4a） | ✓ | ✓ | ⬜ |
| 图片格式支持（jpg/png/webp） | ✓ | ✓ | ⬜ |
| 文案字数验证 | ✓ | ✓ | ⬜ |
| 图片URL可访问性 | ✓ | ✓ | ⬜ |
| 音频URL可访问性 | ✓ | ✓ | ⬜ |
| 错误码统一 | ✓ | ✓ | ⬜ |
| CORS 跨域配置 | - | ✓ | ⬜ |
| 文件上传大小限制（音频10MB，图片5MB） | ✓ | ✓ | ⬜ |

---

**🎉 文档版本**：v1.0
**📅 更新日期**：2026-02-08
**👨‍💻 负责人**：前后端对接小组
