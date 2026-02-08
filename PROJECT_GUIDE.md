# 年度回忆录 - 项目指南

这是一个基于 Vue 3 + TypeScript 的年度总结网页应用原型，用户可以上传音频和图片，由 AI 生成专属的年度故事。

## 功能特性

1. **音频上传** - 支持 30 秒到 5 分钟的音频文件
2. **图片上传** - 上传 3-5 张照片
3. **AI 处理** - 通过 Dify 调用多模态大模型分析音频和图片
4. **动态展示** - 类似 B 站年度总结的动画效果
5. **音频同步** - 播放音频时自动切换对应的页面板块

## 项目结构

```
src/
├── assets/           # 静态资源
├── components/
│   └── templates/    # 5 个主题模板组件
│       ├── FoodCard.vue         # 美食主题
│       ├── WorkCard.vue         # 工作主题
│       ├── EntertainmentCard.vue # 娱乐主题
│       ├── SportsCard.vue       # 运动主题
│       └── HobbyCard.vue        # 兴趣爱好主题
├── stores/
│   └── report.ts     # Pinia store，管理上传数据和生成结果
├── types/
│   └── index.ts      # TypeScript 类型定义
├── views/
│   ├── UploadView.vue # 上传页面
│   └── PlayView.vue   # 播放页面
└── router/
    └── index.ts      # 路由配置
```

## 运行项目

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build
```

## 当前状态

### ✅ 已完成

- 完整的前端界面（上传页面 + 播放页面）
- 5 个主题模板，每个都有独特的视觉风格
- 音频同步播放和页面切换
- 图片预览和文件验证
- 响应式设计，支持移动端和桌面端
- 模拟数据处理流程

### 🚧 待集成

- **Dify API 集成**：需要将模拟的 `processUploadedData` 替换为真实的 Dify API 调用

## 集成 Dify API

### 位置

需要修改的文件：`src/stores/report.ts`

找到 `processUploadedData` 函数（第 46 行左右）：

```typescript
// 模拟处理函数（之后会替换成真实的 Dify API 调用）
const processUploadedData = async () => {
  // ... 这里是模拟代码
}
```

### Dify API 预期的数据格式

**输入（发送给 Dify）：**

```typescript
{
  audioFile: File,      // 音频文件
  imageFiles: File[]    // 图片文件数组（3-5 张）
}
```

**输出（从 Dify 接收）：**

```json
{
  "summary_title": "2025年的北京生活记录",
  "audio_url": "blob:http://...",
  "pages": [
    {
      "template_type": "food",
      "start_time": 0,
      "h1": "沙县美食",
      "h3": "今天吃了沙县小吃的鸭腿饭，还是那个味道几十年没有变化",
      "image_index": 0
    },
    {
      "template_type": "work",
      "start_time": 20,
      "h1": "黑眼圈是勋章",
      "h3": "虽然忙到长痘，但项目上线了，很值",
      "image_index": 1
    }
  ]
}
```

### 字段说明

- `template_type`: 模板类型，可选值为 `'food' | 'work' | 'entertainment' | 'sports' | 'hobby'`
- `start_time`: 音频播放到第几秒时显示这个页面
- `h1`: 主标题（建议 6 字以内）
- `h3`: 副标题（建议 30 字以内）
- `image_index`: 使用用户上传的第几张图片（从 0 开始计数）

### 集成示例

```typescript
const processUploadedData = async () => {
  if (!audioFile.value || imageFiles.value.length === 0) {
    throw new Error('请先上传音频和图片')
  }

  isProcessing.value = true

  try {
    // 1. 准备 FormData
    const formData = new FormData()
    formData.append('audio', audioFile.value)
    imageFiles.value.forEach((file, index) => {
      formData.append(`image_${index}`, file)
    })

    // 2. 调用 Dify API
    const response = await fetch('YOUR_DIFY_API_ENDPOINT', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer YOUR_API_KEY'
      },
      body: formData
    })

    const data = await response.json()

    // 3. 处理返回的数据
    reportData.value = {
      summary_title: data.summary_title,
      audio_url: URL.createObjectURL(audioFile.value),  // 音频仍使用本地
      pages: data.pages
    }

    isProcessing.value = false
    return reportData.value
  } catch (error) {
    isProcessing.value = false
    throw error
  }
}
```

## 设计亮点

### 视觉风格

每个主题模板都有独特的视觉设计：

- **美食（Food）** - 暖色调渐变，跳动的表情图标
- **工作（Work）** - 专业蓝色调，分割线设计
- **娱乐（Entertainment）** - 粉紫渐变，浮动气泡动画
- **运动（Sports）** - 橙黄渐变，动态线条效果
- **兴趣爱好（Hobby）** - 紫色调，粒子浮动效果

### 动画效果

- 封面页淡入淡出
- 页面切换时的滑动过渡
- 音频播放时的进度条
- 各模板独特的动画（跳动、旋转、浮动等）

## 下一步工作

1. **集成 Dify API** - 替换模拟数据处理为真实 API 调用
2. **优化模板** - 根据实际内容调整字体大小和布局
3. **添加分享功能** - 播放结束后可以分享或下载
4. **错误处理** - 完善 API 调用失败的处理逻辑
5. **性能优化** - 大图片压缩，音频预加载等

## 注意事项

- 音频和图片都缓存在浏览器本地（使用 `blob:` URL），刷新页面后会丢失
- 当前没有数据持久化，不需要后端数据库
- 建议在真实 API 集成前先用模拟数据测试完整流程
- 确保 Dify 返回的 `start_time` 准确，否则页面切换时机会不对

## 技术栈

- Vue 3 (Composition API)
- TypeScript
- Pinia (状态管理)
- Vue Router
- Vite
