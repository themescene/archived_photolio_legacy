import { defineStore } from 'pinia'
import { ref } from 'vue'
import { generateRiddleA, generateMatchB } from '@/services/coupletService'

export const useCoupletStore = defineStore('couplet', () => {
  // === 工具函数 (Utils) ===

  /**
   * 压缩图片 dataURI。
   * @param dataUri  原始 data:image/...;base64,... 字符串
   * @param maxPx    长边最大像素（默认 1200）
   * @param quality  JPEG 质量 0-1（默认 0.75）
   * @returns 压缩后的 dataURI（失败时原样返回）
   */
  const compressDataUri = (dataUri: string, maxPx = 1200, quality = 0.75): Promise<string> =>
    new Promise((resolve) => {
      if (!dataUri || !dataUri.startsWith('data:')) { resolve(dataUri); return }
      const img = new Image()
      img.onload = () => {
        let w = img.width, h = img.height
        if (w > maxPx || h > maxPx) {
          if (w >= h) { h = Math.round(h * maxPx / w); w = maxPx }
          else        { w = Math.round(w * maxPx / h); h = maxPx }
        }
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.onerror = () => resolve(dataUri)
      img.src = dataUri
    })

  /**
   * 生成封面缩略图 dataURI（300×300 裁剪，50% 质量，约 20-30KB）
   */
  const makeCoverThumb = (dataUri: string): Promise<string> =>
    new Promise((resolve) => {
      if (!dataUri || !dataUri.startsWith('data:')) { resolve(''); return }
      const img = new Image()
      img.onload = () => {
        const size = 300
        const canvas = document.createElement('canvas')
        canvas.width = size; canvas.height = size
        const side = Math.min(img.width, img.height)
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2
        canvas.getContext('2d')!.drawImage(img, sx, sy, side, side, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.5))
      }
      img.onerror = () => resolve('')
      img.src = dataUri
    })

  const generateUUID = () => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0
      const v = c === 'x' ? r : (r & 0x3) | 0x8
      return v.toString(16)
    })
  }

  // === 状态定义 (State) ===
  const apiBaseUrl = ref("/api") // 后端业务接口路径

  const loading = ref(false)
  const error = ref("")
  const gameId = ref(generateUUID())
  const shareUrl = ref("")
  const coupletShareUrl = ref("") // 画匣子分享链接（完成后的对联分享）

  const gameState = ref<any>({
    id: gameId.value,
    step: "UPLOAD_A",
    imageA: "",
    tagsA: [],
    topCouplet: "",
    imageB: "",
    bottomCouplet: "",
    horizontal: ""
  })

  const tempTopCouplet = ref("")
  const tempTags = ref<string[]>([])
  const newTagInput = ref("")

  const tempBottomCouplet = ref("")
  const tempHorizontal = ref("")

  const readFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => resolve(e.target?.result as string)
      reader.onerror = (e) => reject(e)
      reader.readAsDataURL(file)
    })
  }

  // 将上联数据转换为画匣子报告格式
  const topCoupletToReport = (topCouplet: string, tagsA: string[], imageA: string) => {
    return {
      report_title: "春联上联",
      total_duration: 0,
      episodes: [{
        episode_id: 0,
        round_index: 0,
        template_id: "couplet" as const,
        audio_url: "",
        audio_start_time: 0,
        audio_duration: 0,
        images: imageA ? [imageA] : [],
        image_transition: {
          type: "static" as const,
          interval: 0
        },
        copywriting: {
          h1: "春联",
          h2: tagsA?.join(' ') || '',
          body: `上联：${topCouplet}\n\n请拍一张照片来对下联吧！`
        }
      }],
      report_style: "独白" as const
    }
  }

  // 将完整对联数据转换为画匣子报告格式
  const completeCoupletToReport = (
    topCouplet: string,
    bottomCouplet: string,
    horizontal: string,
    imageA: string,
    imageB: string,
    tagsA: string[]
  ) => {
    return {
      report_title: "春节对联",
      total_duration: 0,
      episodes: [{
        episode_id: 0,
        round_index: 0,
        template_id: "couplet" as const,
        audio_url: "",
        audio_start_time: 0,
        audio_duration: 0,
        images: [imageA, imageB].filter(img => img),
        image_transition: {
          type: "static" as const,
          interval: 0
        },
        copywriting: {
          h1: "春联",
          h2: tagsA?.join(' ') || '',
          body: `
上联：${topCouplet}
下联：${bottomCouplet}
横批：${horizontal}
          `.trim()
        }
      }],
      report_style: "独白" as const
    }
  }

  // 保存上联到画匣子
  const saveTopCoupletToShares = async (topCouplet: string, tagsA: string[], imageA: string): Promise<{shareId: string, shareUrl: string} | null> => {
    try {
      const coverThumb = await makeCoverThumb(imageA)
      const reportData = topCoupletToReport(topCouplet, tagsA, imageA)
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }

      // 尝试从 localStorage 获取 token
      const token = localStorage.getItem('auth_token')
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const response = await fetch('/api/save-share', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session_id: Date.now().toString(),
          report: reportData,
          cover_thumbnail: coverThumb,
          storage_key: gameId.value  // 使 share_id = gameId，便于从画匣子直接跳回游戏页
        })
      })

      if (!response.ok) {
        throw new Error('保存失败')
      }

      const result = await response.json()
      console.log('上联保存成功:', result)

      const shareId = result.data?.share_id || ''
      const shareUrl = result.data?.share_url || ''

      return { shareId, shareUrl }
    } catch (error) {
      console.error('保存上联到画匣子失败:', error)
      return null
    }
  }

  // 保存完整对联到画匣子
  const saveCompleteCoupletToShares = async (): Promise<{shareId: string, shareUrl: string} | null> => {
    const { topCouplet, bottomCouplet, horizontal, imageA, imageB, tagsA } = gameState.value

    if (!topCouplet || !bottomCouplet) {
      console.log('对联数据不完整，跳过保存')
      return null
    }

    try {
      // 生成小缩略图（300×300，约20-30KB）作为封面，避免把大图放进请求体
      const coverThumb = await makeCoverThumb(imageA || '')

      const reportData = completeCoupletToReport(
        topCouplet,
        bottomCouplet,
        horizontal,
        imageA,
        imageB,
        tagsA
      )
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }

      // 尝试从 localStorage 获取 token
      const token = localStorage.getItem('auth_token')
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const response = await fetch('/api/save-share', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session_id: Date.now().toString(),
          report: reportData,
          cover_thumbnail: coverThumb,
          storage_key: gameId.value
        })
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`保存失败 (${response.status}): ${text}`)
      }

      const result = await response.json()
      console.log('对联保存成功:', result)

      const shareId = result.data?.share_id || ''
      const gameUrl = `/couplet-game/${gameId.value}`

      // 标记已保存，用于防止重复保存
      coupletShareUrl.value = `${window.location.origin}${gameUrl}`

      return { shareId, shareUrl: gameUrl }
    } catch (error) {
      console.error('保存对联到画匣子失败:', error)
      throw error
    }
  }

  // === 核心业务动作 (Actions) ===
  const handleUploadA = async (file: File): Promise<void> => {
    loading.value = true
    error.value = ""
    try {
      const imgData = await readFile(file)
      // 先在前端压缩（1200px/75%质量，约150-300KB），再发给 AI
      // 避免大图通过手机网络上传原图 base64（5MB图→7MB+ base64），导致等待数分钟
      const compressedImg = await compressDataUri(imgData)
      const base64 = compressedImg.split(",")[1] || ""
      const result = await generateRiddleA(base64)

      tempTopCouplet.value = result.topCouplet
      tempTags.value = result.tags
      gameState.value = {
        ...gameState.value,
        step: "PREVIEW_A",
        imageA: compressedImg,
        tagsA: result.tags,
        topCouplet: result.topCouplet,
        horizontal: result.horizontal || "新春大吉"
      }
    } catch (err: any) {
      error.value = err.message || "上传失败，请重试"
    } finally {
      loading.value = false
    }
  }

  const handleConfirmA = async (): Promise<void> => {
    const currentGameId = gameState.value.id
    if (!tempTopCouplet.value.trim()) {
      error.value = '请输入上联内容'
      return
    }

    gameState.value = {
      ...gameState.value,
      step: "SHARE",
      topCouplet: tempTopCouplet.value,
      tagsA: [...tempTags.value]
    }

    try {
      const response = await fetch(`${apiBaseUrl.value}/couplet-game`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game_id: currentGameId,
          topCouplet: tempTopCouplet.value,
          tagsA: tempTags.value,
          imageA: gameState.value.imageA
        })
      })

      if (!response.ok) {
        throw new Error('创建游戏失败')
      }
      const result = await response.json()

      if (result.data?.storage_key) {
        gameId.value = result.data.storage_key
        gameState.value.id = result.data.storage_key
        shareUrl.value = `${window.location.origin}/couplet-game/${result.data.storage_key}`
      }
    } catch (err) {
      error.value = '创建游戏失败，请重试'
      return
    }

    // 需求1: 用户A生成上联分享链接时，自动把上联保存到用户A的画匣子列表
    // 如果用户已登录，直接保存；否则保存到pending状态
    const token = localStorage.getItem('auth_token')
    if (token) {
      // 已登录，直接保存
      const saveResult = await saveTopCoupletToShares(
        tempTopCouplet.value,
        tempTags.value,
        gameState.value.imageA || ''
      )
      if (saveResult) {
        console.log('上联已自动保存到画匣子:', saveResult.shareUrl)
      }
    } else {
      // 未登录，保存到localStorage供登录后使用（不存图片，避免 quota 超限）
      const pendingTopCouplet = {
        topCouplet: tempTopCouplet.value,
        tagsA: tempTags.value,
        timestamp: Date.now()
      }
      localStorage.setItem('pending_top_couplet', JSON.stringify(pendingTopCouplet))
      console.log('上联已暂存，登录后将自动保存到画匣子')
    }
  }

  const addTag = (): void => {
    if (newTagInput.value.trim() && tempTags.value.length < 6) {
      const tag = newTagInput.value.trim().startsWith("#") ? newTagInput.value.trim() : `#${newTagInput.value.trim()}`
      tempTags.value = [...tempTags.value, tag]
      newTagInput.value = ""
    }
  }

  const removeTag = (index: number): void => {
    tempTags.value = tempTags.value.filter((_, i) => i !== index)
  }

  const getShareUrl = (): string => {
    return shareUrl.value || `${window.location.origin}/couplet-game/${gameId.value}`
  }

  const reset = (): void => {
    const currentGameId = gameState.value.id
    if (gameState.value.imageA) URL.revokeObjectURL(gameState.value.imageA)
    if (gameState.value.imageB) URL.revokeObjectURL(gameState.value.imageB)
    localStorage.removeItem(`couplet_${currentGameId}`)

    gameId.value = generateUUID()
    gameState.value = { id: gameId.value, step: "UPLOAD_A" }
    tempTopCouplet.value = ""
    tempTags.value = []
    newTagInput.value = ""
    error.value = ""
  }

  const startGuessB = async (gameIdFromUrl: string): Promise<void> => {
    gameId.value = gameIdFromUrl
    try {
      loading.value = true
      const response = await fetch(`${apiBaseUrl.value}/couplet-game/${gameIdFromUrl}`)
      if (!response.ok) {
        throw new Error('获取游戏数据失败')
      }
      const result = await response.json()
      if (result.status !== 'success' || !result.data) {
        throw new Error('数据格式错误')
      }

      shareUrl.value = `${window.location.origin}/couplet-game/${gameIdFromUrl}`

      if (result.data.completed) {
        // 游戏已完成，直接展示完整对联
        gameState.value = {
          id: gameIdFromUrl,
          step: "REVEAL",
          topCouplet: result.data.topCouplet || "",
          bottomCouplet: result.data.bottomCouplet || "",
          horizontal: result.data.horizontal || "",
          tagsA: result.data.tagsA || [],
          imageA: result.data.imageA || "",
          imageB: result.data.imageB || ""
        }
      } else {
        gameState.value = {
          id: gameIdFromUrl,
          step: "VIEW_HINTS",
          topCouplet: result.data.topCouplet || "",
          tagsA: result.data.tagsA || [],
          imageA: result.data.imageA || ""
        }
      }
      return
    } catch (err) {
      error.value = "无法找到上联数据，请检查分享链接是否正确"
      gameState.value = { id: gameIdFromUrl, step: "VIEW_HINTS", topCouplet: "对联数据加载失败", tagsA: [] }
    } finally {
      loading.value = false
    }
  }

  const enterGuessB = (): void => {
    gameState.value = { ...gameState.value, step: "GUESS_B" }
  }

  const handleUploadB = async (file: File): Promise<void> => {
    loading.value = true
    error.value = ""
    try {
      const imgData = await readFile(file)
      // 先在前端压缩（1200px/75%质量，约150-300KB），再发给 AI
      // 避免大图通过手机网络上传原图 base64（5MB图→7MB+ base64），导致等待数分钟
      const compressedImg = await compressDataUri(imgData)
      const base64 = compressedImg.split(",")[1] || ""
      const result = await generateMatchB(base64, gameState.value.topCouplet || "")

      tempBottomCouplet.value = result.bottomCouplet
      tempHorizontal.value = result.horizontal
      gameState.value = {
        ...gameState.value,
        step: "PREVIEW_B",
        imageB: compressedImg,
        bottomCouplet: result.bottomCouplet,
        horizontal: result.horizontal
      }
    } catch (err: any) {
      error.value = err.message || "上传失败，请重试"
    } finally {
      loading.value = false
    }
  }

  const handleConfirmB = async (): Promise<void> => {
    const currentImageB = gameState.value.imageB
    loading.value = true
    try {
      const response = await fetch(`${apiBaseUrl.value}/couplet-game/${gameId.value}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bottomCouplet: tempBottomCouplet.value,
          horizontal: tempHorizontal.value,
          imageB: currentImageB
        })
      })

      if (!response.ok) {
        throw new Error('更新游戏数据失败')
      }

      gameState.value = {
        ...gameState.value,
        step: "REVEAL",
        bottomCouplet: tempBottomCouplet.value,
        horizontal: tempHorizontal.value
      }

      shareUrl.value = `${window.location.origin}/couplet-game/${gameId.value}`
    } catch (error) {
      console.error("确认下联时发生错误:", error)
    } finally {
      loading.value = false
    }
  }

  // === 导出模块供 Vue 组件使用 ===
  return {
    loading,
    error,
    gameId,
    gameState,
    shareUrl,
    coupletShareUrl,
    tempTopCouplet,
    tempTags,
    newTagInput,
    tempBottomCouplet,
    tempHorizontal,
    generateRiddleA,
    generateMatchB,
    handleUploadA,
    handleConfirmA,
    addTag,
    removeTag,
    getShareUrl,
    reset,
    startGuessB,
    enterGuessB,
    handleUploadB,
    handleConfirmB,
    saveCompleteCoupletToShares,
    saveTopCoupletToShares
  }
})