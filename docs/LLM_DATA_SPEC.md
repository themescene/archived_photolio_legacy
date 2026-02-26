# LLM 数据规范设计文档

## 概述

本文档定义了 LLM 后端生成的数据规范，用于指导前端动态海报的视觉编排。LLM 作为"导演"，不仅生成文字内容，还提供视觉指令和转场信息。

---

## 1. 设计理念：场景驱动（Scene-Driven）

### 核心思想
- **智能视觉编排**：LLM 根据语音内容和情绪，智能选择模板和排版
- **非对称布局**：摒弃全屏遮罩，采用动态海报式排版
- **情感联动**：模板选择与用户情绪、话题深度关联

### 7 个视觉世界

| 模板 ID | 场景名称 | 视觉风格 | 字体特点 | 适用话题 |
|---------|----------|----------|----------|----------|
| `food` | 烟火食记 | 中国风/治愈系 | 手写感楷书 | 美食、家庭、温暖时光 |
| `work` | 生存报告 | 社畜风/现代杂志 | 粗体黑体 | 工作、职场、奋斗 |
| `sports` | 多巴胺 | 运动风/潮流 | 倾斜斜体 | 运动、激情、能量爆发 |
| `entertainment` | 派对时光 | 娱乐风/炫彩 | 圆润字体 | 娱乐、聚会、欢乐 |
| `hobby` | 兴趣万花筒 | 创意风/艺术 | 优雅字体 | 爱好、创作、个人时光 |
| `reflection` | 独白时刻 | 极简风/感性 | 宋体/留白 | 感想、感慨、深度思考 |
| `pixel_surf` | 互联网冲浪 | 像素风/赛博 | 8-bit 字体 | 科技、网络、数字生活 |

---

## 2. JSON 数据结构规范

### 2.1 完整数据格式

```json
{
  "project_meta": {
    "theme": "nostalgic_winter",
    "bgm_style": "lo-fi",
    "total_duration": 180,
    "creation_date": "2024-01-15"
  },
  "summary_title": "我的2024冬日回忆录",
  "audio_url": "blob:http://...",
  "scenes": [
    {
      "scene_id": "scene_001",
      "template_id": "food",
      "timestamp": [0, 15],
      "transition": {
        "type": "fade",
        "duration": 0.8
      },
      "layout_config": {
        "image_position": "left",
        "image_size": "60%",
        "text_align": "center",
        "primary_color": "#d4a574",
        "mood": "warm"
      },
      "content": {
        "h1": "与家人的晚餐",
        "h3": "在温暖的灯光下，我们分享了一年的故事。",
        "image_index": 0
      },
      "animations": {
        "image": "slow_zoom",
        "text": "fade_in_up"
      }
    },
    {
      "scene_id": "scene_002",
      "template_id": "work",
      "timestamp": [15, 30],
      "transition": {
        "type": "push",
        "duration": 0.6,
        "direction": "left"
      },
      "layout_config": {
        "image_position": "background_clip",
        "text_align": "left",
        "primary_color": "#ff0033",
        "mood": "intense"
      },
      "content": {
        "h1": "深夜的代码",
        "h3": "与月色交换了疲惫，换来了成长。",
        "image_index": 1
      },
      "animations": {
        "image": "static",
        "text": "glitch_in"
      }
    },
    {
      "scene_id": "scene_003",
      "template_id": "reflection",
      "timestamp": [30, 50],
      "transition": {
        "type": "crossfade",
        "duration": 1.2
      },
      "layout_config": {
        "image_position": "mini_decoration",
        "text_align": "center",
        "primary_color": "#a78bfa",
        "mood": "calm"
      },
      "content": {
        "h1": "时光的馈赠",
        "h3": "每一次跌倒，都是为了更好地站起。",
        "image_index": 2
      },
      "animations": {
        "image": "gentle_float",
        "text": "slow_fade_in"
      }
    }
  ]
}
```

### 2.2 字段说明

