<script setup lang="ts">
import { ref, onUnmounted, watch, onMounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useCoupletStore } from '@/stores/couplet'
import { useThemeStore } from '@/stores/theme'
import { useAuthStore } from '@/stores/auth'
import { useLangStore } from '@/stores/lang'
import { useLightbox } from '@/composables/useLightbox'
import { API_BASE } from '@/constants/api'

// preset 绑定辅助函数
const bindActivePreset = async (shareId: string) => {
  const pendingPreset = localStorage.getItem('pianyu_active_preset')
  if (!pendingPreset || !shareId) return
  try {
    await fetch(`${API_BASE}/preset/${pendingPreset}/bind`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ share_id: shareId, bound_type: 'couplet' })
    })
    localStorage.removeItem('pianyu_active_preset')
  } catch (e) {
    console.warn('preset bind 失败，对联已保存', e)
  }
}

const router = useRouter()
const route = useRoute()
const coupletStore = useCoupletStore()
const themeStore = useThemeStore()
const authStore = useAuthStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// Lightbox（全屏查看图片）
const { isOpen: lbOpen, imgSrc: lbSrc, imgStyle: lbStyle, open: openLb, close: closeLb,
        onWheel: lbWheel, onTouchStart: lbTouchStart, onTouchMove: lbTouchMove,
        onTouchEnd: lbTouchEnd, onDblClick: lbDblClick } = useLightbox()

// 登录弹窗状态
const showAuthPanel = ref(false)
const authIsRegister = ref(false)
const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)

// 是否已登录
const isLoggedIn = computed(() => authStore.isLoggedIn)

// 自动保存完整春联（静默，不弹框）
// 已登录 → 保存到画匣子；未登录 → 先把文字数据写入 localStorage 供登录后关联
const autoSaveCouplet = async () => {
  if (coupletStore.gameState.step !== 'REVEAL') return
  if (coupletStore.coupletShareUrl) return  // 已保存，跳过

  if (!isLoggedIn.value) {
    // 未登录：先缓存到 localStorage（同画匣子的机制），首次完成时弹出登录提示
    const { topCouplet, bottomCouplet, horizontal, tagsA } = coupletStore.gameState
    if (topCouplet && bottomCouplet) {
      const alreadyCached = !!localStorage.getItem('pending_couplet')
      localStorage.setItem('pending_couplet', JSON.stringify({
        topCouplet, bottomCouplet, horizontal,
        tagsA, gameId: coupletStore.gameId,
        timestamp: Date.now()
      }))
      // 只在首次完成时弹登录面板（重复访问页面不重复弹）
      if (!alreadyCached) {
        showAuthPanel.value = true
      }
    }
    return
  }

  try {
    await coupletStore.saveCompleteCoupletToShares()
  } catch (err) {
    console.error('[春联自动保存失败]', err)
    // 静默失败，用户仍可手动点击"保存到画匣子"
  }
}

// 组件挂载时，检查URL中的gameId
onMounted(async () => {
  const gameId = route.params.gameId as string
  if (gameId) {
    // 记录挂载前 step，用于判断 startGuessB 是否真的改变了 step
    // （Pinia store 在路由切换时会持久化，若 step 已是 REVEAL 则 watch 不会触发）
    const stepBeforeLoad = coupletStore.gameState.step
    await coupletStore.startGuessB(gameId)
    // 若 step 在加载前已是 REVEAL（store 持久化状态），watch 不会触发，手动补一次保存
    if (stepBeforeLoad === 'REVEAL' && coupletStore.gameState.step === 'REVEAL') {
      await autoSaveCouplet()
    }
  }
})

// 文件输入 ref
const fileInputARef = ref<HTMLInputElement | null>(null)
const fileInputBRef = ref<HTMLInputElement | null>(null)

// 分享链接状态
const shareLink = ref<string>("")
const shareCopied = ref(false)

// 图片轮播状态
const currentImageIndex = ref(0)
const autoPlayInterval = ref<number | null>(null)

// 等待下联完成的轮询（用户A在 SHARE 步骤时，自动检测对方是否已完成）
const completionPollInterval = ref<number | null>(null)

const startCompletionPoll = () => {
  stopCompletionPoll()
  completionPollInterval.value = window.setInterval(async () => {
    const gid = coupletStore.gameState.id
    if (!gid || coupletStore.gameState.step !== 'SHARE') {
      stopCompletionPoll()
      return
    }
    try {
      const res = await fetch(`/api/couplet-game/${gid}`)
      if (!res.ok) return
      const data = await res.json()
      if (data?.data?.completed) {
        stopCompletionPoll()
        await coupletStore.startGuessB(gid)
      }
    } catch { /* 网络错误时静默忽略，下次再试 */ }
  }, 5000)
}

