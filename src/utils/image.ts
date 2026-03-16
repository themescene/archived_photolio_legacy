/**
 * 图片压缩工具
 * 纯函数，不依赖 Vue 响应式，可单独测试
 */

export interface CompressResult {
  /** 高保真版（1920px 宽，90% 质量，JPEG），用于 AI 分析和播放 */
  highQuality: File
  /** 缩略图（600×200px，3:1 裁切，20% 质量，JPEG），用于列表 */
  thumbnail?: Blob
}

/**
 * 将原始图片文件压缩为高保真版 + 缩略图
 * @param file 用户选择的原始图片文件
 */
export async function compressImageForUpload(file: File): Promise<CompressResult> {
  const img = new Image()
  const url = URL.createObjectURL(file)
  img.src = url

  let compressedImageBlob: Blob | undefined
  let thumbnailBlob: Blob | undefined

  await new Promise<void>((resolve) => {
    img.onload = async () => {
      // 1️⃣ 生成高保真版（1920px宽，90%质量，用于AI和播放）
      const highQualityCanvas = document.createElement('canvas')
      const maxWidth = 1920
      let targetWidth = img.width
      let targetHeight = img.height

      if (img.width > maxWidth) {
        const scale = maxWidth / img.width
        targetWidth = maxWidth
        targetHeight = img.height * scale
      }

      highQualityCanvas.width = targetWidth
      highQualityCanvas.height = targetHeight
      const hqCtx = highQualityCanvas.getContext('2d')

      if (hqCtx) {
        hqCtx.drawImage(img, 0, 0, targetWidth, targetHeight)
        compressedImageBlob = await new Promise<Blob | undefined>((r) =>
          highQualityCanvas.toBlob((b) => r(b || undefined), 'image/jpeg', 0.9)
        )
      }

      // 2️⃣ 生成缩略图（600×200px，20%质量，用于列表）
      const thumbCanvas = document.createElement('canvas')
      const targetRatio = 3 / 1
      let srcWidth = img.width
      let srcHeight = img.height
      let srcX = 0
      let srcY = 0

      const imgRatio = img.width / img.height
      if (imgRatio > targetRatio) {
        srcWidth = img.height * targetRatio
        srcX = (img.width - srcWidth) / 2
      } else {
        srcHeight = img.width / targetRatio
        srcY = (img.height - srcHeight) / 2
      }

      thumbCanvas.width = 600
      thumbCanvas.height = 200
      const thumbCtx = thumbCanvas.getContext('2d')

      if (thumbCtx) {
        thumbCtx.drawImage(img, srcX, srcY, srcWidth, srcHeight, 0, 0, 600, 200)
        thumbnailBlob = await new Promise<Blob | undefined>((r) =>
          thumbCanvas.toBlob((b) => r(b || undefined), 'image/jpeg', 0.2)
        )
      }

      URL.revokeObjectURL(url)
      resolve()
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve()
    }
  })

  const highQuality = compressedImageBlob
    ? new File([compressedImageBlob], file.name, { type: 'image/jpeg' })
    : file

  return { highQuality, thumbnail: thumbnailBlob }
}

/** 原图模式：常见格式且 ≤20MB 可跳过前端压缩 */
const ORIGINAL_QUALITY_MAX_SIZE = 20 * 1024 * 1024
const ORIGINAL_QUALITY_FORMATS = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp']

export function canSkipCompression(file: File): boolean {
  return ORIGINAL_QUALITY_FORMATS.includes(file.type.toLowerCase()) && file.size <= ORIGINAL_QUALITY_MAX_SIZE
}
