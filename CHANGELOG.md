# 更新日志

## 2025-02-07 - 加载流程优化

### 主要改动

1. **优化用户体验流程**
   - 点击"生成我的年度故事"后立即跳转到 PlayView 封面页
   - 不再在 UploadView 等待处理完成

2. **PlayView 加载状态**
   - 封面页显示加载状态："正在整理回忆中..."
   - 后台调用 Dify API 处理数据（当前为模拟数据）
   - 处理完成后按钮变为"开启回忆之旅"
   - 加载期间按钮禁用，防止误点击

3. **视觉效果**
   - 封面页背景自动轮播用户上传的图片（每 5 秒切换）
   - 加载按钮带有脉冲动画和旋转图标
   - 所有模板图片使用 `cover` 模式，确保填充满背景

### 修改的文件

- [src/views/UploadView.vue](src/views/UploadView.vue) - 移除等待逻辑，立即跳转
- [src/views/PlayView.vue](src/views/PlayView.vue) - 添加加载状态处理和显示

### 技术细节

**UploadView.vue**
```typescript
// 提交后立即跳转，不等待处理
const handleSubmit = () => {
  // 验证...
  router.push('/play')
}
```

**PlayView.vue**
```typescript
onMounted(async () => {
  // 检查是否有上传的文件
  if (!reportStore.audioFile || reportStore.imageFiles.length === 0) {
    router.push('/')
    return
  }

  // 如果还没有处理数据，则开始处理
  if (!reportStore.reportData && !reportStore.isProcessing) {
    try {
      await reportStore.processUploadedData()
    } catch (error) {
      alert(error instanceof Error ? error.message : '处理失败，请重试')
      router.push('/')
    }
  }
})
```

### 下一步

- 集成真实的 Dify API
- 优化错误处理和重试机制
- 添加更详细的加载进度提示
