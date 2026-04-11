import { ref } from 'vue'
import type { Ref } from 'vue'
import { createApp, nextTick } from 'vue'
import * as htmlToImage from 'html-to-image'
import { generateQRDataURL } from '@/utils/qrcode'
import { useLangStore } from '@/stores/lang'
import ShareCard from '@/components/ShareCard.vue'
import type { AnnualReportData } from '@/types'

/**
 * 将图片 URL 转为 base64 data URI
 * 解决 iOS 微信 WebView 中 canvas.drawImage 跨域导致图片空白的问题：
 * data URI 属于同源数据，不受 canvas 跨域限制
 */
async function imageToBase64(src: string): Promise<string> {
  if (!src || src.startsWith('data:')) return src
  try {
    const resp = await fetch(src)
    if (!resp.ok) return src
    const blob = await resp.blob()
    return await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => resolve(src)
      reader.readAsDataURL(blob)
    })
  } catch {
    return src // 转换失败则保留原始 URL 作为兜底
  }
}

/**
 * 在当前页面内全屏预览长图
 * 兼容微信 WebView（iOS / Android）：不触发下载，用户长按图片即可保存或分享
 */
function showImagePreview(dataUrl: string): void {
  const langStore = useLangStore()
  const overlay = document.createElement('div')
  overlay.style.cssText = [
    'position:fixed;inset:0;background:rgba(0,0,0,0.92);',
    'z-index:9999;display:flex;flex-direction:column;overflow:hidden;',
  ].join('')

  // 顶部操作栏
  const topBar = document.createElement('div')
  topBar.style.cssText = [
    'display:flex;align-items:center;justify-content:space-between;',
    'padding:12px 16px;flex-shrink:0;background:rgba(0,0,0,0.5);',
  ].join('')

  const hint = document.createElement('span')
  hint.style.cssText = 'color:rgba(255,255,255,0.85);font-size:14px;line-height:1.4;'
  hint.textContent = langStore.t('share_img_hint')

  const closeBtn = document.createElement('button')
  closeBtn.style.cssText = [
    'background:rgba(255,255,255,0.15);border:none;color:white;',
    'padding:6px 16px;border-radius:6px;font-size:14px;cursor:pointer;',
    'flex-shrink:0;margin-left:12px;',
  ].join('')
  closeBtn.textContent = langStore.t('share_img_close')
  closeBtn.onclick = () => {
    if (overlay.parentNode) document.body.removeChild(overlay)
  }

  topBar.appendChild(hint)
  topBar.appendChild(closeBtn)

  // 可滚动图片容器（支持超长图）
  const scrollContainer = document.createElement('div')
  scrollContainer.style.cssText = [
    'flex:1;overflow-y:auto;overflow-x:hidden;',
    '-webkit-overflow-scrolling:touch;',
  ].join('')

  const img = document.createElement('img')
  img.style.cssText = 'width:100%;display:block;'
  img.src = dataUrl
  img.alt = langStore.t('share_img_alt')

  scrollContainer.appendChild(img)
  overlay.appendChild(topBar)
  overlay.appendChild(scrollContainer)
  document.body.appendChild(overlay)
}

export function useShareExport(opts: {
  shareId: Ref<string>
  report: Ref<AnnualReportData | null>
}) {
  const isExporting = ref(false)
  const exportError = ref('')
  const langStore = useLangStore()

  async function exportShare(type: 'view' | 'edit', link: string): Promise<void> {
    isExporting.value = true
    exportError.value = ''

    const container = document.createElement('div')
    container.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;'
    let app: ReturnType<typeof createApp> | null = null

    try {
      // 1. 复制链接到剪贴板（失败不阻塞）
      try {
        await navigator.clipboard.writeText(link)
      } catch {
        const input = document.createElement('input')
        input.value = link
        document.body.appendChild(input)
        input.select()
        document.execCommand('copy')
        document.body.removeChild(input)
      }

      // 2. 生成 QR DataURL
      const qrDataUrl = await generateQRDataURL(link)

      // 3. 构建每个 episode 的展示数据
      const report = opts.report.value
      console.log('📄 Report data:', report)
      console.log('📄 Report episodes:', report?.episodes)

      const _isVideoUrl = (url: string) => /\.(mp4|mov|webm|avi|mkv|3gp|m4v)(\?|$)/i.test(url)
      const episodeSlicesRaw = (report?.episodes ?? []).map((ep) => ({
        templateType: ep.template_id,
        images: [...ep.images]
          .sort((a, b) => a.display_order - b.display_order)
          .map((img) => {
            // 视频无法渲染为 <img>，改用缩略图
            if (img.media_type === 'video' || _isVideoUrl(img.image_url)) {
              return (img as any).thumbnail_url || ''
            }
            return img.image_url
          })
          .filter(Boolean),
        h1: ep.copywriting.h1,
        h2: ep.copywriting.h2,
        body: ep.copywriting.body,
      }))

      const allImages = episodeSlicesRaw.flatMap((ep) => ep.images)
      console.log('📦 Episodes to export:', episodeSlicesRaw.length)
      console.log('🖼️ Total images:', allImages.length)
      console.log('📸 Images:', allImages)

      // 4. 将所有图片 URL 转为 base64 data URI
      //    核心修复：避免 iOS 微信 WebView 中 canvas 跨域导致图片空白
      const base64Map = new Map<string, string>()
      await Promise.all(
        allImages.map(async (url) => {
          const b64 = await imageToBase64(url)
          base64Map.set(url, b64)
          console.log(b64.startsWith('data:') ? '✓ base64:' : '✗ fallback url:', url)
        })
      )

      const episodeSlices = episodeSlicesRaw.map((ep) => ({
        ...ep,
        images: ep.images.map((url) => base64Map.get(url) ?? url),
      }))

      // 5. 离屏挂载 ShareCard（使用 base64 图片）
      document.body.appendChild(container)
      app = createApp(ShareCard, {
        episodes: episodeSlices,
        qrDataUrl,
        inviteType: type,
        lang: langStore.lang,
      })
      app.mount(container)

      // 6. 等待 DOM 更新 + 渲染稳定
      await nextTick()
      console.log('✓ DOM updated')
      await new Promise(resolve => setTimeout(resolve, 500))
      console.log('✓ Additional wait completed')

      // 7. 截图（width 固定 750，高度由内容自动决定，支持超长图）
      const cardEl = container.firstElementChild as HTMLElement
      if (!cardEl) throw new Error('ShareCard element not found')

      console.log('📏 Card dimensions:', {
        width: cardEl.offsetWidth,
        height: cardEl.offsetHeight,
        scrollHeight: cardEl.scrollHeight
      })

      const dataUrl = await htmlToImage.toPng(cardEl, {
        width: 750,
        height: cardEl.scrollHeight,
        pixelRatio: 2,
        skipFonts: true,
        cacheBust: true,
      })
      console.log('✓ Image captured')

      // 8. 显示全屏预览（替代下载）
      //    兼容微信 iOS / Android WebView：长按图片即可保存或分享
      showImagePreview(dataUrl)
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
