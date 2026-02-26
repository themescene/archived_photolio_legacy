<script setup lang="ts">
import { ref, onUnmounted, watch, onMounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useCoupletStore } from '@/stores/couplet'
import { useThemeStore } from '@/stores/theme'
import { useAuthStore } from '@/stores/auth'
import { useLightbox } from '@/composables/useLightbox'

const router = useRouter()
const route = useRoute()
const coupletStore = useCoupletStore()
const themeStore = useThemeStore()
const authStore = useAuthStore()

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

// 组件挂载时，检查URL中的gameId
onMounted(() => {
  const gameId = route.params.gameId as string
  if (gameId) {
    coupletStore.startGuessB(gameId)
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

// 保存春联到片语集
const handleSaveCouplet = async () => {
  // 检查用户是否登录
  if (!isLoggedIn.value) {
    // 未登录，将对联数据保存到 localStorage，然后显示登录弹窗
    const pendingData = {
      topCouplet: coupletStore.gameState.topCouplet,
      bottomCouplet: coupletStore.gameState.bottomCouplet,
      horizontal: coupletStore.gameState.horizontal,
      imageA: coupletStore.gameState.imageA,
      imageB: coupletStore.gameState.imageB,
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
    alert(`春联已保存到片语集！\n\n访问地址：\n${coupletStore.coupletShareUrl}`)
    return
  }

  try {
    const saveResult = await coupletStore.saveCompleteCoupletToShares()
    if (saveResult) {
      alert(`春联已保存到片语集！\n\n访问地址：\n${window.location.origin}${saveResult.shareUrl}`)
    } else {
      alert('保存失败，请重试')
    }
  } catch (err: any) {
    console.error('保存春联到片语集失败:', err)
    alert(err.message || '保存失败')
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

        // 构造片语报告数据
        const reportData = {
          report_title: "春节对联",
          total_duration: 0,
          episodes: [{
            episode_id: 0,
            round_index: 0,
            template_id: "couplet" as const,
            audio_url: "",
            audio_start_time: 0,
            audio_duration: 0,
            images: [pendingData.imageA || '', pendingData.imageB || ''].filter(img => img),
            image_transition: {
              type: "static" as const,
              interval: 0
            },
            copywriting: {
              h1: "春联",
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

        // 调用 API 保存片语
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
            cover_thumbnail: pendingData.imageA || '',
            storage_key: pendingData.gameId || ''
          })
        })

        if (response.ok) {
          const result = await response.json()
          console.log('对联保存成功:', result)
          const gameUrl = pendingData.gameId
            ? `/couplet-game/${pendingData.gameId}`
            : (result.data?.share_url || '')
          alert(`对联已保存！\n分享链接：${window.location.origin}${gameUrl}`)
          // 清除待保存数据
          localStorage.removeItem('pending_couplet')
        } else {
          console.error('保存失败:', response.status)
          alert('登录成功，但保存对联失败，请稍后手动保存')
        }
      } catch (error) {
        console.error('登录后自动保存对联出错:', error)
        alert('登录成功，但保存对联时出错，请手动保存')
      }
    }
  } catch (error: any) {
    authError.value = error.message || '操作失败'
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
    alert(`分享链接已复制！\n${shareUrlToShare}`)
  } catch (err) {
    console.error('复制失败:', err)
    alert('复制失败，请手动复制')
  }
}

// 监听游戏阶段变化，进入REVEAL时自动播放
watch(() => coupletStore.gameState.step, (newStep) => {
  if (newStep === 'REVEAL') {
    currentImageIndex.value = 0
    startAutoPlay()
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
              ? '正在生成上联...'
              : coupletStore.gameState.step === 'GUESS_B'
                ? '正在生成下联...'
                : coupletStore.gameState.step === 'PREVIEW_B'
                  ? '正在生成下联...'
                  : '请稍候...'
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
          <h1 class="game-title">发起春联挑战</h1>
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
            <p class="upload-text">上传春节时刻</p>
            <p class="upload-hint">AI 将自动生成上联</p>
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
          <h1 class="game-title">润色我的出题</h1>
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
              <label class="form-label">上联（朋友上传图片后可见）</label>
              <div class="input-group">
                <div class="input-badge">上</div>
                <input
                  v-model="coupletStore.tempTopCouplet"
                  type="text"
                  class="input-field"
                  placeholder="请输入上联"
                  maxlength="9"
                />
              </div>
            </div>

            <!-- 标签输入 -->
            <div class="form-group">
              <label class="form-label">谜面线索</label>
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
                  placeholder="添加新线索..."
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
            确认出题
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
          <h1 class="game-title">分享挑战</h1>
          <div class="spacer"></div>
        </header>

        <div class="share-content">
          <!-- 谜面卡片 -->
          <div class="riddle-card">
            <div class="riddle-badge">谜</div>
            <h2 class="riddle-title">— 春节线索 —</h2>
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
              谜底藏在你的相册里<br />
              拍一张照片来对下联吧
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
            <span>发给朋友猜一猜</span>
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
              <span>{{ shareCopied ? '已复制' : '复制链接' }}</span>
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
          <h1 class="game-title">春联挑战</h1>
          <div class="spacer"></div>
        </header>

        <div class="guess-content">
          <!-- 谜面卡片 - 只显示线索，不显示上联 -->
          <div class="riddle-card-small">
            <div class="riddle-header">
              <div class="riddle-title-small">朋友给你出了个春联</div>
            </div>
            <div class="riddle-tags-section">
              <div class="riddle-label-small">线索</div>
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
            <p class="riddle-hint-small">找一张符合线索的照片，AI 将帮你生成下联</p>
          </div>

          <!-- 开始按钮 -->
          <button @click="coupletStore.enterGuessB" class="confirm-btn">
            开始对下联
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
          <h1 class="game-title">对下联</h1>
          <div class="spacer"></div>
        </header>

        <div class="guess-content">
          <!-- 谜面卡片 - 显示上联和线索 -->
          <div class="riddle-card-small">
            <div class="riddle-header">
              <div class="riddle-title-small">上联</div>
              <div class="top-couplet-small">
                {{ coupletStore.gameState.topCouplet }}
              </div>
            </div>
            <div class="riddle-tags-section">
              <div class="riddle-label-small">线索</div>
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
            <p class="riddle-hint-small">上传照片，AI 根据上联和照片生成下联</p>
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
              <p class="upload-text">上传照片对下联</p>
              <p class="upload-hint">AI 将根据照片和上联生成下联</p>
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
          <h1 class="game-title">润色我的下联</h1>
          <div class="spacer"></div>
        </header>

        <div class="preview-content">
          <!-- 图片预览 -->
          <div v-if="coupletStore.gameState.imageB" class="image-preview">
            <img :src="coupletStore.gameState.imageB" alt="Preview" />
          </div>

          <!-- 上联预览（只读） -->
          <div class="preview-couplet">
            <div class="preview-couplet-label">上联</div>
            <div class="preview-couplet-text">
              {{ coupletStore.gameState.topCouplet }}
            </div>
          </div>

          <!-- 编辑表单 -->
          <div class="edit-form">
            <!-- 下联输入 -->
            <div class="form-group">
              <label class="form-label">下联</label>
              <div class="input-group">
                <div class="input-badge">下</div>
                <input
                  v-model="coupletStore.tempBottomCouplet"
                  type="text"
                  class="input-field"
                  placeholder="请输入下联"
                  maxlength="9"
                />
              </div>
            </div>

            <!-- 横批输入 -->
            <div class="form-group">
              <label class="form-label">横批</label>
              <div class="input-group">
                <div class="input-badge">横</div>
                <input
                  v-model="coupletStore.tempHorizontal"
                  type="text"
                  class="input-field"
                  placeholder="请输入横批"
                  maxlength="8"
                />
              </div>
            </div>
          </div>

          <!-- 确认按钮 -->
          <button @click="handleConfirmB" class="confirm-btn">
            完成春联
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
          <h1 class="game-title">春联完成</h1>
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
              保存到片语集
            </button>
            <button @click="handleShareCouplet" class="my-shares-btn">
              分享春联
            </button>
            <button @click="handleReset" class="reset-btn">
              再来一副
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- 登录/注册面板 -->
    <div v-if="showAuthPanel" class="auth-overlay" @click.self="showAuthPanel = false">
      <div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
        <div class="auth-tabs">
          <button :class="{ active: !authIsRegister }" @click="authIsRegister = false; authError = ''">登录</button>
          <button :class="{ active: authIsRegister }" @click="authIsRegister = true; authError = ''">注册</button>
        </div>
        <input v-model="authUsername" type="text" placeholder="用户名" class="auth-input" @keyup.enter="handleQuickAuth" />
        <input v-model="authPassword" type="password" placeholder="密码" class="auth-input" @keyup.enter="handleQuickAuth" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <button @click="handleQuickAuth" :disabled="authLoading" class="auth-submit-btn">
          {{ authLoading ? '处理中...' : (authIsRegister ? '注册' : '登录') }}
        </button>
      </div>
    </div>

  <!-- Lightbox 全屏查看图片 -->
  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click="closeLb()" @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart" @touchmove.prevent="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @click.stop @touchend.stop @dblclick="lbDblClick" />
      <button class="lb-close" @click.stop="closeLb()">✕</button>
    </div>
  </Teleport>
</div>
</template>

<style scoped>
/* ==================== 基础容器 ==================== */
.couplet-game-root {
  min-height: 100vh;
  width: 100%;
  position: relative;
  background: linear-gradient(135deg, #AA381E 0%, #C41E3A 100%);
  color: #FFD700;
  font-family: system-ui, -apple-system, sans-serif;
}

.is-dark .couplet-game-root {
  background: linear-gradient(135deg, #5a1a0a 0%, #7a0f1a 100%);
}

/* ==================== 游戏容器 ==================== */
.game-container {
  max-width: 600px;
  margin: 0 auto;
  padding: 0 1rem;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* ==================== 头部 ==================== */
.game-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.5rem 0;
}

.back-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 215, 0, 0.1);
  border: 1px solid rgba(255, 215, 0, 0.3);
  color: #FFD700;
  cursor: pointer;
  transition: all 0.2s;
}

.back-btn:hover {
  background: rgba(255, 215, 0, 0.2);
}

.game-title {
  flex: 1;
  text-align: center;
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.spacer {
  width: 44px;
}

/* ==================== 上传区域 ==================== */
.upload-area {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem 0;
}

.upload-card {
  width: 100%;
  aspect-ratio: 3/4;
  border: 3px dashed rgba(255, 215, 0, 0.5);
  border-radius: 2rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition: all 0.3s;
}

.upload-card:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 215, 0, 0.8);
  transform: scale(1.02);
}

.upload-card:active {
  transform: scale(0.98);
}

.hidden-input {
  display: none;
}

.upload-icon {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: #FFD700;
  color: #AA381E;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 1rem;
  box-shadow: 0 0 30px rgba(255, 215, 0, 0.4);
}

.upload-text {
  font-size: 1.25rem;
  font-weight: 600;
  color: #FFD700;
  margin-bottom: 0.5rem;
}

.upload-hint {
  font-size: 0.9rem;
  color: rgba(255, 215, 0, 0.6);
}

/* ==================== 预览编辑 ==================== */
.preview-content {
  flex: 1;
  padding: 1rem 0 2rem 0;
}

.image-preview {
  width: 100%;
  aspect-ratio: 4/3;
  border-radius: 1.5rem;
  overflow: hidden;
  margin-bottom: 1.5rem;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
}

.image-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.edit-form {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-label {
  font-size: 0.9rem;
  font-weight: 600;
  color: rgba(255, 215, 0, 0.8);
}

.input-group {
  display: flex;
  align-items: center;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 215, 0, 0.3);
  border-radius: 1rem;
  padding: 0.75rem 1rem;
  gap: 0.75rem;
}

.input-badge {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #FFD700;
  color: #AA381E;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  flex-shrink: 0;
}

.input-field {
  flex: 1;
  background: transparent;
  border: none;
  color: #FFD700;
  font-size: 1.1rem;
  font-family: serif;
  letter-spacing: 0.1em;
  outline: none;
}

.input-field::placeholder {
  color: rgba(255, 215, 0, 0.3);
}

/* ==================== 标签 ==================== */
.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.tag-btn {
  padding: 0.5rem 1rem;
  background: rgba(255, 215, 0, 0.1);
  border: 1px solid rgba(255, 215, 0, 0.3);
  border-radius: 0.75rem;
  color: #FFD700;
  font-size: 0.9rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  transition: all 0.2s;
}

.tag-btn:hover {
  background: rgba(255, 215, 0, 0.2);
}

.tag-btn:active {
  transform: scale(0.95);
}

.tag-remove {
  opacity: 0.5;
  font-size: 1.2em;
}

.tag-input-group {
  display: flex;
  gap: 0.5rem;
}

.tag-input {
  flex: 1;
  padding: 0.75rem 1rem;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 215, 0, 0.3);
  border-radius: 0.75rem;
  color: #FFD700;
  font-size: 0.9rem;
  outline: none;
}

.tag-input::placeholder {
  color: rgba(255, 215, 0, 0.3);
}

.add-tag-btn {
  width: 40px;
  height: 40px;
  border-radius: 0.5rem;
  background: #FFD700;
  color: #AA381E;
  border: none;
  font-size: 1.2rem;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.2s;
}

.add-tag-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

/* ==================== 确认按钮 ==================== */
.confirm-btn {
  width: 100%;
  padding: 1rem;
  margin-top: 1rem;
  background: #FFD700;
  color: #AA381E;
  border: none;
  border-radius: 1rem;
  font-size: 1.1rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s;
}

.confirm-btn:active {
  transform: scale(0.98);
}

/* ==================== 预览上联样式 ==================== */
.preview-couplet {
  background: rgba(255, 215, 0, 0.1);
  border: 2px solid rgba(255, 215, 0, 0.4);
  border-radius: 1rem;
  padding: 1rem 1.5rem;
  margin-bottom: 1.5rem;
}

.preview-couplet-label {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(255, 215, 0, 0.6);
  margin-bottom: 0.5rem;
}

.preview-couplet-text {
  font-size: 1.3rem;
  font-weight: 700;
  font-family: serif;
  color: #FFD700;
  letter-spacing: 0.1em;
  text-align: center;
}

/* ==================== 分享内容 ==================== */
.share-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
}

.riddle-card {
  width: 100%;
  max-width: 400px;
  background: rgba(196, 30, 58, 0.8);
  border: 2px solid #FFD700;
  border-radius: 1.5rem;
  padding: 2rem;
  position: relative;
  margin-bottom: 2rem;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
}

.riddle-badge {
  position: absolute;
  top: -2rem;
  left: 50%;
  transform: translateX(-50%);
  width: 4rem;
  height: 4rem;
  border-radius: 50%;
  background: #FFD700;
  color: #AA381E;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  font-weight: 700;
  font-family: serif;
  border: 4px solid #C41E3A;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.riddle-title {
  text-align: center;
  font-size: 1.2rem;
  font-weight: 700;
  margin-bottom: 1.5rem;
  letter-spacing: 0.2em;
  opacity: 0.8;
}

.riddle-tags {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.riddle-tag {
  padding: 0.75rem;
  background: rgba(153, 27, 27, 0.8);
  color: #FFD700;
  text-align: center;
  border-radius: 0.75rem;
  font-weight: 600;
  font-family: serif;
  font-size: 1rem;
}

.riddle-hint {
  text-align: center;
  font-size: 0.9rem;
  color: rgba(255, 215, 0, 0.6);
  line-height: 1.6;
}

/* ==================== GUESS_B 阶段：小谜面卡片 ==================== */
.riddle-card-small {
  width: 100%;
  background: rgba(196, 30, 58, 0.8);
  border: 2px solid #FFD700;
  border-radius: 1.5rem;
  padding: 1.5rem;
  margin-bottom: 2rem;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
}

.riddle-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
}

.riddle-title-small {
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(255, 215, 0, 0.7);
}

.top-couplet-small {
  font-size: 1.8rem;
  font-weight: 700;
  font-family: serif;
  color: #FFD700;
  letter-spacing: 0.1em;
}

.riddle-tags-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.riddle-label-small {
  font-size: 0.8rem;
  font-weight: 600;
  color: rgba(255, 215, 0, 0.7);
}

.riddle-tags-small {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.75rem;
}

.riddle-tag-small {
  padding: 0.5rem 0.75rem;
  background: rgba(153, 27, 27, 0.7);
  color: #FFD700;
  text-align: center;
  border-radius: 0.5rem;
  font-weight: 600;
  font-family: serif;
  font-size: 0.9rem;
}

.riddle-hint-small {
  text-align: center;
  font-size: 0.85rem;
  color: rgba(255, 215, 0, 0.6);
  margin-top: 1rem;
  line-height: 1.5;
}

.share-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 1rem 2rem;
  background: #FFD700;
  color: #AA381E;
  border: none;
  border-radius: 3rem;
  font-size: 1.1rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s;
  box-shadow: 0 4px 20px rgba(255, 215, 0, 0.3);
}

.share-btn:active {
  transform: scale(0.98);
}

/* ==================== 分享链接区域 ==================== */
.share-link-area {
  width: 100%;
  max-width: 400px;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-top: 1rem;
}

.link-display {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 215, 0, 0.3);
  border-radius: 1rem;
  padding: 1rem 1.25rem;
  overflow: hidden;
}