const stopCompletionPoll = () => {
  if (completionPollInterval.value) {
    clearInterval(completionPollInterval.value)
    completionPollInterval.value = null
  }
}

// 图片轮播控制
const prevImage = () => {
  currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  resetAutoPlay()
}

const nextImage = () => {
  currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  resetAutoPlay()
}

// 自动轮播
const startAutoPlay = () => {
  stopAutoPlay()
  autoPlayInterval.value = window.setInterval(() => {
    currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  }, 3000) // 每3秒切换一次
}

const stopAutoPlay = () => {
  if (autoPlayInterval.value) {
    clearInterval(autoPlayInterval.value)
    autoPlayInterval.value = null
  }
}

const resetAutoPlay = () => {
  stopAutoPlay()
  startAutoPlay()
}

// 组件卸载时清理定时器
onUnmounted(() => {
  stopAutoPlay()
  stopCompletionPoll()
  // 清理图片URL
  if (coupletStore.gameState.imageA) {
    URL.revokeObjectURL(coupletStore.gameState.imageA)
  }
  if (coupletStore.gameState.imageB) {
    URL.revokeObjectURL(coupletStore.gameState.imageB)
  }
})

// 打开文件选择器
const openFilePickerA = () => {
  fileInputARef.value?.click()
}

const openFilePickerB = () => {
  fileInputBRef.value?.click()
}

// 处理图片选择（用户A）
const handleImageSelectA = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !file.type.startsWith('image/')) return

  await coupletStore.handleUploadA(file)
}

// 处理图片选择（用户B）
const handleImageSelectB = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !file.type.startsWith('image/')) return

  await coupletStore.handleUploadB(file)
}

// 确认编辑（用户A）
const handleConfirm = async () => {
  await coupletStore.handleConfirmA()
}

// 确认编辑（用户B）
const handleConfirmB = async () => {
  await coupletStore.handleConfirmB()
}

// 添加标签
const handleAddTag = () => {
  coupletStore.addTag()
}

// 删除标签
const handleRemoveTag = (index: number) => {
  coupletStore.removeTag(index)
}

// 处理分享 - 直接使用对联游戏路由作为分享链接
const handleShare = async () => {
  // 对联游戏使用 /couplet-game/${gameId} 路由
  // 不需要调用后端 API，因为游戏数据已经保存到 localStorage
  const currentGameId = coupletStore.gameState.id
  shareLink.value = `${window.location.origin}/couplet-game/${currentGameId}`
  console.log('Share link generated:', shareLink.value)
  console.log('Current gameId:', currentGameId)
  // 开始轮询，等待对方完成下联后自动跳转到 REVEAL
  startCompletionPoll()
}

// 复制分享链接
const handleCopyLink = () => {
  if (!shareLink.value) return

  navigator.clipboard.writeText(shareLink.value).then(() => {
    shareCopied.value = true
    setTimeout(() => shareCopied.value = false, 2000)
  }).catch(() => {
    // 降级方案
    const input = document.createElement('input')
    input.value = shareLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    shareCopied.value = true
    setTimeout(() => shareCopied.value = false, 2000)
  })
}

// 返回主页
const handleBack = () => {
  router.push('/')
}

// 检查是否有待保存的对联数据
const checkPendingCouplet = () => {
  const pendingCouplet = localStorage.getItem('pending_couplet')
  return pendingCouplet ? JSON.parse(pendingCouplet) : null
}

// 清除待保存的对联数据
const clearPendingCouplet = () => {
  localStorage.removeItem('pending_couplet')
}

// 保存春联到画匣子
const handleSaveCouplet = async () => {
  // 检查用户是否登录
  if (!isLoggedIn.value) {
    // 未登录，将对联文字数据保存到 localStorage（不存图片，避免 quota 超限）
    const pendingData = {
      topCouplet: coupletStore.gameState.topCouplet,
      bottomCouplet: coupletStore.gameState.bottomCouplet,
      horizontal: coupletStore.gameState.horizontal,
      tagsA: coupletStore.gameState.tagsA,
      gameId: coupletStore.gameId,
      timestamp: Date.now()
    }
    localStorage.setItem('pending_couplet', JSON.stringify(pendingData))
    showAuthPanel.value = true
    return
  }

  // 已保存过，直接展示链接
  if (coupletStore.coupletShareUrl) {
    alert(tf('cg_saved_msg', coupletStore.coupletShareUrl))
    return
  }

  try {
    const saveResult = await coupletStore.saveCompleteCoupletToShares()
    if (saveResult) {
      await bindActivePreset(saveResult.shareId)
      alert(tf('cg_saved_msg', `${window.location.origin}${saveResult.shareUrl}`))
    } else {
      alert(t('cg_save_retry'))
    }
  } catch (err: any) {
    console.error('保存春联到画匣子失败:', err)
    alert(err.message || t('sm_save_failed'))
  }
}

