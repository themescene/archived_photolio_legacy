import QRCode from 'qrcode'

/**
 * 生成二维码 DataURL（PNG 格式）
 *
 * @param url - 要编码的 URL 字符串
 * @returns base64 编码的 PNG DataURL，可直接赋给 `<img src>`
 *
 * @example
 * const dataUrl = await generateQRDataURL('https://example.com')
 * // "data:image/png;base64,..."
 */
export async function generateQRDataURL(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 128,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1d2129',
      light: '#ffffff',
    },
  })
}