.link-text {
  color: #FFD700;
  font-size: 0.9rem;
  font-family: monospace;
  word-break: break-all;
  display: block;
}

.copy-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.875rem 1.5rem;
  background: rgba(255, 215, 0, 0.1);
  border: 2px solid #FFD700;
  border-radius: 1rem;
  color: #FFD700;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.copy-btn:hover {
  background: rgba(255, 215, 0, 0.2);
}

.copy-btn:active {
  transform: scale(0.98);
}

.copy-btn.copied {
  background: #FFD700;
  color: #AA381E;
}

.copy-btn.copied:hover {
  background: rgba(255, 215, 0, 0.9);
}

/* ==================== 猜测内容 ==================== */
.guess-content {
  flex: 1;
  padding: 1rem 0 2rem 0;
}

.top-couplet-display {
  background: rgba(255, 255, 255, 0.1);
  border: 2px solid rgba(255, 215, 0, 0.3);
  border-radius: 1.5rem;
  padding: 1.5rem;
  margin-bottom: 2rem;
}

/* ==================== 揭示结果 ==================== */
.reveal-content {
  flex: 1;
  padding: 1rem 0 2rem 0;
  display: flex;
  flex-direction: column;
}

/* ==================== 传统春联容器 ==================== */
.traditional-couplet-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-bottom: 2rem;
}