// 快速登录/注册
const handleQuickAuth = async () => {
  authError.value = ''
  authLoading.value = true

  try {
    if (authIsRegister.value) {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthPanel.value = false
    authUsername.value = ''
    authPassword.value = ''

    // 登录后检查是否有待保存的对联
    const pendingCouplet = localStorage.getItem('pending_couplet')
    if (pendingCouplet) {
      try {
        const pendingData = JSON.parse(pendingCouplet)

        // 构造画匣子报告数据（图片由 gameId 对应的游戏数据提供，此处不嵌入）
        const reportData = {
          report_title: t('cg_report_title'),
          total_duration: 0,
          episodes: [{
            episode_id: 0,
            round_index: 0,
            template_id: "couplet" as const,
            audio_url: "",
            audio_start_time: 0,
            audio_duration: 0,
            images: [],
            image_transition: {
              type: "static" as const,
              interval: 0
            },
            copywriting: {
              h1: t('cg_report_h1'),
              h2: pendingData.tagsA?.join(' ') || '',
              body: `
上联：${pendingData.topCouplet}
下联：${pendingData.bottomCouplet}
横批：${pendingData.horizontal}
              `.trim()
            }
          }],
          report_style: "独白" as const
        }

        // 调用 API 保存画匣子
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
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
            storage_key: pendingData.gameId || ''
          })
        })

        if (response.ok) {
          const result = await response.json()
          console.log('对联保存成功:', result)
          const savedShareId = result.data?.share_id || ''
          if (savedShareId) await bindActivePreset(savedShareId)
          const gameUrl = pendingData.gameId
            ? `/couplet-game/${pendingData.gameId}`
            : (result.data?.share_url || '')
          alert(tf('cg_saved_link_msg', `${window.location.origin}${gameUrl}`))
          // 清除待保存数据
          localStorage.removeItem('pending_couplet')
        } else {
          console.error('保存失败:', response.status)
          alert(t('cg_login_save_failed'))
        }
      } catch (error) {
        console.error('登录后自动保存对联出错:', error)
        alert(t('cg_login_save_error'))
      }
    }
  } catch (error: any) {
    authError.value = error.message || t('sm_op_failed')
  } finally {
    authLoading.value = false
  }
}

// 重置游戏
const handleReset = () => {
  stopAutoPlay()
  coupletStore.reset()
  currentImageIndex.value = 0
}

// 分享春联（复制分享链接）
const handleShareCouplet = async () => {
  const shareUrlToShare = coupletStore.shareUrl || coupletStore.getShareUrl()

  try {
    await navigator.clipboard.writeText(shareUrlToShare)
    shareCopied.value = true
    setTimeout(() => shareCopied.value = false, 2000)
    alert(tf('cg_share_copied_msg', shareUrlToShare))
  } catch (err) {
    console.error('复制失败:', err)
    alert(t('cg_copy_failed'))
  }
}

// 监听游戏阶段变化，进入REVEAL时自动播放 + 自动保存
watch(() => coupletStore.gameState.step, async (newStep) => {
  if (newStep === 'REVEAL') {
    currentImageIndex.value = 0
    startAutoPlay()
    await autoSaveCouplet()
  } else {
    stopAutoPlay()
    currentImageIndex.value = 0
  }
})

// 清理
onUnmounted(() => {
  stopAutoPlay()
  stopCompletionPoll()
  if (coupletStore.gameState.imageA) {
    URL.revokeObjectURL(coupletStore.gameState.imageA)
  }
  if (coupletStore.gameState.imageB) {
    URL.revokeObjectURL(coupletStore.gameState.imageB)
  }
})
</script>

