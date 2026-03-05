/**
 * Umami 访问统计初始化
 * 仅在 VITE_UMAMI_URL 和 VITE_UMAMI_WEBSITE_ID 均已配置时才注入脚本
 */
export function initAnalytics(): void {
  const umamiUrl = import.meta.env.VITE_UMAMI_URL
  const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID

  if (!umamiUrl || !websiteId) return

  const script = document.createElement('script')
  script.async = true
  script.defer = true
  script.src = `${umamiUrl}/script.js`
  script.setAttribute('data-website-id', websiteId)
  document.head.appendChild(script)
}