#### project_meta（项目元数据）
- `theme`: 整体主题风格（如 nostalgic_winter, energetic_summer）
- `bgm_style`: 推荐的背景音乐风格
- `total_duration`: 总时长（秒）
- `creation_date`: 创建日期

#### scenes（场景数组）
每个场景对象包含：

**基础信息**
- `scene_id`: 场景唯一标识
- `template_id`: 模板类型（必须是 7 种之一）
- `timestamp`: [开始时间, 结束时间]（秒）

**转场配置**
- `transition.type`: 转场类型
  - `fade`: 淡入淡出（温和）
  - `crossfade`: 交叉淡化（梦幻）
  - `push`: 推镜（有力）
  - `slide`: 滑动（流畅）
  - `glitch`: 故障艺术（赛博）
  - `zoom`: 缩放（聚焦）
- `transition.duration`: 转场时长（秒）
- `transition.direction`: 方向（可选：left, right, up, down）

**布局配置**
- `layout_config.image_position`: 图片位置
  - `left`: 左侧（占 60%）
  - `right`: 右侧（占 60%）
  - `background`: 背景（暗化）
  - `background_clip`: 背景剪裁（非对称）
  - `mini_decoration`: 极小装饰（圆形，角落）
- `layout_config.image_size`: 图片占比（如 "60%", "40%"）
- `layout_config.text_align`: 文字对齐（left, center, right）
- `layout_config.primary_color`: 主题色（十六进制）
- `layout_config.mood`: 情绪标签（warm, intense, calm, energetic, nostalgic）

**内容**
- `content.h1`: 主标题（**8字以内**，诗意精炼）
- `content.h3`: 副标题（**30字以内**，补充描述）
- `content.image_index`: 对应用户上传的图片索引（0-4）

**动画**（可选）
- `animations.image`: 图片动画（slow_zoom, ken_burns, static, gentle_float）
- `animations.text`: 文字动画（fade_in_up, glitch_in, slow_fade_in, bounce_in）

---

## 3. LLM Prompt 策略建议

### 3.1 System Prompt 核心

```
你是一位专业的视觉故事导演。你的任务是将用户的语音和图片转化为一部情感丰富的视觉短片。

核心规则：
1. 情绪感知优先：根据语音的情绪和语速选择模板
   - 缓慢、叹气 → reflection（独白时刻）
   - 快速、激动 → sports（多巴胺）
   - 平和、叙事 → food（烟火食记）
   - 抱怨、压力 → work（生存报告）
   - 科技、网络话题 → pixel_surf（互联网冲浪）

2. 文字精炼原则：
   - h1 严格限制在 8 字以内
   - 使用诗意表达，避免大白话
   - 例：
     - ❌ "今天加班到很晚，很累"
     - ✅ "与月色交换了疲惫"

3. 视觉协调：
   - 分析图片主体位置，智能决定 image_position
   - 图片主体在右 → image_position: "left", text_align: "right"
   - 图片主体在左 → image_position: "right", text_align: "left"

4. 转场节奏：
   - 情绪转折大：使用 crossfade（1.2秒）
   - 话题跳跃快：使用 push/slide（0.6秒）
   - 同类话题：使用 fade（0.8秒）

5. 时间分配：
   - 每个场景 10-20 秒
   - 重要场景可延长至 30 秒
   - 转场时间计入下一场景
```

### 3.2 用户输入处理

**输入数据**
```json
{
  "audio_transcription": "语音转文字的完整内容",
  "audio_duration": 180,
  "audio_emotion_analysis": {
    "segments": [
      {"start": 0, "end": 15, "emotion": "happy", "speed": "normal"},
      {"start": 15, "end": 30, "emotion": "tired", "speed": "slow"}
    ]
  },
  "images": [
    {
      "index": 0,
      "image_analysis": {
        "main_subject": "food",
        "subject_position": "center",
        "dominant_color": "#d4a574",
        "mood": "warm"
      }
    }
  ]
}
```

### 3.3 LLM 输出示例

针对输入："今天和家人吃了顿火锅，很开心。晚上又加班到很晚，有点累。但想想这一年的成长，还是很值得的。"

