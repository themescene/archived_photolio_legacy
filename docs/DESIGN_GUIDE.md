# 年度回忆视觉设计指南

## 📋 改进总结

### ✅ 已完成的改进

#### 1. 按钮样式统一
- ✅ 修改了 PlayView 的"开启回忆之旅"按钮，使其与 UploadView 风格一致
- 样式特点：半透明灰色背景、圆角设计、悬浮效果

#### 2. 全屏遮罩优化
- ✅ **摒弃全屏彩色遮罩**，改为动态海报式的非对称布局
- ✅ 大幅降低遮罩透明度（从 0.6-0.7 降至 0.25-0.35）
- ✅ 图片更清晰可见，文字通过局部渐变阴影保持可读性

#### 3. 模板设计全面升级（5个现有模板）

##### 🍜 **FoodCard - 烟火食记**（中国风/治愈系）
- **布局**：非对称布局，图片占左侧 60%，文字占右侧 40%
- **字体**：Ma Shan Zheng（手写感楷书）
- **设计元素**：
  - 宣纸底纹（paper-texture）
  - 金色分割线
  - 红色印章装饰（"食"字）
  - 温暖的米黄色背景
- **动画**：慢速缩放（slowZoom）、温柔弹跳（gentleBounce）

##### 💼 **WorkCard - 生存报告**（社畜风/现代杂志）
- **布局**：图片剪裁为非对称多边形背景，文字区域底部浮层
- **字体**：Anton、Bebas Neue、Roboto Condensed（粗体黑体）
- **设计元素**：
  - 条形码装饰
  - 年份大字水印
  - 红色主题色（#ff0033）
  - 高对比度黑白红配色
  - 杂志期刊号（#ISSUE 001）
- **动画**：无，强调静态冲击力

##### ⚡ **SportsCard - 多巴胺**（运动风/潮流）
- **布局**：中心对齐，大面积文字作为视觉焦点
- **字体**：Oswald、Bebas Neue（倾斜斜体）
- **设计元素**：
  - 荧光色块（绿、粉、蓝）
  - 动态线条扫描
  - 大字背景（"ENERGY"）
  - 渐变色彩条
  - 霓虹光晕效果
- **动画**：色彩变换、荧光脉冲、线条扫描

##### 🎉 **EntertainmentCard - 派对时光**（娱乐风）
- **改进**：降低遮罩透明度至 0.3-0.35
- **保留**：浮动形状装饰、旋转图标、粉紫渐变

##### 🎨 **HobbyCard - 兴趣万花筒**（创意风）
- **改进**：降低遮罩透明度至 0.25-0.3
- **保留**：粒子动画、摇摆图标、蓝紫渐变

#### 4. 新增模板（2个）

##### 💭 **ReflectionCard - 独白时刻**（感想/感慨）
- **布局**：极简留白设计，图片极小化为装饰（圆形，右上角）
- **字体**：Noto Serif SC（宋体，轻量）
- **设计元素**：
  - 呼吸感的背景渐变
  - 大引号装饰（"）
  - 大量留白空间
  - 灰色调色彩
  - 签名线（—）
- **动画**：温柔浮动、缓慢淡入（3秒）
- **适用场景**：深度思考、情感抒发、人生感悟

##### 💾 **PixelSurfCard - 互联网冲浪**（像素风）
- **布局**：复古窗口 UI 设计，图片像素化处理
- **字体**：Press Start 2P、VT323（8-bit 字体）
- **设计元素**：
  - 扫描线效果（scanlines）
  - CRT 屏幕效果
  - 弹窗 UI（MEMORY.exe）
  - 进度条动画
  - 装饰性弹窗（"You've got memories!"）
  - 绿色霓虹光晕（#00ff00）
- **动画**：故障艺术（glitch）、闪烁、进度条滚动
- **适用场景**：科技话题、网络生活、赛博回忆

#### 5. TypeScript 类型系统更新
- ✅ 更新 `TemplateType` 类型定义，新增 `reflection` 和 `pixel_surf`
- ✅ 更新 PlayView 组件映射，支持所有 7 个模板

#### 6. LLM 数据规范文档
- ✅ 创建 `LLM_DATA_SPEC.md`，详细定义：
  - JSON 数据结构规范
  - 7 个模板的使用场景
  - LLM Prompt 策略
  - 转场设计规范
  - Python 后端 API 建议

---

## 🎨 设计理念

### 非对称布局的优势
1. **避免视觉疲劳**：打破全屏遮罩的单调感
2. **突出图片质量**：让用户的照片成为主角
3. **Editorial Design**：杂志式排版，更具专业感
4. **动态海报感**：类似 B 站、网易云的年度总结

### 模板差异化策略
每个模板都是独立的"视觉世界"：
- **不同的字体家族**：从手写感到像素风
- **不同的色彩倾向**：从温暖米黄到霓虹荧光
- **不同的动效节奏**：从缓慢呼吸到快速闪烁
- **不同的布局逻辑**：从左右分割到极简留白

---

## 📊 模板使用决策矩阵

| 用户话题 | 情绪 | 语速 | 推荐模板 |
|---------|------|------|---------|
| 美食、家庭 | 温暖 | 慢-中 | `food` |
| 工作、职场 | 压力、疲惫 | 中-快 | `work` |
| 运动、激情 | 兴奋、激动 | 快 | `sports` |
| 娱乐、聚会 | 快乐 | 中-快 | `entertainment` |
| 爱好、创作 | 平静、专注 | 慢-中 | `hobby` |
| 深度思考 | 沉思、感慨 | 慢 | `reflection` |
| 科技、网络 | 理性、新奇 | 中 | `pixel_surf` |

