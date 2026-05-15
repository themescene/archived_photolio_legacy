import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Round, AnnualReportData, ProcessRoundResponse, GenerateReportResponse, TemplateType, ShareInfo, ImageAnalysis, StyleKey } from '@/types'
import { useAuthStore } from '@/stores/auth'
import { useLangStore } from '@/stores/lang'
import { API_BASE } from '@/constants/api'

// 生成UUID
const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

// localStorage缓存key
const CACHE_KEY = 'annual_report_cache_v2'

export const useReportStore = defineStore('report', () => {
  // ==================== 新架构：多轮次状态 ====================

  // 会话ID（用于关联多个轮次）
  const sessionId = ref<string>(generateUUID())

  // 所有轮次数据
  const rounds = ref<Round[]>([])

  // 当前正在编辑的轮次索引
  const currentRoundIndex = ref<number>(0)

  // 生成的年度总结数据（来自接口B）
  const reportData = ref<AnnualReportData | null>(null)

  // 是否正在处理中
  const isProcessing = ref(false)

  // 文风选择（4 种，默认无选中）
  const selectedStyle = ref<StyleKey | null>(null)

  // 模板偏好（null = 自动，由 AI 决定）
  const preferredTemplate = ref<TemplateType | null>(null)

  // 待加入的群组（通过邀请链接进入后设置，保存画匣子时携带）
  const pendingGroupId = ref<string | null>(null)
  const pendingGroupName = ref<string | null>(null)

  // 作者自定义署名（留空则后端使用用户名；群组画匣子模式下显示，个人模式不显示）
  const authorDisplayName = ref<string>('')

  // 是否同时固定显示在"我的画匣子" Tab（group 成员选择"两边都放"时为 true）
  const personalPinned = ref<boolean>(false)

  // 原图模式（图片不压缩、视频高码率）
  const originalQuality = ref<boolean>(false)

  // 语音自动播放（默认开启）
  const autoPlayAudio = ref<boolean>(true)

  // NFC 展播模式（打开分享链接时自动全屏播放首个媒体）
  const nfcFullscreen = ref<boolean>(false)

  // 当前会话已保存的 share_id（防止 PlayView 多次 mount 重复保存）
  const savedShareId = ref<string | null>(null)

  // 进行中的图片分析上传 Promise 集合
  // 用途：generateReport 在构造请求体前等待所有上传完成，避免把 blob: URL
  // 当作图片 URL 写入后端 share manifest（一旦写入永久破损，blob 跨页面失效）。
  const _pendingImageAnalyses = new Set<Promise<unknown>>()

  // API基础URL（可配置）
  const apiBaseUrl = ref(API_BASE)

  // ==================== Computed ====================

  // 当前轮次
  const currentRound = computed<Round | null>(() => {
    return rounds.value[currentRoundIndex.value] || null
  })

  // 总轮次数
  const totalRounds = computed(() => rounds.value.length)

  // 是否有未处理的轮次
  const hasUnprocessedRounds = computed(() => {
    return rounds.value.some((r) => !r.asr_text)
  })

  // 所有轮次是否已完成ASR处理
  const allRoundsProcessed = computed(() => {
    return rounds.value.length > 0 && rounds.value.every((r) => r.asr_text)
  })

  // ==================== Actions: 轮次管理 ====================

  // 初始化新轮次
  const initNewRound = () => {
    const newRound: Round = {
      round_index: rounds.value.length,
      audioFile: null,
      imageFiles: [],
      imagePreviewUrls: []
    }
    rounds.value.push(newRound)
    currentRoundIndex.value = rounds.value.length - 1
    saveToCache()
  }

  // 设置当前轮次的音频
  const setCurrentAudio = (file: File) => {
    if (!currentRound.value) {
      initNewRound()
    }

    // 清理旧的URL
    if (currentRound.value?.audioPreviewUrl) {
      URL.revokeObjectURL(currentRound.value.audioPreviewUrl)
    }

    currentRound.value!.audioFile = file
    currentRound.value!.audioPreviewUrl = URL.createObjectURL(file)
    saveToCache()
  }

  // 设置当前轮次的图片
  const setCurrentImages = (files: File[]) => {
    if (!currentRound.value) {
      initNewRound()
    }

    // 清理旧的URLs
    currentRound.value?.imagePreviewUrls?.forEach((url) => URL.revokeObjectURL(url))

    currentRound.value!.imageFiles = files
    currentRound.value!.imagePreviewUrls = files.map((file) => URL.createObjectURL(file))
    saveToCache()
  }

  // 设置当前轮次的文字内容（打字模式）
  const setCurrentText = (text: string) => {
    if (!currentRound.value) {
      initNewRound()
    }
    currentRound.value!.textContent = text
  }

  // 上传图片并获取AI分析
  const analyzeImage = async (file: File, thumbnailBlob?: Blob): Promise<ImageAnalysis> => {
    const _run = async (): Promise<ImageAnalysis> => {
      const formData = new FormData()
      formData.append('session_id', sessionId.value)
      formData.append('image', file)
      formData.append('lang', useLangStore().lang)

      // 如果有缩略图，也上传
      if (thumbnailBlob) {
        formData.append('thumbnail', new File([thumbnailBlob], 'thumbnail.jpg', { type: 'image/jpeg' }))
      }

      const analyzeUrl = originalQuality.value ? `${apiBaseUrl.value}/analyze-image?original=true` : `${apiBaseUrl.value}/analyze-image`
      const response = await fetch(analyzeUrl, {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        throw new Error(useLangStore().tf('report_img_analyze_failed_status', response.status))
      }

      const result = await response.json()
      if (result.status === 'success' && result.data) {
        const analysis: ImageAnalysis = {
          description: result.data.description,
          comment: result.data.comment,
          memory_questions: result.data.memory_questions,
          visual_tags: result.data.visual_tags,
          ocr_text: result.data.ocr_text,
          image_url: result.data.image_url,
          thumbnail_url: result.data.thumbnail_url  // 保存缩略图URL
        }
        if (currentRound.value) {
          currentRound.value.imageAnalysis = analysis
          // 同时设置 image_urls 和 thumbnail_url 供后续使用
          currentRound.value.image_urls = [result.data.image_url]
          currentRound.value.thumbnail_url = result.data.thumbnail_url
        }
        return analysis
      } else {
        throw new Error(result.message || useLangStore().t('report_img_analyze_failed'))
      }
    }

    // 注册到 in-flight 集合：generateReport 会等待所有挂起上传完成后再构造请求体，
    // 防止用户在分析未结束时点完成 → 发送 blob: URL 给后端。
    const p = _run()
    _pendingImageAnalyses.add(p)
    p.finally(() => { _pendingImageAnalyses.delete(p) })
    return p
  }

  // ==================== Actions: API调用 ====================

  // 调用接口A：处理单个轮次（ASR + OCR 或 纯文字模式）
  const processCurrentRound = async (): Promise<boolean> => {
    const hasAudio = !!currentRound.value?.audioFile
    const hasText = !!currentRound.value?.textContent
    const hasImages = currentRound.value && currentRound.value.imageFiles.length > 0

    if (!hasAudio && !hasText) {
      throw new Error(useLangStore().t('report_enter_text_or_audio'))
    }
    if (!hasImages && !currentRound.value?.image_urls?.length) {
      throw new Error(useLangStore().t('report_upload_image'))
    }

    isProcessing.value = true

    try {
      // 构建FormData
      const formData = new FormData()
      formData.append('session_id', sessionId.value)
      formData.append('round_index', currentRound.value!.round_index.toString())
      formData.append('lang', useLangStore().lang)

      if (currentRound.value!.audioFile) {
        formData.append('audio', currentRound.value!.audioFile)
      }
      if (currentRound.value!.textContent) {
        formData.append('text', currentRound.value!.textContent)
      }

      // 如果图片已经通过 analyzeImage 上传过，不需要重复上传
      if (currentRound.value!.image_urls?.length && currentRound.value!.image_urls[0]) {
        formData.append('image_already_uploaded', 'true')
        formData.append('image_url', currentRound.value!.image_urls[0])
      } else {
        currentRound.value!.imageFiles.forEach((file) => {
          formData.append('images', file)
        })
      }

      // 调用API
      const response = await fetch(`${apiBaseUrl.value}/process-round`, {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`)
      }

      const result: ProcessRoundResponse = await response.json()

      if (result.status === 'success' && result.data) {
        // 更新当前轮次的ASR数据
        currentRound.value.asr_text = result.data.asr_text
        currentRound.value.audio_duration = result.data.audio_duration
        currentRound.value.image_tags = result.data.image_tags
        // ✅ 保存服务器端文件URL
        currentRound.value.audio_url = result.data.audio_url
        currentRound.value.image_urls = result.data.image_urls

        saveToCache()
        return true
      } else {
        throw new Error(result.message || useLangStore().t('sm_op_failed'))
      }
    } catch (error) {
      console.error('处理轮次失败:', error)
      throw error
    } finally {
      isProcessing.value = false
    }
  }

  // 仅接受 http(s)/相对路径等"真"服务器 URL，blob:/data:/file: 一律视为失效
  const _isServerUrl = (u: unknown): u is string => {
    if (typeof u !== 'string' || !u) return false
    return !u.startsWith('blob:') && !u.startsWith('data:') && !u.startsWith('file:')
  }

  // 调用接口B：生成完整报告
  const generateReport = async (): Promise<AnnualReportData> => {
    if (rounds.value.length === 0) {
      throw new Error(useLangStore().t('report_no_rounds'))
    }

    isProcessing.value = true

    try {
      // 等待所有进行中的图片分析上传完成（用户可能在 analyzeImage 仍在跑时点完成）。
      // allSettled 而非 all：单张图分析失败不影响整体报告生成。
      if (_pendingImageAnalyses.size > 0) {
        await Promise.allSettled(Array.from(_pendingImageAnalyses))
      }

      // 构建请求体 - 严格只用服务器URL，永不发送 blob:/data: 给后端
      // 如果用户没有选择文风，使用'逻辑文本'（去除语气词的清理模式）
      const reportStyle = selectedStyle.value ?? '逻辑文本'
      const requestBody: Record<string, unknown> = {
        session_id: sessionId.value,
        style: reportStyle,
        lang: useLangStore().lang,
        ...(preferredTemplate.value ? { preferred_template: preferredTemplate.value } : {}),
        rounds: rounds.value.map((round) => ({
          round_index: round.round_index,
          // audio_url / image_url 都走严格校验：服务器 URL 才发，否则置空。
          // 后端拿到空字符串会跳过该项，避免 share manifest 写入失效链接。
          audio_url: _isServerUrl(round.audio_url) ? round.audio_url : '',
          asr_text: round.asr_text || '',
          audio_duration: round.audio_duration || 0,
          images: (round.image_tags || []).map((tag, idx) => {
            const url = round.image_urls?.[idx]
            return {
              image_index: idx,
              image_url: _isServerUrl(url) ? url : '',
              ocr_text: tag.ocr_text || '',
              visual_tags: tag.visual_tags || []
            }
          }).filter((img) => img.image_url)  // 丢弃没拿到服务器 URL 的图（分析失败/被取消）
        }))
      }

      // 调用API
      const response = await fetch(`${apiBaseUrl.value}/generate-report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      })

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`)
      }

      const result: GenerateReportResponse = await response.json()

      if (result.status === 'success' && result.data) {
        reportData.value = result.data
        saveToCache()
        return result.data
      } else {
        throw new Error(result.message || useLangStore().t('report_generate_failed'))
      }
    } catch (error) {
      console.error('生成报告失败:', error)
      throw error
    } finally {
      isProcessing.value = false
    }
  }

  // ==================== Actions: 保存分享 ====================

  // 防止 PlayView 快速 unmount/remount（如安卓侧滑返回）时并发保存产生幽灵分身
  // 所有并发调用共享同一个 in-flight Promise，只发起一次网络请求
  let _saveShareInFlight: Promise<ShareInfo> | null = null

  // 保存报告并获取分享链接
  const saveShare = async (): Promise<ShareInfo> => {
    if (!reportData.value) {
      throw new Error(useLangStore().t('report_no_data'))
    }

    // Guard 1: 本次会话已成功保存，直接返回
    if (savedShareId.value) {
      return { share_id: savedShareId.value, share_url: `/share/${savedShareId.value}` } as any as ShareInfo
    }

    // Guard 2: 当前有保存请求正在进行，复用同一个 Promise，不重复创建后端记录
    if (_saveShareInFlight) {
      return _saveShareInFlight
    }

    const _doSave = async (): Promise<ShareInfo> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }

        // 尝试附带认证token
        const token = useAuthStore().token
        if (token) {
          headers['Authorization'] = `Bearer ${token}`
        }

        // 获取封面缩略图（多级回退：round缩略图 → 视频thumbnail → cover_only帧 → 任意图片）
        const coverThumbnail = rounds.value[0]?.thumbnail_url
          || reportData.value?.episodes[0]?.images.find(
            (img) => img.media_type === 'video' && img.thumbnail_url
          )?.thumbnail_url
          || reportData.value?.episodes[0]?.images.find(
            (img) => img.is_cover_only && img.image_url
          )?.image_url
          || reportData.value?.episodes[0]?.images[0]?.image_url

        // 将文风写入 report；无选择时（原文/逻辑文本模式）保存 null，保证打开编辑时不回显任何文风
        const styleToSave = selectedStyle.value ?? null
        const reportToSave = { ...reportData.value, report_style: styleToSave }

        const response = await fetch(`${apiBaseUrl.value}/save-share`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            session_id: sessionId.value,
            report: reportToSave,
            cover_thumbnail: coverThumbnail,  // 传递缩略图URL
            ...(pendingGroupId.value ? { group_id: pendingGroupId.value } : {}),
            ...(authorDisplayName.value.trim() ? { author_display_name: authorDisplayName.value.trim() } : {}),
            ...(personalPinned.value ? { personal_pinned: true } : {}),
            ...(originalQuality.value ? { original_quality: true } : {}),
            ...(autoPlayAudio.value === false ? { auto_play_audio: false } : {}),
          })
        })

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`)
        }

        const result = await response.json()

        if (result.status === 'success' && result.data) {
          // 保存成功后清除待加入群组状态、自定义署名、文件夹选择
          pendingGroupId.value = null
          pendingGroupName.value = null
          authorDisplayName.value = ''
          personalPinned.value = false
          originalQuality.value = false
          autoPlayAudio.value = true
          nfcFullscreen.value = false
          savedShareId.value = (result.data as ShareInfo).share_id
          return result.data as ShareInfo
        } else {
          throw new Error(result.message || '保存分享失败')
        }
      } catch (error) {
        console.error('保存分享失败:', error)
        throw error
      } finally {
        _saveShareInFlight = null
      }
    }

    _saveShareInFlight = _doSave()
    return _saveShareInFlight
  }

  // ==================== Mock Functions（开发测试用） ====================

  // 模拟接口A
  const mockProcessCurrentRound = async (): Promise<boolean> => {
    if (!currentRound.value?.audioFile || currentRound.value.imageFiles.length === 0) {
      throw new Error('请先上传音频和图片')
    }

    isProcessing.value = true

    // 模拟API延迟
    await new Promise((resolve) => setTimeout(resolve, 1500))

    // 模拟返回数据
    currentRound.value.asr_text = `这是第${currentRound.value.round_index + 1}轮的录音内容...`
    currentRound.value.audio_duration = 30 + Math.random() * 30
    currentRound.value.image_tags = currentRound.value.imageFiles.map((_, idx) => ({
      image_index: idx,
      ocr_text: `图片${idx + 1}`,
      visual_tags: ['标签1', '标签2']
    }))

    isProcessing.value = false
    saveToCache()
    return true
  }

  // 模拟接口B
  const mockGenerateReport = async (): Promise<AnnualReportData> => {
    if (rounds.value.length === 0) {
      throw new Error('没有可用的轮次数据')
    }

    isProcessing.value = true

    // 模拟API延迟
    await new Promise((resolve) => setTimeout(resolve, 2000))

    const templateTypes: TemplateType[] = ['wooden_box', 'food', 'work', 'sports', 'entertainment', 'hobby', 'reflection', 'pixel_surf', 'valentine', 'travel_vlog']

    // 为每个轮次生成Episode
    const episodes = rounds.value.map((round, idx) => {
      const transitionType: 'dissolve' | 'static' = round.imageFiles.length > 1 ? 'dissolve' : 'static'
      const templateId: TemplateType = templateTypes[idx % templateTypes.length]!

      return {
        episode_id: idx,
        round_index: round.round_index,
        template_id: templateId,
        audio_url: round.audioPreviewUrl || '',
        audio_start_time: idx * 35, // 模拟时间轴
        audio_duration: round.audio_duration || 30,
        images: round.imagePreviewUrls?.map((url, imgIdx) => ({
          image_url: url,
          display_order: imgIdx
        })) || [],
        image_transition: {
          type: transitionType,
          interval: round.imageFiles.length > 1 ? 6 : 0
        },
        copywriting: {
          h1: `回忆第${idx + 1}章`,
          h2: `那些难忘的时光片段`,
          body: `每一个瞬间都值得被珍藏。`
        }
      }
    })

    const mockData: AnnualReportData = {
      report_title: '我的2025共同回忆',
      total_duration: episodes.reduce((sum, ep) => sum + ep.audio_duration, 0),
      episodes
    }

    reportData.value = mockData
    isProcessing.value = false
    saveToCache()
    return mockData
  }

  // ==================== 缓存管理 ====================

  // 保存到localStorage
  const saveToCache = () => {
    try {
      const cacheData = {
        sessionId: sessionId.value,
        currentRoundIndex: currentRoundIndex.value,
        savedShareId: savedShareId.value,  // 持久化，防止页面刷新后重复保存产生幽灵回忆
        rounds: rounds.value.map((r) => ({
          round_index: r.round_index,
          asr_text: r.asr_text,
          audio_duration: r.audio_duration,
          image_tags: r.image_tags,
          // 注意：File对象和URL不缓存，需要重新上传
          hasAudio: !!r.audioFile,
          imageCount: r.imageFiles.length
        })),
        reportData: reportData.value,
        timestamp: Date.now()
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(cacheData))
    } catch (error) {
      console.warn('保存缓存失败:', error)
    }
  }

  // 跨页面/刷新后，blob: URL 全部失效（与原文档生命周期绑定）。
  // 若缓存的 reportData 含 blob: 形式的 image_url / audio_url，恢复后会出现
  // 「图片一片空白 + Firefox 安全错误」。这里检测并整体作废，让用户重新走一遍流程，
  // 而不是带着一份已破损的报告进入 /play。
  const cachedReportHasBlobUrl = (data: any): boolean => {
    if (!data || !Array.isArray(data.episodes)) return false
    for (const ep of data.episodes) {
      if (typeof ep?.audio_url === 'string' && ep.audio_url.startsWith('blob:')) return true
      if (!Array.isArray(ep?.images)) continue
      for (const img of ep.images) {
        if (typeof img?.image_url === 'string' && img.image_url.startsWith('blob:')) return true
        if (typeof img?.thumbnail_url === 'string' && img.thumbnail_url.startsWith('blob:')) return true
      }
    }
    return false
  }

  // 从localStorage恢复
  const restoreFromCache = () => {
    try {
      const cached = localStorage.getItem(CACHE_KEY)
      if (!cached) return false

      const cacheData = JSON.parse(cached)

      // 检查缓存是否过期（24小时）
      const now = Date.now()
      if (now - cacheData.timestamp > 24 * 60 * 60 * 1000) {
        clearCache()
        return false
      }

      // 缓存里含 blob: URL = 上一次会话被中断，URL 已随文档销毁。
      // 直接整体作废，避免 PlayView 渲染时拉取已死的 blob 链接。
      if (cachedReportHasBlobUrl(cacheData.reportData)) {
        clearCache()
        return false
      }

      sessionId.value = cacheData.sessionId
      currentRoundIndex.value = cacheData.currentRoundIndex
      reportData.value = cacheData.reportData
      savedShareId.value = cacheData.savedShareId || null  // 恢复已保存的 share_id，防止重复保存

      // 注意：rounds中的File对象需要用户重新上传
      // 这里只恢复元数据
      console.log('从缓存恢复数据，但需要重新上传文件')
      return true
    } catch (error) {
      console.warn('恢复缓存失败:', error)
      return false
    }
  }

  // 清除缓存
  const clearCache = () => {
    localStorage.removeItem(CACHE_KEY)
  }

  // ==================== 草稿缓存 ====================
  const DRAFT_KEY = 'pianyu_draft_v1'
  const DRAFT_TTL = 7 * 24 * 60 * 60 * 1000 // 7 天

  interface DraftData {
    text: string
    serverImageUrls: string[]
    templateType: string | null
    activeStyle: string | null
    groupId: string | null
    timestamp: number
  }

  const saveDraft = (text: string, serverImageUrls: string[], templateType: string | null, activeStyle: string | null) => {
    if (!text.trim() && serverImageUrls.length === 0) return
    try {
      const draft: DraftData = {
        text,
        serverImageUrls,
        templateType,
        activeStyle,
        groupId: pendingGroupId.value,
        timestamp: Date.now()
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch (e) {
      console.warn('保存草稿失败:', e)
    }
  }

  const loadDraft = (): DraftData | null => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (!raw) return null
      const draft: DraftData = JSON.parse(raw)
      if (Date.now() - draft.timestamp > DRAFT_TTL) {
        localStorage.removeItem(DRAFT_KEY)
        return null
      }
      return draft
    } catch {
      return null
    }
  }

  const clearDraft = () => {
    localStorage.removeItem(DRAFT_KEY)
  }

  // ==================== 重置 ====================

  // Free File objects and blob URLs from rounds after report generation.
  // Call before navigating to /play to reduce memory pressure on iOS Safari.
  // Server URLs (image_urls, audio_url) and metadata are preserved.
  const releaseRoundFiles = () => {
    rounds.value.forEach((round) => {
      if (round.audioPreviewUrl) {
        URL.revokeObjectURL(round.audioPreviewUrl)
        round.audioPreviewUrl = undefined
      }
      round.imagePreviewUrls?.forEach((url) => URL.revokeObjectURL(url))
      round.imagePreviewUrls = []
      round.audioFile = null
      round.imageFiles = []
    })
  }

  // 重置所有数据
  const reset = () => {
    // 清理所有预览URLs
    rounds.value.forEach((round) => {
      if (round.audioPreviewUrl) {
        URL.revokeObjectURL(round.audioPreviewUrl)
      }
      round.imagePreviewUrls?.forEach((url) => URL.revokeObjectURL(url))
    })

    sessionId.value = generateUUID()
    rounds.value = []
    currentRoundIndex.value = 0
    reportData.value = null
    isProcessing.value = false
    preferredTemplate.value = null
    originalQuality.value = false
    autoPlayAudio.value = true
    nfcFullscreen.value = false
    savedShareId.value = null
    pendingGroupId.value = null
    pendingGroupName.value = null
    personalPinned.value = false
    authorDisplayName.value = ''
    clearCache()
  }

  // 重置当前轮次（用于重新录制）
  const resetCurrentRound = () => {
    if (currentRound.value) {
      if (currentRound.value.audioPreviewUrl) {
        URL.revokeObjectURL(currentRound.value.audioPreviewUrl)
      }
      currentRound.value.imagePreviewUrls?.forEach((url) => URL.revokeObjectURL(url))

      currentRound.value.audioFile = null
      currentRound.value.imageFiles = []
      currentRound.value.audioPreviewUrl = undefined
      currentRound.value.imagePreviewUrls = []
      currentRound.value.asr_text = undefined
      currentRound.value.audio_duration = undefined
      currentRound.value.image_tags = undefined
    }
    saveToCache()
  }

  // ==================== 初始化 ====================

  // 尝试从缓存恢复
  restoreFromCache()

  // 如果没有轮次，初始化第一个
  if (rounds.value.length === 0) {
    initNewRound()
  }

  return {
    // State
    sessionId,
    rounds,
    currentRoundIndex,
    currentRound,
    reportData,
    isProcessing,
    selectedStyle,       // 文风选择（StyleKey | null）
    preferredTemplate,   // 模板偏好（TemplateType | null，null = 自动）
    apiBaseUrl,
    pendingGroupId,      // 待加入群组 ID（邀请链接加入后设置）
    pendingGroupName,    // 待加入群组名称
    authorDisplayName,   // 自定义署名（留空=用户名，群组模式下显示）
    personalPinned,      // 是否同时显示在"我的画匣子" Tab
    originalQuality,     // 原图模式（图片不压缩、视频高码率）
    autoPlayAudio,       // 语音自动播放（默认 true）
    nfcFullscreen,       // NFC 展播模式（默认 false）
    savedShareId,        // 当前会话已保存的 share_id（防重复保存）

    // Computed
    totalRounds,
    hasUnprocessedRounds,
    allRoundsProcessed,

    // Actions
    initNewRound,
    setCurrentAudio,
    setCurrentImages,
    setCurrentText,
    analyzeImage,
    processCurrentRound,
    generateReport,
    saveShare,

    // Mock Actions（开发用）
    mockProcessCurrentRound,
    mockGenerateReport,

    // Cache
    saveToCache,
    restoreFromCache,
    clearCache,

    // Draft
    saveDraft,
    loadDraft,
    clearDraft,

    // Reset
    reset,
    resetCurrentRound,
    releaseRoundFiles
  }
})
