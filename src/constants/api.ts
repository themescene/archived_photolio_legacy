export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'

// 视频上传专用（绕过 Cloudflare 100MB 限制，走独立子域名直连服务器）
// 开发环境回退到 API_BASE（走 Vite 代理）
export const VIDEO_API_BASE = import.meta.env.VITE_VIDEO_UPLOAD_BASE || API_BASE