<template>
  <div class="couplet-game-root" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

    <!-- 加载状态 -->
    <div v-if="coupletStore.loading" class="loading-overlay">
      <div class="loading-content">
        <div class="spinner"></div>
        <p class="loading-text">
          {{
            coupletStore.gameState.step === 'UPLOAD_A'
              ? t('cg_gen_top')
              : coupletStore.gameState.step === 'GUESS_B'
                ? t('cg_gen_bottom')
                : coupletStore.gameState.step === 'PREVIEW_B'
                  ? t('cg_gen_bottom')
                  : t('cg_wait')
          }}
        </p>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-if="coupletStore.error" class="error-toast">
      {{ coupletStore.error }}
    </div>

    <!-- ==================== 阶段1: 用户A上传照片 ==================== -->
    <template v-if="coupletStore.gameState.step === 'UPLOAD_A'">
      <div class="game-container">
        <!-- 头部 -->
        <header class="game-header">
          <button @click="handleBack" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_start_challenge_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <!-- 上传区域 -->
        <div class="upload-area">
          <div class="upload-card" @click="openFilePickerA">
            <input
              ref="fileInputARef"
              type="file"
              accept="image/*"
              class="hidden-input"
              @change="handleImageSelectA"
            />
            <div class="upload-icon">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
            </div>
            <p class="upload-text">{{ t('cg_upload_spring_moment') }}</p>
            <p class="upload-hint">{{ t('cg_ai_gen_top') }}</p>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段1.5: 预览和编辑 ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'PREVIEW_A'">
      <div class="game-container">
        <!-- 头部 -->
        <header class="game-header">
          <button @click="handleReset" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_polish_top_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="preview-content">
          <!-- 图片预览 -->
          <div v-if="coupletStore.gameState.imageA" class="image-preview">
            <img :src="coupletStore.gameState.imageA" alt="Preview" />
          </div>

          <!-- 编辑表单 -->
          <div class="edit-form">
            <!-- 上联输入 -->
            <div class="form-group">
              <label class="form-label">{{ t('cg_top_couplet_label') }}</label>
              <div class="input-group">
                <div class="input-badge">{{ t('cg_badge_top') }}</div>
                <input
                  v-model="coupletStore.tempTopCouplet"
                  type="text"
                  class="input-field"
                  :placeholder="t('cg_top_couplet_placeholder')"
                  maxlength="9"
                />
              </div>
            </div>

            <!-- 标签输入 -->
            <div class="form-group">
              <label class="form-label">{{ t('cg_clue_label') }}</label>
              <div class="tags-list">
                <button
                  v-for="(tag, index) in coupletStore.tempTags"
                  :key="index"
                  @click="handleRemoveTag(index)"
                  class="tag-btn"
                >
                  {{ tag }}
                  <span class="tag-remove">×</span>
                </button>
              </div>
              <div class="tag-input-group">
                <input
                  v-model="coupletStore.newTagInput"
                  type="text"
                  class="tag-input"
                  :placeholder="t('cg_add_clue_placeholder')"
                  maxlength="6"
                  @keyup.enter="handleAddTag"
                />
                <button
                  @click="handleAddTag"
                  :disabled="!coupletStore.newTagInput.trim()"
                  class="add-tag-btn"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <!-- 确认按钮 -->
          <button @click="handleConfirm" class="confirm-btn">
            {{ t('cg_confirm_challenge') }}
          </button>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段2: 分享页面 ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'SHARE'">
      <div class="game-container">
        <header class="game-header">
          <button @click="handleReset" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_share_challenge_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="share-content">
          <!-- 谜面卡片 -->
          <div class="riddle-card">
            <div class="riddle-badge">{{ t('cg_riddle_badge') }}</div>
            <h2 class="riddle-title">{{ t('cg_spring_clues') }}</h2>
            <div class="riddle-tags">
              <div
                v-for="(tag, index) in coupletStore.gameState.tagsA"
                :key="index"
                class="riddle-tag"
              >
                {{ tag }}
              </div>
            </div>
            <p class="riddle-hint">
              {{ t('cg_riddle_hint_1') }}<br />
              {{ t('cg_riddle_hint_2') }}
            </p>
          </div>

          <!-- 分享按钮 -->
          <button v-if="!shareLink" @click="handleShare" class="share-btn">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            <span>{{ t('cg_send_to_friend') }}</span>
          </button>

          <!-- 分享链接区域 -->
          <div v-if="shareLink" class="share-link-area">
            <div class="link-display">
              <span class="link-text">{{ shareLink }}</span>
            </div>
            <button @click="handleCopyLink" class="copy-btn" :class="{ copied: shareCopied }">
              <svg v-if="!shareCopied" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{{ shareCopied ? t('btn_copied') : t('btn_copy_link') }}</span>
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段2.5: 查看线索（用户B打开链接后首先看到） ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'VIEW_HINTS'">
      <div class="game-container">
        <header class="game-header">
          <button @click="handleBack" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_couplet_challenge_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="guess-content">
          <!-- 谜面卡片 - 只显示线索，不显示上联 -->
          <div class="riddle-card-small">
            <div class="riddle-header">
              <div class="riddle-title-small">{{ t('cg_friend_challenge') }}</div>
            </div>
            <div class="riddle-tags-section">
              <div class="riddle-label-small">{{ t('cg_clue_small_label') }}</div>
              <div class="riddle-tags-small">
                <div
                  v-for="(tag, index) in coupletStore.gameState.tagsA"
                  :key="index"
                  class="riddle-tag-small"
                >
                  {{ tag }}
                </div>
              </div>
            </div>
            <p class="riddle-hint-small">{{ t('cg_ai_gen_bottom_hint') }}</p>
          </div>

          <!-- 开始按钮 -->
          <button @click="coupletStore.enterGuessB" class="confirm-btn">
            {{ t('cg_start_guessing') }}
          </button>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段3: 用户B猜测 ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'GUESS_B'">
      <div class="game-container">
        <header class="game-header">
          <button @click="handleBack" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_guess_b_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="guess-content">
          <!-- 谜面卡片 - 显示上联和线索 -->
          <div class="riddle-card-small">
            <div class="riddle-header">
              <div class="riddle-title-small">{{ t('cg_top_couplet_small') }}</div>
              <div class="top-couplet-small">
                {{ coupletStore.gameState.topCouplet }}
              </div>
            </div>
            <div class="riddle-tags-section">
              <div class="riddle-label-small">{{ t('cg_clue_small_label') }}</div>
              <div class="riddle-tags-small">
                <div
                  v-for="(tag, index) in coupletStore.gameState.tagsA"
                  :key="index"
                  class="riddle-tag-small"
                >
                  {{ tag }}
                </div>
              </div>
            </div>
            <p class="riddle-hint-small">{{ t('cg_upload_photo_hint') }}</p>
          </div>

          <!-- 上传区域 -->
          <div class="upload-area">
            <div class="upload-card" @click="openFilePickerB">
              <input
                ref="fileInputBRef"
                type="file"
                accept="image/*"
                class="hidden-input"
                @change="handleImageSelectB"
              />
              <div class="upload-icon">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15l-5-5L5 21" />
                </svg>
              </div>
              <p class="upload-text">{{ t('cg_upload_photo_btn') }}</p>
              <p class="upload-hint">{{ t('cg_ai_gen_from_photo') }}</p>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段3.5: 预览和编辑下联 ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'PREVIEW_B'">
      <div class="game-container">
        <!-- 头部 -->
        <header class="game-header">
          <button @click="handleReset" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_polish_bottom_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="preview-content">
          <!-- 图片预览 -->
          <div v-if="coupletStore.gameState.imageB" class="image-preview">
            <img :src="coupletStore.gameState.imageB" alt="Preview" />
          </div>

          <!-- 上联预览（只读） -->
          <div class="preview-couplet">
            <div class="preview-couplet-label">{{ t('cg_top_couplet_small') }}</div>
            <div class="preview-couplet-text">
              {{ coupletStore.gameState.topCouplet }}
            </div>
          </div>

          <!-- 编辑表单 -->
          <div class="edit-form">
            <!-- 下联输入 -->
            <div class="form-group">
              <label class="form-label">{{ t('cg_bottom_couplet_label') }}</label>
              <div class="input-group">
                <div class="input-badge">{{ t('cg_badge_bottom') }}</div>
                <input
                  v-model="coupletStore.tempBottomCouplet"
                  type="text"
                  class="input-field"
                  :placeholder="t('cg_bottom_couplet_placeholder')"
                  maxlength="9"
                />
              </div>
            </div>

            <!-- 横批输入 -->
            <div class="form-group">
              <label class="form-label">{{ t('cg_horizontal_label') }}</label>
              <div class="input-group">
                <div class="input-badge">{{ t('cg_badge_horizontal') }}</div>
                <input
                  v-model="coupletStore.tempHorizontal"
                  type="text"
                  class="input-field"
                  :placeholder="t('cg_horizontal_placeholder')"
                  maxlength="8"
                />
              </div>
            </div>
          </div>

          <!-- 确认按钮 -->
          <button @click="handleConfirmB" class="confirm-btn">
            {{ t('cg_complete_couplet') }}
          </button>
        </div>
      </div>
    </template>

    <!-- ==================== 阶段4: 揭示结果 ==================== -->
    <template v-else-if="coupletStore.gameState.step === 'REVEAL'">
      <div class="game-container">
        <header class="game-header">
          <button @click="handleBack" class="back-btn">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h1 class="game-title">{{ t('cg_reveal_title') }}</h1>
          <div class="spacer"></div>
        </header>

        <div class="reveal-content">
          <!-- 传统春联展示区域 -->
          <div class="traditional-couplet-container">
            <!-- 横批 -->
            <div class="couplet-horizontal">
              <div class="horizontal-paper">
                {{ coupletStore.gameState.horizontal }}
              </div>
            </div>

            <!-- 主体：上联区域 + 照片区 + 下联区域 -->
            <div class="couplet-body">
              <!-- 左侧：下联区域 -->
              <div class="couplet-side left-side">
                <div class="couplet-paper vertical-text">
                  {{ coupletStore.gameState.bottomCouplet }}
                </div>
              </div>

              <!-- 中间：照片轮播（主要展示区） -->
              <div class="photo-slider-container">
                <div class="photo-slider" :class="{ 'slide-left': currentImageIndex === 0, 'slide-right': currentImageIndex === 1 }">
                  <!-- 照片A -->
                  <div class="photo-slide photo-a" v-if="coupletStore.gameState.imageA">
                    <img :src="coupletStore.gameState.imageA" alt="Photo A" @click.stop="openLb(coupletStore.gameState.imageA!)" style="cursor:zoom-in" />
                  </div>
                  <!-- 照片B -->
                  <div class="photo-slide photo-b" v-if="coupletStore.gameState.imageB">
                    <img :src="coupletStore.gameState.imageB" alt="Photo B" @click.stop="openLb(coupletStore.gameState.imageB!)" style="cursor:zoom-in" />
                  </div>
                </div>

                <!-- 左右箭头 -->
                <button @click="prevImage" class="slider-arrow arrow-left">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button @click="nextImage" class="slider-arrow arrow-right">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>

                <!-- 指示器 -->
                <div class="slider-indicators">
                  <div
                    class="indicator"
                    :class="{ active: currentImageIndex === 0 }"
                    @click="currentImageIndex = 0"
                  ></div>
                  <div
                    class="indicator"
                    :class="{ active: currentImageIndex === 1 }"
                    @click="currentImageIndex = 1"
                  ></div>
                </div>
              </div>

              <!-- 右侧：上联 -->
              <div class="couplet-side right-side">
                <div class="couplet-paper vertical-text">
                  {{ coupletStore.gameState.topCouplet }}
                </div>
              </div>
            </div>
          </div>

          <!-- 操作按钮 -->
          <div class="action-buttons">
            <button @click="handleSaveCouplet" class="save-btn">
              {{ t('cg_save_to_memory') }}
            </button>
            <button @click="handleShareCouplet" class="my-shares-btn">
              {{ t('cg_share_couplet') }}
            </button>
            <button @click="handleReset" class="reset-btn">
              {{ t('cg_play_again') }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- 登录/注册面板 -->
    <div v-if="showAuthPanel" class="auth-overlay" @click.self="showAuthPanel = false">
      <div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
        <div class="auth-tabs">
          <button :class="{ active: !authIsRegister }" @click="authIsRegister = false; authError = ''">{{ t('share_login') }}</button>
          <button :class="{ active: authIsRegister }" @click="authIsRegister = true; authError = ''">{{ t('share_register') }}</button>
        </div>
        <input v-model="authUsername" type="text" :placeholder="t('share_username')" class="auth-input" @keyup.enter="handleQuickAuth" />
        <input v-model="authPassword" type="password" :placeholder="t('share_password')" class="auth-input" @keyup.enter="handleQuickAuth" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <button @click="handleQuickAuth" :disabled="authLoading" class="auth-submit-btn">
          {{ authLoading ? t('share_processing') : (authIsRegister ? t('share_register') : t('share_login')) }}
        </button>
      </div>
    </div>

  <!-- Lightbox 全屏查看图片 -->
  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click="closeLb()" @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart" @touchmove.prevent="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @click.stop @touchend.stop @dblclick="lbDblClick" />
      <button class="lb-close" @click.stop="closeLb()"><SvgIcon name="close" size="1.2em" /></button>
    </div>
  </Teleport>
</div>
</template>

<style scoped>
@import '../styles/CoupletGameView.css';
</style>
