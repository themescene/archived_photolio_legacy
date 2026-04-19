# 项目记忆

## 项目基本情况
- 前端：`f:/xiedao/vue/demo/annualreport`（Vue 3 + Vite + Pinia + TypeScript）
- 后端：`f:/xiedao/vue/demo/arbackend`（Python Flask）
- 主题：亮/暗色切换，主题类 `is-dark`/`is-light` 挂载在 UploadView 根节点 `.upload-page-root`，**不在 `<html>`/`<body>`**

## CSS 作用域关键规则（重要！）

**子组件若需响应父组件 DOM 上的 `.is-dark`/`.is-light` 类，必须用非 scoped `<style>`。**

原因：Vue scoped 把 `.circle-btn` 编译成 `.circle-btn[data-v-子组件id]`，但 `.is-dark` 在父组件节点上带的是 `data-v-父组件id`，两者 data-v 不同，祖先选择器 `.is-dark .circle-btn[data-v-child]` 无法匹配。

- `UploadView.css` → scoped 引入（`<style scoped>@import`），适用于 UploadView 自身元素
- `src/styles/auth/login.css` → 非 scoped 引入（`<style>@import`），AuthControl 子组件用，依赖 UploadView 根节点的主题祖先类

弹窗/遮罩类元素无法靠继承获得主题祖先，改用同级选择器 + `:class` 绑定：
```html
<div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
```
```css
.auth-panel.is-dark  { ... }
.auth-panel.is-light { ... }
```

## 组件拆分经验

**程序化打开子组件面板**：
```ts
// 子组件
defineExpose({ openPanel })
// 父组件
authControlRef.value?.openPanel()
```

**Notification 遮罩**：fixed 定位遮罩不依赖主题祖先类，可用 scoped CSS，props 传 boolean 控制显示。

**注意：`.circle-btn` 已在 `login.css` 全局定义**，其他组件（Buttons.vue 等）无需重复声明，直接使用即可。

## iOS Safari 卡顿问题
- [iOS 卡顿根因与修复](project_ios_performance.md) — PlayView onMounted 同步 startPlay 导致 iOS 冻结，已多次回归，修复方案见文件

## 已完成的架构拆分（全部在 `src/components/globals/`）
- auth 逻辑 → `src/components/auth/AuthControl.vue`（auth/login.css 非 scoped）
- 标题+打字机 → `globals/PageHeader.vue`（styles/globals/header.css 非 scoped）
- 导航栏(返回+亮暗) → `globals/Buttons.vue`（styles/globals/buttons.css 非 scoped）
- 新建片语卡片 → `globals/NewPianyuCard.vue`（同上 buttons.css）
- 图片上传区 → `globals/UploadDropzone.vue`（同上 buttons.css，内含 file input ref）
- loading 遮罩 → `globals/Notification.vue`（scoped CSS，props: showCaching/showSaving）
