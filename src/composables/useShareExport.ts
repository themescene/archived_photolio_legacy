import { ref } from 'vue'
import type { Ref } from 'vue'
import { createApp, nextTick } from 'vue'
import * as htmlToImage from 'html-to-image'
import { generateQRDataURL } from '@/utils/qrcode'
import ShareCard from '@/components/ShareCard.vue'
import type { AnnualReportData } from '@/types'

function loadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve()
    img.onerror = () => resolve() // 加载失败也继续，避免阻塞导出
    img.src = src
  })
}

export function useShareExport(opts: {
  shareId: Ref<string>
  report: Ref<AnnualReportData | null>
}) {
  const isExporting = ref(false)
  const exportError = ref('')

  async function exportShare(type: 'view' | 'edit', link: string): Promise<void> {
    isExporting.value = true
    exportError.value = ''

    const container = document.createElement('div')
    // 不用 visibility:hidden — 该属性会继承给子元素，导致截图全透明
    container.style.cssText = 'position:fixed;left:-9999px;top:-9999px;'
    let app: ReturnType<typeof createApp> | null = null

    try {
      // 1. 复制链接到剪贴板
      await navigator.clipboard.writeText(link)

      // 2. 生成 QR DataURL
      const qrDataUrl = await generateQRDataURL(link)

      // 3. 构建每个 episode 的展示数据（支持合并报告多 episode）
      const report = opts.report.value
      const episodeSlices = (report?.episodes ?? []).map((ep) => ({
        templateType: ep.template_id,
        images: [...ep.images]
          .sort((a, b) => a.display_order - b.display_order)
          .map((img) => img.image_url),
        h1: ep.copywriting.h1,
        h2: ep.copywriting.h2,
        body: ep.copywriting.body,
      }))

      const allImages = episodeSlices.flatMap((ep) => ep.images)

      // 4. 离屏挂载 ShareCard
      document.body.appendChild(container)
      app = createApp(ShareCard, {
        episodes: episodeSlices,
        qrDataUrl,
        inviteType: type,
      })
      app.mount(container)

      // 5. 等待 DOM 更新 + 所有图片加载完毕（保证自然高度正确渲染）
      await nextTick()
      await Promise.all(allImages.map(loadImage))

      // 6. 截图（width 固定 750，高度由内容自动决定，支持超长图）
      // skipFonts: 跳过跨域 Google Fonts CSS 读取，避免 SecurityError
      const cardEl = container.firstElementChild as HTMLElement
      const dataUrl = await htmlToImage.toPng(cardEl, { width: 750, pixelRatio: 2, skipFonts: true })

      // 7. 触发下载
      const label = type === 'view' ? '查看' : '邀请编辑'
      const filename = `片语年度回忆_${label}_${Date.now()}.png`
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = filename
      a.click()
    } catch (err) {
      exportError.value = err instanceof Error ? err.message : String(err)
    } finally {
      app?.unmount()
      if (container.parentNode) {
        document.body.removeChild(container)
      }
      isExporting.value = false
    }
  }

  return { isExporting, exportError, exportShare }
}