/* ==================== 横批 ==================== */
.couplet-horizontal {
  display: flex;
  justify-content: center;
  padding: 0 1rem;
}

.horizontal-paper {
  background: linear-gradient(180deg, #C41E3A 0%, #AA381E 100%);
  color: #FFD700;
  font-size: 1.8rem;
  font-weight: 700;
  font-family: 'SimSun', 'STSong', serif;
  letter-spacing: 0.3em;
  padding: 0.8rem 2rem;
  border-radius: 0.5rem;
  border: 3px solid #FFD700;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.3),
    inset 0 1px 2px rgba(255, 215, 0, 0.2);
  text-align: center;
  writing-mode: horizontal-tb;
}

/* ==================== 春联主体 ==================== */
.couplet-body {
  display: flex;
  gap: 1rem;
  padding: 0 1rem;
  flex: 1;
  align-items: stretch;
}

/* ==================== 左右对联 ==================== */
.couplet-side {
  flex: 0 0 80px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
}

/* 侧边照片 */
.side-photo {
  width: 100%;
  aspect-ratio: 3/4;
  border-radius: 0.5rem;
  overflow: hidden;
  border: 2px solid rgba(255, 215, 0, 0.3);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.side-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.couplet-paper {
  background: linear-gradient(180deg, #C41E3A 0%, #AA381E 100%);
  color: #FFD700;
  font-size: 1.4rem;
  font-weight: 700;
  font-family: 'SimSun', 'STSong', 'Noto Serif SC', serif;
  letter-spacing: 0.15em;
  padding: 1.5rem 0.8rem;
  border: 2px solid #FFD700;
  border-radius: 0.3rem;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.3),
    inset 0 1px 2px rgba(255, 215, 0, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  writing-mode: vertical-rl;
  text-orientation: upright;
  line-height: 1.8;
}

.left-side .couplet-paper {
  border-top-left-radius: 0.5rem;
  border-bottom-left-radius: 0.5rem;
}

.right-side .couplet-paper {
  border-top-right-radius: 0.5rem;
  border-bottom-right-radius: 0.5rem;
}

/* ==================== 照片轮播容器 ==================== */
.photo-slider-container {
  flex: 1;
  position: relative;
  background: rgba(0, 0, 0, 0.3);
  border: 2px solid rgba(255, 215, 0, 0.3);
  border-radius: 1rem;
  overflow: hidden;
  min-height: 300px;
}

.photo-slider {
  position: relative;
  width: 200%;
  height: 100%;
  display: flex;
  transition: transform 0.5s ease-in-out;
}

.photo-slider.slide-left {
  transform: translateX(0);
}

.photo-slider.slide-right {
  transform: translateX(-50%);
}

.photo-slide {
  width: 50%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.photo-slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ==================== 照片轮播箭头 ==================== */
.slider-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(255, 215, 0, 0.2);
  border: 2px solid rgba(255, 215, 0, 0.5);
  color: #FFD700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  z-index: 10;
}

.slider-arrow:hover {
  background: rgba(255, 215, 0, 0.3);
}

.slider-arrow:active {
  transform: translateY(-50%) scale(0.95);
}

.arrow-left {
  left: 0.5rem;
}

.arrow-right {
  right: 0.5rem;
}

/* ==================== 照片轮播指示器 ==================== */
.slider-indicators {
  position: absolute;
  bottom: 1rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 0.5rem;
  z-index: 10;
}

.slider-indicators .indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(255, 215, 0, 0.3);
  cursor: pointer;
  transition: all 0.2s;
}

.slider-indicators .indicator:hover {
  background: rgba(255, 215, 0, 0.5);
}

.slider-indicators .indicator.active {
  background: #FFD700;
  width: 24px;
  border-radius: 1rem;
}

/* ==================== 加载遮罩 ==================== */
.loading-overlay {
  position: fixed;
  inset: 0;
  background: rgba(170, 56, 30, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.loading-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

/* ==================== 操作按钮 ==================== */
.action-buttons {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: 400px;
  margin: 0 auto;
}

.save-btn {
  width: 100%;
  padding: 1rem;
  background: #FFD700;
  color: #AA381E;
  border: none;
  border-radius: 1rem;
  font-size: 1.1rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s;
  box-shadow: 0 4px 12px rgba(255, 215, 0, 0.3);
}

.save-btn:active {
  transform: scale(0.98);
}

.reset-btn {
  width: 100%;
  padding: 1rem;
  background: transparent;
  color: #FFD700;
  border: 2px solid rgba(255, 215, 0, 0.5);
  border-radius: 1rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.reset-btn:hover {
  background: rgba(255, 215, 0, 0.1);
}

.my-shares-btn {
  width: 100%;
  padding: 1rem;
  background: rgba(255, 215, 0, 0.1);
  color: #FFD700;
  border: 2px solid rgba(255, 215, 0, 0.4);
  border-radius: 1rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.my-shares-btn:hover {
  background: rgba(255, 215, 0, 0.2);
  border-color: rgba(255, 215, 0, 0.6);
}

.spinner {
  width: 4rem;
  height: 4rem;
  border: 4px solid rgba(255, 215, 0, 0.2);
  border-top-color: #FFD700;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.loading-text {
  font-size: 1.2rem;
  font-weight: 600;
  color: #FFD700;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

/* ==================== 错误提示 ==================== */
.error-toast {
  position: fixed;
  top: 1rem;
  left: 50%;
  transform: translateX(-50%);
  background: #ff4d4f;
  color: white;
  padding: 0.75rem 1.5rem;
  border-radius: 0.75rem;
  font-size: 0.9rem;
  z-index: 1001;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  animation: slideDown 0.3s ease-out;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translate(-50%, -20px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

/* ==================== 登录/注册面板 ==================== */
.auth-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(5px);
}

.auth-panel {
  width: 320px;
  max-width: 90vw;
  padding: 30px;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
}

.auth-panel.is-dark {
  background: rgba(30, 30, 30, 0.95);
  color: white;
}

.auth-panel.is-light {
  background: white;
  color: #333;
}

.auth-tabs {
  display: flex;
  gap: 10px;
  margin-bottom: 20px;
  justify-content: center;
}

.auth-tabs button {
  flex: 1;
  padding: 10px 0;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.5);
  cursor: pointer;
  font-size: 15px;
  transition: all 0.3s;
}

.auth-tabs button:hover {
  color: rgba(255, 255, 255, 0.8);
}

.auth-tabs button.active {
  opacity: 1;
  background: rgba(125, 125, 125, 0.15);
}

.auth-panel.is-dark .auth-tabs button {
  color: rgba(255, 255, 255, 0.5);
}

.auth-panel.is-light .auth-tabs button {
  color: rgba(0, 0, 0, 0.5);
}

.auth-input {
  width: 100%;
  padding: 12px 16px;
  margin-bottom: 12px;
  border: 2px solid rgba(125, 125, 125, 0.3);
  border-radius: 8px;
  font-size: 15px;
  background: transparent;
  color: inherit;
  transition: all 0.3s;
}

.auth-panel.is-dark .auth-input {
  background: rgba(0, 0, 0, 0.2);
  border-color: rgba(255, 255, 255, 0.1);
}

.auth-panel.is-light .auth-input {
  background: #f5f5f5;
  border-color: #ddd;
}

.auth-panel.is-dark .auth-input:focus {
  border-color: rgba(255, 255, 255, 0.3);
  outline: none;
}

.auth-panel.is-light .auth-input:focus {
  border-color: rgba(0, 0, 0, 0.3);
  outline: none;
}

.auth-error {
  color: #ff6b6b;
  font-size: 14px;
  margin-bottom: 16px;
  text-align: center;
}

.auth-submit-btn {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
}

.auth-submit-btn:hover {
  transform: translateY(-2px);
}

.auth-submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.auth-panel.is-dark .auth-submit-btn {
  background: white;
  color: black;
}

.auth-panel.is-light .auth-submit-btn {
  background: #111;
  color: white;
}

/* ==================== Lightbox ==================== */
.lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.92);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}

.lb-img {
  max-width: 100vw;
  max-height: 100vh;
  object-fit: contain;
  user-select: none;
}

.lb-close {
  position: absolute;
  top: 1rem;
  right: 1rem;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  border: none;
  background: rgba(255, 255, 255, 0.15);
  color: white;
  font-size: 1.1rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