---

## 🔧 技术实现细节

### 字体加载
所有模板使用 Google Fonts CDN：
```css
@import url('https://fonts.googleapis.com/css2?family=...');
```

支持的字体系列：
- **中文**：Ma Shan Zheng, Noto Serif SC, ZCOOL QingKe HuangYou
- **英文**：Anton, Bebas Neue, Roboto Condensed, Oswald, Press Start 2P, VT323

### 响应式设计
所有模板均支持移动端适配：
- 768px 以下自动调整布局
- 字体大小缩放
- 装饰元素简化或隐藏

### 动画性能优化
- 使用 CSS `transform` 和 `opacity`（GPU 加速）
- 避免使用 `width`、`height` 等触发重排的属性
- 使用 `will-change` 提前优化

---

## 🚀 使用指南

### 前端开发者

#### 1. 添加新模板
```bash
# 1. 创建模板组件
src/components/templates/YourCard.vue

# 2. 更新类型定义
src/types/index.ts
export type TemplateType = '...' | 'your_template'

# 3. 在 PlayView 中注册
src/views/PlayView.vue
import YourCard from '@/components/templates/YourCard.vue'
const templateComponents = { ..., your_template: YourCard }
```

#### 2. 修改模板样式
每个模板是独立的 `.vue` 文件，包含：
- `<script setup>`: 接收 props（h1, h3, imageUrl）
- `<template>`: HTML 结构
- `<style scoped>`: 模板专属样式

#### 3. 测试模板
在 `src/stores/report.ts` 的 `mockGenerateReport()` 中添加测试数据：
```typescript
pages: [
  {
    template_type: 'your_template',
    start_time: 0,
    h1: '测试标题',
    h3: '测试副标题',
    image_index: 0
  }
]
```

### 后端开发者

#### 1. 遵循 JSON 规范
参考 `LLM_DATA_SPEC.md` 第 2 节，返回标准格式：
```json
{
  "summary_title": "...",
  "audio_url": "blob:...",
  "pages": [...]
}
```

#### 2. 模板选择逻辑
参考 `LLM_DATA_SPEC.md` 第 7 节的决策树

#### 3. API 对接
前端期望的 API 端点：
```
POST /api/process-report
Content-Type: multipart/form-data

Request:
- audio: File
- images[]: File[]

Response:
- status: "success" | "error"
- data: AnnualReportData
```

---

## 📝 文字润色建议

### LLM 应遵循的原则
1. **简洁诗意**：8 字以内，避免口语化
2. **意象丰富**：使用比喻、联想
3. **情感共鸣**：抓住核心情绪

### 示例对照

| ❌ 避免（大白话） | ✅ 推荐（诗意化） |
|----------------|----------------|
| 今天加班很累 | 与月色交换疲惫 |
| 和朋友吃火锅 | 烟火人间的温度 |
| 跑步很爽 | 五公里的自由 |
| 写代码到深夜 | 代码与梦想的对话 |
| 想念家人 | 思念是归途的灯 |
| 周末很无聊 | 时光的留白 |

---

## 🎬 转场设计建议

### 转场类型与适用场景

| 转场类型 | 时长 | 适用场景 |
|---------|------|---------|
| `fade` | 0.8s | 同类话题、平和过渡 |
| `crossfade` | 1.2s | 情绪转折、梦幻切换 |
| `push` | 0.6s | 快速跳转、有力切换 |
| `slide` | 0.8s | 流畅滑动、叙事连贯 |
| `glitch` | 0.4s | 赛博风格、话题突变 |
| `zoom` | 1.0s | 聚焦特写、强调重点 |

### 转场组合建议
```
food → work: push (对比强烈)
work → reflection: crossfade (缓解压力)
sports → entertainment: slide (情绪延续)
hobby → pixel_surf: glitch (风格跳跃)
```

---

## 🌈 配色系统

### 各模板主题色

| 模板 | 主色 | 辅助色 | 情绪 |
|------|------|--------|------|
| food | `#8b4513` 棕色 | `#d4a574` 金色 | 温暖 |
| work | `#ff0033` 红色 | `#000000` 黑色 | 紧张 |
| sports | `#00ff87` 荧光绿 | `#ff00ff` 粉色 | 活力 |
| entertainment | `#ec4899` 粉色 | `#a855f7` 紫色 | 欢乐 |
| hobby | `#6366f1` 蓝色 | `#8b5cf6` 紫色 | 创意 |
| reflection | `#374151` 深灰 | `#a78bfa` 淡紫 | 沉思 |
| pixel_surf | `#00ff00` 霓虹绿 | `#001a33` 深蓝 | 科技 |

---

## 🔮 未来扩展

### 计划中的功能
- [ ] 智能配色：从图片提取主色调
- [ ] 转场动力学：根据音频断句自动转场
- [ ] 全局装饰元素：音频波形可视化
- [ ] 更多模板：旅行风、阅读风、摄影风
- [ ] 多语言支持：国际化模板

### 性能优化方向
- [ ] 模板懒加载
- [ ] 图片预加载策略
- [ ] 转场动画 GPU 优化
- [ ] 字体子集化

---

## 📞 联系与支持

- **技术文档**：`LLM_DATA_SPEC.md`
- **模板代码**：`src/components/templates/`
- **类型定义**：`src/types/index.ts`
- **示例参考**：`F:\xiedao\vue\demo\examples\`（B站、网易云案例）

---

**🎉 恭喜！你的项目现在拥有了 7 个风格迥异的视觉模板，准备好创造令人惊叹的年度回忆了！**

> 记住：好的设计不是添加更多元素，而是让每个元素都有存在的理由。——Less is More
