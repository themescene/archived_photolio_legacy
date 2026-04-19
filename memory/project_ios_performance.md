---
name: iOS Safari 卡顿根因与修复记录
description: PlayView从UploadView导航后iOS卡顿的根因分析和修复方案，已多次回归
type: project
---

## 根因

从 UploadView 点击"完成"跳转到 `/play` 后，iOS Safari 十分卡顿。

**根因**：PlayView 的 `onMounted` 原来同步调用 `startPlay()`，立即将 `hasStarted = true`，触发 Vue 渲染完整播放器模板（template card + 图片 + 音频元素 + 动画定时器），同时 UploadView 正在被卸载（清理 watchers、refs、timers）。两者同一帧内叠加，iOS 单线程 JS 引擎崩溃，导致页面冻结。

**对比**：`/share/xxxxx` 路由先 `await loadReport()`（~200-500ms 异步），给 iOS 时间完成上一页的拆卸，再调用 `startPlay()`，所以流畅。

**次要因素**：`reportStore.rounds` 中保留着上传时的大 `File` 对象（每张高清图可达数 MB），在 PlayView 渲染期间占用 iOS 内存，触发 GC 停顿。

## 修复方案（2026-04-19）

**1. PlayView.vue — 延迟 `startPlay()`**

```ts
onMounted(() => {
  ...
  startCoverRotation()   // 立即开始封面动画
  autoSaveShare()        // 立即开始后台保存
  setTimeout(() => {     // 下一个 macrotask 才调 startPlay
    if (!hasStarted.value) startPlay()
  }, 0)
})
```

`setTimeout 0` 让浏览器先完成封面页首帧渲染、UploadView 卸载，再执行 startPlay。封面页对用户可见时间 < 16ms，视觉无感知。

**2. report.ts — 新增 `releaseRoundFiles()`**

生成报告后，在导航到 /play 之前调用，释放 File 对象和 blob URL，降低 iOS 内存压力。保留 server URLs（`image_urls`, `audio_url`）等元数据。

**3. UploadView.vue — 所有 `router.push('/play')` 前调用 `releaseRoundFiles()`**

共 3 处代码路径 + 1 处模板点击事件。

## Why: 避免重复踩坑

每次"修复"后回归的原因：新功能增加了更多 onMounted 同步工作（如新增分享逻辑），使得同步负担更重。

**How to apply**: 将来凡是从 UploadView 跳转 PlayView，确保：
1. PlayView onMounted 的 `startPlay()` 在 `setTimeout 0` 内
2. 跳转前调 `releaseRoundFiles()` 释放 File 对象
