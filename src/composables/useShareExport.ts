import { ref } from 'vue'
import type { Ref } from 'vue'
import { createApp, nextTick } from 'vue'
import * as htmlToImage from 'html-to-image'
import { generateQRDataURL } from '@/utils/qrcode'
import ShareCard from '@/components/ShareCard.vue'
import type { AnnualReportData } from '@/types'

function loadImage(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    // 只有跨域图片才设置 crossOrigin
    if (src.startsWith('http') && !src.includes(window.location.hostname)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => {
      console.log('✓ Image loaded:', src)
      resolve()
    }
    img.onerror = (e) => {
      console.warn('✗ Image failed to load:', src, e)
      resolve() // 失败也继续，避免阻塞
    }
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
    // 使用 opacity:0 + pointer-events:none 代替位置偏移，确保正常渲染
    container.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;'
    let app: ReturnType<typeof createApp> | null = null

    try {
      // 1. 复制链接到剪贴板
      await navigator.clipboard.writeText(link)

      // 2. 生成 QR DataURL
      const qrDataUrl = await generateQRDataURL(link)

      // 3. 构建每个 episode 的展示数据（支持合并报告多 episode）
      const report = opts.report.value
      console.log('📄 Report data:', report)
      console.log('📄 Report episodes:', report?.episodes)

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

      console.log('📦 Episodes to export:', episodeSlices.length)
      console.log('🖼️ Total images:', allImages.length)
      console.log('📸 Images:', allImages)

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
      console.log('✓ DOM updated')

      // 预加载所有图片
      await Promise.all(allImages.map(loadImage))
      console.log('✓ All images loaded')

      // 额外等待 500ms 确保渲染完成
      await new Promise(resolve => setTimeout(resolve, 500))
      console.log('✓ Additional wait completed')

      // 6. 截图（width 固定 750，高度由内容自动决定，支持超长图）
      // skipFonts: 跳过跨域 Google Fonts CSS 读取，避免 SecurityError
      const cardEl = container.firstElementChild as HTMLElement
      if (!cardEl) {
        throw new Error('ShareCard element not found')
      }

      console.log('📏 Card dimensions:', {
        width: cardEl.offsetWidth,
        height: cardEl.offsetHeight,
        scrollHeight: cardEl.scrollHeight
      })

      // 使用 toPng 并指定完整的配置
      const dataUrl = await htmlToImage.toPng(cardEl, {
        width: 750,
        height: cardEl.scrollHeight, // 使用完整的滚动高度
        pixelRatio: 2,
        skipFonts: true,
        cacheBust: true, // 避免缓存问题
      })
      console.log('✓ Image captured')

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