**LLM 应输出：**
```json
{
  "project_meta": {
    "theme": "life_balance",
    "bgm_style": "warm_acoustic",
    "total_duration": 45
  },
  "summary_title": "冬日的温度与坚持",
  "audio_url": "{{AUDIO_BLOB_URL}}",
  "scenes": [
    {
      "scene_id": "scene_001",
      "template_id": "food",
      "timestamp": [0, 15],
      "transition": {"type": "fade", "duration": 0.8},
      "layout_config": {
        "image_position": "left",
        "image_size": "60%",
        "text_align": "center",
        "primary_color": "#d4a574",
        "mood": "warm"
      },
      "content": {
        "h1": "烟火人间",
        "h3": "热腾腾的火锅，是家人间最温暖的连接。",
        "image_index": 0
      },
      "animations": {"image": "slow_zoom", "text": "fade_in_up"}
    },
    {
      "scene_id": "scene_002",
      "template_id": "work",
      "timestamp": [15, 30],
      "transition": {"type": "push", "duration": 0.6, "direction": "left"},
      "layout_config": {
        "image_position": "background_clip",
        "text_align": "left",
        "primary_color": "#ff0033",
        "mood": "intense"
      },
      "content": {
        "h1": "深夜的勋章",
        "h3": "与月色交换了疲惫，换来了明天的底气。",
        "image_index": 1
      },
      "animations": {"image": "static", "text": "glitch_in"}
    },
    {
      "scene_id": "scene_003",
      "template_id": "reflection",
      "timestamp": [30, 45],
      "transition": {"type": "crossfade", "duration": 1.2},
      "layout_config": {
        "image_position": "mini_decoration",
        "text_align": "center",
        "primary_color": "#a78bfa",
        "mood": "calm"
      },
      "content": {
        "h1": "值得二字",
        "h3": "成长的路上，每一份付出都有回响。",
        "image_index": 2
      },
      "animations": {"image": "gentle_float", "text": "slow_fade_in"}
    }
  ]
}
```

---

## 4. 设计整体性元素

### 4.1 全局视觉锚点（待实现）

**统一装饰元素**
- 屏幕角落的音频波纹可视化
- 当前日期/时间标签
- 场景计数器（1/7）

**实现建议**：
```vue
<!-- 在 PlayView.vue 中添加 -->
<div class="global-decorations">
  <div class="audio-visualizer"></div>
  <div class="date-label">{{ currentDate }}</div>
  <div class="scene-counter">{{ currentSceneIndex + 1 }}/{{ totalScenes }}</div>
</div>
```

### 4.2 色彩联觉（智能配色）

**后端提取图片主色调**
```python
from PIL import Image
import colorthief

def extract_dominant_color(image_path):
    color_thief = ColorThief(image_path)
    dominant_color = color_thief.get_color(quality=1)
    return f"#{dominant_color[0]:02x}{dominant_color[1]:02x}{dominant_color[2]:02x}"
```

**在 scene 中传递**
```json
"layout_config": {
  "primary_color": "#d4a574",  // 从图片提取
  "secondary_color": "#8b4513"  // 互补色
}
```

### 4.3 转场动力学

**音频断句检测（Python 后端）**
```python
import librosa

def detect_audio_breaks(audio_path):
    y, sr = librosa.load(audio_path)
    # 检测静音片段
    intervals = librosa.effects.split(y, top_db=30)
    # 返回转场时间点
    return [interval[1]/sr for interval in intervals]
```

---

## 5. 前端对接指南

### 5.1 接收数据

```typescript
// src/types/index.ts 已更新
export interface SceneData {
  scene_id: string
  template_id: TemplateType
  timestamp: [number, number]
  transition: TransitionConfig
  layout_config: LayoutConfig
  content: {
    h1: string
    h3: string
    image_index: number
  }
  animations?: AnimationConfig
}

export interface AnnualReportData {
  project_meta: ProjectMeta
  summary_title: string
  audio_url: string
  scenes: SceneData[]
}
```

### 5.2 转场实现（待优化）

