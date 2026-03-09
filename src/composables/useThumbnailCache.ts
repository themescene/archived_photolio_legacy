import { onUnmounted } from 'vue'
import type { ShareListItem } from '@/types'

// ==================== IndexedDB 缩略图缓存 ====================
// 存真实图片数据（ArrayBuffer），跨页面刷新有效，不受 5MB localStorage 限制

const DB_NAME = 'pianyu_thumbs_v1'
const DB_STORE = 'thumbs'
const THUMB_TTL = 7 * 864e5 // 7天

function openThumbDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readThumb(key: string): Promise<string | null> {
  try {
    const db = await openThumbDB()
    const record: { data: ArrayBuffer; expiry: number } | undefined = await new Promise((res) => {
      const tx = db.transaction(DB_STORE, 'readonly')
      const r = tx.objectStore(DB_STORE).get(key)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(undefined)
    })
    if (record && record.expiry > Date.now()) {
      return URL.createObjectURL(new Blob([record.data], { type: 'image/jpeg' }))
    }
  } catch { /* ignore */ }
  return null
}

async function writeThumb(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openThumbDB()
    const data = await blob.arrayBuffer()
    await new Promise<void>((res) => {
      const tx = db.transaction(DB_STORE, 'readwrite')
      tx.objectStore(DB_STORE).put({ data, expiry: Date.now() + THUMB_TTL }, key)
      tx.oncomplete = () => res()
      tx.onerror = () => res()
    })
  } catch { /* ignore */ }
}

// 压缩图片 Blob 为卡片缩略图（600×200，3:1），目标约 50-150KB
function compressToCardThumb(blob: Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(blob)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 600; canvas.height = 200
      let sx = 0, sy = 0, sw = img.width, sh = img.height
      if (img.width / img.height > 3) { sw = img.height * 3; sx = (img.width - sw) / 2 }
      else { sh = img.width / 3; sy = (img.height - sh) / 2 }
      canvas.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, 600, 200)
      URL.revokeObjectURL(url)
      canvas.toBlob(b => resolve(b), 'image/jpeg', 0.5)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

export function useThumbnailCache() {
  const trackedURLs: string[] = []

  async function getThumb(key: string): Promise<string | null> {
    const url = await readThumb(key)
    if (url) trackedURLs.push(url)
    return url
  }

  // 并行下载并压缩无缓存的缩略图（最多 3 个并发），完成后通过回调更新列表
  async function cacheShareThumbnails(
    shares: ShareListItem[],
    onUpdate: (shareId: string, localUrl: string) => void
  ): Promise<void> {
    const CONCURRENCY = 3
    const process = async (share: ShareListItem) => {
      if (!share.cover_image) return
      // data: URL 是内联图片，无需请求，直接跳过（防止 new URL 把 data: 解析成路径导致 431）
      if (share.cover_image.startsWith('data:')) return
      try {
        // 将绝对 URL 转为相对路径，通过 Vite 代理请求，避免 CORS 问题
        let fetchUrl = share.cover_image
        try { fetchUrl = new URL(share.cover_image).pathname } catch { /* 已经是相对路径 */ }
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 8000) // 8秒超时，防止卡住主界面
        const resp = await fetch(fetchUrl, { signal: controller.signal })
        clearTimeout(timer)
        if (!resp.ok) return
        const blob = await resp.blob()
        const toCache = blob.size > 200 * 1024 ? (await compressToCardThumb(blob) ?? blob) : blob
        await writeThumb(share.share_id, toCache)
        const localUrl = URL.createObjectURL(toCache)
        trackedURLs.push(localUrl)
        onUpdate(share.share_id, localUrl)
      } catch { /* 保留原始 URL，不影响显示 */ }
    }
    // 分批并发：每批 CONCURRENCY 个，批间不等待完成直接更新 UI
    for (let i = 0; i < shares.length; i += CONCURRENCY) {
      await Promise.all(shares.slice(i, i + CONCURRENCY).map(process))
    }
  }

  function revokeAll(): void {
    trackedURLs.forEach(url => URL.revokeObjectURL(url))
    trackedURLs.length = 0
  }

  onUnmounted(revokeAll)

  return { getThumb, setThumb: writeThumb, compressToCardThumb, cacheShareThumbnails, revokeAll }
}
