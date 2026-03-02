import { ref } from 'vue'
import type { Ref } from 'vue'
import { createApp, nextTick } from 'vue'
import * as htmlToImage from 'html-to-image'
import { generateQRDataURL } from '@/utils/qrcode'
import ShareCard from '@/components/ShareCard.vue'
import type { Episode } from '@/types'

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
  episode: Ref<Episode | null>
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

      const ep = opts.episode.value
      const images = ep?.images.map((img) => img.image_url) ?? []

      // 3. 离屏挂载 ShareCard
      document.body.appendChild(container)
      app = createApp(ShareCard, {
        shareId: opts.shareId.value,
        title: ep?.copywriting.h1 ?? '',
        subtitle: ep?.copywriting.h2,
        body: ep?.copywriting.body,
        templateType: ep?.template_id ?? 'pixel_surf',
        images,
        qrDataUrl,
        inviteType: type,
      })
      app.mount(container)

      // 4. 等待 DOM 更新 + 图片全部加载完毕
      await nextTick()
      await Promise.all(images.map(loadImage))

      // 5. 截图
      // skipFonts: 跳过跨域 Google Fonts CSS 读取，避免 SecurityError（ShareCard 用系统字体，无需嵌入）
      const cardEl = container.firstElementChild as HTMLElement
      const dataUrl = await htmlToImage.toPng(cardEl, { width: 750, pixelRatio: 2, skipFonts: true })

      // 6. 触发下载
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