```vue
<!-- PlayView.vue 中的转场 -->
<Transition :name="currentTransition" mode="out-in">
  <component :is="currentTemplateComponent" .../>
</Transition>

<script>
const currentTransition = computed(() => {
  const scene = currentScene.value
  return scene?.transition?.type || 'fade'
})
</script>

<style>
/* 不同转场效果 */
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.8s ease;
}

.push-enter-active {
  animation: pushIn 0.6s ease;
}

.glitch-enter-active {
  animation: glitchIn 0.4s steps(10);
}
</style>
```

---

## 6. Python 后端 API 设计建议

### 6.1 API 端点

```python
# POST /api/process-memory
{
  "audio_file": "base64_encoded_audio",
  "images": ["base64_encoded_image_1", "base64_encoded_image_2", ...],
  "user_preferences": {
    "style": "auto",  // auto | nostalgic | energetic | calm
    "duration_per_scene": "auto"  // auto | short | medium | long
  }
}

# Response
{
  "status": "success",
  "data": {
    // 完整的 AnnualReportData JSON
  }
}
```

### 6.2 处理流程

```python
async def process_memory_report(audio, images, preferences):
    # 1. 语音转文字
    transcription = await speech_to_text(audio)

    # 2. 情绪分析
    emotion_analysis = await analyze_emotion(audio)

    # 3. 图片分析
    image_analyses = [analyze_image(img) for img in images]

    # 4. LLM 生成场景
    llm_prompt = construct_director_prompt(
        transcription,
        emotion_analysis,
        image_analyses,
        preferences
    )
    scenes = await llm_generate_scenes(llm_prompt)

    # 5. 返回完整数据
    return {
        "project_meta": {...},
        "summary_title": scenes['title'],
        "scenes": scenes['scenes']
    }
```

---

## 7. 模板选择决策树

```
用户语音输入
    │
    ├─ 情绪分析
    │   ├─ 快乐/激动 → entertainment / sports
    │   ├─ 平静/温暖 → food / hobby
    │   ├─ 疲惫/压力 → work
    │   └─ 沉思/感慨 → reflection
    │
    ├─ 话题识别
    │   ├─ 美食/家庭 → food
    │   ├─ 工作/职场 → work
    │   ├─ 运动/激情 → sports
    │   ├─ 娱乐/聚会 → entertainment
    │   ├─ 爱好/创作 → hobby
    │   ├─ 科技/网络 → pixel_surf
    │   └─ 深度思考 → reflection
    │
    └─ 语速分析
        ├─ 快速 → sports / entertainment
        ├─ 正常 → food / work / hobby
        └─ 缓慢 → reflection
```

---

## 8. 最佳实践

### 8.1 文字润色示例

| 原始输入 | LLM 润色 |
|---------|----------|
| "今天加班到很晚" | "与月色交换了疲惫" |
| "和朋友吃了火锅" | "烟火人间的温度" |
| "跑了5公里" | "五公里的自由" |
| "写了一天代码" | "代码与梦想的对话" |
| "很想念家人" | "思念是归途的灯" |

### 8.2 场景时长建议

- **快节奏话题**（sports, entertainment）：10-15 秒
- **叙事性话题**（food, work）：15-20 秒
- **深度思考**（reflection）：20-30 秒

### 8.3 图片分配原则

- 每张图片至少出现 1 次
- 重要图片可重复使用（不同模板）
- 图片顺序可打乱，按情感匹配

---

## 9. 未来扩展

### 9.1 高级功能
- **智能配乐**：根据 mood 自动生成 BGM
- **语音合成**：为文字配音
- **多语言支持**：国际化模板

### 9.2 更多模板
- `travel`：旅行风/地图元素
- `reading`：阅读风/书页翻转
- `photography`：摄影风/胶片质感

---

## 10. 联系与反馈

如有问题或建议，请参考：
- 前端代码：`src/views/PlayView.vue`
- 模板库：`src/components/templates/`
- 类型定义：`src/types/index.ts`

**最后更新日期**：2024-01-15
