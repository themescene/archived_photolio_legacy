<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import IconMicrophone from '@/components/icons/IconMicrophone.vue'
import IconCamera from '@/components/icons/IconCamera.vue'
import IconPlus from '@/components/icons/IconPlus.vue'
import IconSparkles from '@/components/icons/IconSparkles.vue'
import IconRefresh from '@/components/icons/IconRefresh.vue'
import IconList from '@/components/icons/IconList.vue'
import bg1 from '@/assets/bg1.jpg'
import bg2 from '@/assets/bg2.jpg'
import bg3 from '@/assets/bg3.jpg'

const router = useRouter()
const reportStore = useReportStore()
const authStore = useAuthStore()

// 用户菜单
const showUserMenu = ref(false)
const showAuthPanel = ref(false)
const authIsRegister = ref(false)
const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)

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
  } catch (error: any) {
    authError.value = error.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

const audioInput = ref<HTMLInputElement | null>(null)
const imageInput = ref<HTMLInputElement | null>(null)

const errorMessage = ref('')
const bgImages = [bg1, bg2, bg3]
const currentIndex = ref(0)
let rotateTimer: number | null = null

// 录音相关状态
const isRecording = ref(false)
const recordingTime = ref(0)
let mediaRecorder: MediaRecorder | null = null
let audioChunks: Blob[] = []
let recordingTimer: number | null = null

// 是否使用Mock模式（开发测试用）
const useMockMode = ref(false) // ✅ 已切换到真实API模式

onMounted(() => {
  // start rotation every 5s
  rotateTimer = window.setInterval(() => {
    currentIndex.value = (currentIndex.value + 1) % bgImages.length
  }, 5000)
})

onUnmounted(() => {
  if (rotateTimer) {
    clearInterval(rotateTimer)
    rotateTimer = null
  }
  // 清理录音资源
  if (isRecording.value) {
    stopRecording()
  }
  if (recordingTimer) {
    clearInterval(recordingTimer)
    recordingTimer = null
  }
})

// 当前轮次信息
const currentRound = computed(() => reportStore.currentRound)
const currentRoundNumber = computed(() => (reportStore.currentRoundIndex || 0) + 1)
const totalRounds = computed(() => reportStore.totalRounds)

// 是否可以继续录音（当前轮次已上传完整）
const canContinue = computed(() => {
  return currentRound.value?.audioFile && currentRound.value.imageFiles.length >= 1
})

// 是否可以生成报告（至少有一个完整的轮次）
const canGenerate = computed(() => {
  return reportStore.totalRounds > 0 && reportStore.rounds.some(r => r.audioFile && r.imageFiles.length > 0)
})

// 处理音频文件上传
const handleAudioUpload = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (file) {
    // 验证文件类型
    if (!file.type.startsWith('audio/')) {
      errorMessage.value = '请上传音频文件'
      return
    }
    reportStore.setCurrentAudio(file)
    errorMessage.value = ''
  }
}

// 开始录音
const startRecording = async () => {
  // 检查浏览器支持
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    errorMessage.value = '您的浏览器不支持录音功能'
    return
  }

  // 检查是否在安全上下文（HTTPS或localhost）
  const isSecureContext = window.isSecureContext || window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

  if (!isSecureContext) {
    const currentUrl = window.location.href
    const localhostUrl = currentUrl.replace(window.location.hostname, 'localhost')
    errorMessage.value = '录音功能需要在HTTPS或localhost环境下使用'
    alert(`⚠️ 录音功能需要安全环境\n\n浏览器安全策略要求录音功能必须在以下环境使用：\n\n✓ HTTPS (https://)\n✓ localhost\n✓ 127.0.0.1\n\n当前地址：${currentUrl}\n\n建议：将地址改为 ${localhostUrl}`)
    return
  }

  try {
    // 先检查权限状态（如果浏览器支持）
    if (navigator.permissions && navigator.permissions.query) {
      try {
        const permissionStatus = await navigator.permissions.query({ name: 'microphone' as PermissionName })
        if (permissionStatus.state === 'denied') {
          errorMessage.value = '麦克风权限已被拒绝'
          alert('⚠️ 麦克风权限被拒绝\n\nEdge浏览器操作步骤：\n\n1. 点击地址栏左侧的🔒锁图标或ℹ️信息图标\n2. 点击"此网站的权限"\n3. 找到"麦克风"选项\n4. 选择"允许"\n5. 刷新页面后重试\n\n或者在地址栏输入：edge://settings/content/microphone')
          return
        }
      } catch (e) {
        console.log('权限查询不支持:', e)
      }
    }

    // 请求麦克风权限
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    })

    // 使用webm格式（浏览器原生支持）
    const mimeType = MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : 'audio/mp4'

    mediaRecorder = new MediaRecorder(stream, { mimeType })
    audioChunks = []

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        audioChunks.push(event.data)
      }
    }

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunks, { type: mimeType })
      const fileName = `recording_${Date.now()}.${mimeType.split('/')[1]}`
      const audioFile = new File([audioBlob], fileName, { type: mimeType })

      // 使用和上传文件一样的逻辑
      reportStore.setCurrentAudio(audioFile)

      // 停止所有音频轨道
      stream.getTracks().forEach(track => track.stop())

      errorMessage.value = ''
    }

    mediaRecorder.start()
    isRecording.value = true
    recordingTime.value = 0

    // 开始计时
    recordingTimer = window.setInterval(() => {
      recordingTime.value++
    }, 1000)

    errorMessage.value = ''

  } catch (error: any) {
    console.error('录音错误详情:', error)

    // 提供详细的错误信息
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      errorMessage.value = '麦克风权限被拒绝'
      alert('⚠️ 需要麦克风权限\n\nEdge浏览器设置步骤：\n\n方法1（快速）：\n1. 点击地址栏左侧的图标\n2. 点击"权限"或"此网站的权限"\n3. 找到"麦克风"，选择"允许"\n4. 刷新页面\n\n方法2（设置页面）：\n1. 打开 edge://settings/content/microphone\n2. 确保麦克风未被阻止\n3. 将本站点添加到"允许"列表\n4. 刷新页面')
    } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      errorMessage.value = '未检测到麦克风设备'
      alert('⚠️ 未检测到麦克风\n\n请检查：\n1. 麦克风是否正确连接\n2. 麦克风是否被禁用\n3. Windows设置中麦克风是否可用\n\n打开 Windows设置 > 隐私 > 麦克风')
    } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      errorMessage.value = '麦克风被占用'
      alert('⚠️ 麦克风被其他应用占用\n\n请尝试：\n1. 关闭其他正在使用麦克风的程序\n2. 关闭其他浏览器标签页\n3. 重启浏览器')
    } else if (error.name === 'OverconstrainedError') {
      errorMessage.value = '麦克风配置不支持，正在使用基本配置重试...'
      // 使用基本配置重试
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const mimeType = 'audio/webm'
        mediaRecorder = new MediaRecorder(stream, { mimeType })
        // ... 继续录音逻辑
      } catch (e) {
        errorMessage.value = '麦克风初始化失败'
      }
    } else if (error.name === 'SecurityError') {
      errorMessage.value = '安全错误：需要HTTPS或localhost环境'
    } else {
      errorMessage.value = `录音失败: ${error.message || '未知错误'}`
    }
  }
}

// 停止录音
const stopRecording = () => {
  if (mediaRecorder && isRecording.value) {
    mediaRecorder.stop()
    isRecording.value = false

    if (recordingTimer) {
      clearInterval(recordingTimer)
      recordingTimer = null
    }
  }
}

// 格式化录音时间
const formatRecordingTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

// 处理图片文件上传
const handleImageUpload = (event: Event) => {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files || [])

  if (files.length < 1) {
    errorMessage.value = '请至少上传 1 张图片'
    return
  }

  if (files.length > 5) {
    errorMessage.value = '最多上传 5 张图片'
    return
  }

  // 验证所有文件都是图片
  const allImages = files.every(file => file.type.startsWith('image/'))
  if (!allImages) {
    errorMessage.value = '请只上传图片文件'
    return
  }

  reportStore.setCurrentImages(files)
  errorMessage.value = ''
}

// 继续录音（处理当前轮次后，开始新轮次）
const handleContinue = async () => {
  if (!canContinue.value) {
    errorMessage.value = '请先上传当前轮次的音频和图片'
    return
  }

  try {
    // 调用接口A处理当前轮次
    if (useMockMode.value) {
      await reportStore.mockProcessCurrentRound()
    } else {
      await reportStore.processCurrentRound()
    }

    // 初始化新轮次
    reportStore.initNewRound()

    // 清空输入框
    if (audioInput.value) audioInput.value.value = ''
    if (imageInput.value) imageInput.value.value = ''

    errorMessage.value = ''

    // 显示成功提示
    alert(`第${currentRoundNumber.value - 1}轮已保存，现在可以录制第${currentRoundNumber.value}轮`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '处理失败，请重试'
  }
}

// 生成报告（处理当前轮次后，调用接口B生成完整报告）
const handleGenerate = async () => {
  if (!canGenerate.value) {
    errorMessage.value = '请至少完成一轮上传'
    return
  }

  try {
    // 如果当前轮次有内容，先处理
    if (currentRound.value?.audioFile && currentRound.value.imageFiles.length > 0) {
      if (useMockMode.value) {
        await reportStore.mockProcessCurrentRound()
      } else {
        await reportStore.processCurrentRound()
      }
    }

    // 调用接口B生成报告
    if (useMockMode.value) {
      await reportStore.mockGenerateReport()
    } else {
      await reportStore.generateReport()
    }

    // 跳转到播放页面
    router.push('/play')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '生成报告失败，请重试'
  }
}

// 重置当前轮次
const handleReset = () => {
  if (confirm('确定要清空当前轮次的内容吗？')) {
    reportStore.resetCurrentRound()
    if (audioInput.value) audioInput.value.value = ''
    if (imageInput.value) imageInput.value.value = ''
    errorMessage.value = ''
  }
}

// 查看已上传的轮次
const showRoundsInfo = () => {
  const info = reportStore.rounds.map((r, idx) => {
    const status = r.asr_text ? '✓ 已处理' : r.audioFile ? '✓ 已上传' : '× 未上传'
    return `第${idx + 1}轮: ${status} (${r.imageFiles.length}张图片)`
  }).join('\n')

  alert(`总共${reportStore.totalRounds}轮:\n\n${info}`)
}
</script>

<template>
  <div class="upload-container">
    <div class="bg-layers">
      <div
        v-for="(img, i) in bgImages"
        :key="i"
        class="bg-layer"
        :style="{ backgroundImage: `url(${img})`, opacity: currentIndex === i ? 1 : 0 }"
      ></div>
    </div>
    <div class="bg-overlay"></div>

    <!-- 右上角用户入口 -->
    <div class="user-corner">
      <template v-if="authStore.isLoggedIn">
        <button class="user-corner-btn" @click="showUserMenu = !showUserMenu">
          {{ authStore.user?.username?.charAt(0)?.toUpperCase() || 'U' }}
        </button>
        <div v-if="showUserMenu" class="user-dropdown" @click="showUserMenu = false">
          <span class="dropdown-name">{{ authStore.user?.username }}</span>
          <a href="/my-shares" class="dropdown-item" @click.prevent="router.push('/my-shares')">我的分享</a>
          <button class="dropdown-item" @click="authStore.logout()">退出登录</button>
        </div>
      </template>
      <template v-else>
        <button class="user-corner-btn user-corner-login" @click="showAuthPanel = !showAuthPanel">
          登录
        </button>
        <div v-if="showAuthPanel" class="auth-dropdown">
          <form @submit.prevent="handleQuickAuth" class="quick-auth-form">
            <input v-model="authUsername" type="text" placeholder="用户名" class="qa-input" autocomplete="username" />
            <input v-model="authPassword" type="password" placeholder="密码" class="qa-input" autocomplete="current-password" />
            <p v-if="authError" class="qa-error">{{ authError }}</p>
            <button type="submit" class="qa-submit" :disabled="authLoading">
              {{ authLoading ? '...' : (authIsRegister ? '注册' : '登录') }}
            </button>
            <button type="button" @click="authIsRegister = !authIsRegister" class="qa-toggle">
              {{ authIsRegister ? '去登录' : '去注册' }}
            </button>
          </form>
        </div>
      </template>
    </div>

    <div class="upload-card">
      <h1 class="title">创建你的年度回忆</h1>
      <p class="subtitle">三两笔着墨，存成温情的诗。</p>

      <!-- 轮次指示器 -->
      <div class="round-indicator">
        <span class="round-badge">第 {{ currentRoundNumber }} 轮</span>
        <button v-if="totalRounds > 1" @click="showRoundsInfo" class="info-btn" title="查看所有轮次">
          <IconList :size="16" />
          <span>已录 {{ totalRounds }} 轮</span>
        </button>
      </div>

      <!-- 音频上传区域 -->
      <div class="upload-section">
        <h2 class="section-title">录制或上传语音</h2>
        <p class="section-desc">时长 10 秒 - 5 分钟，讲述一个故事片段</p>

        <!-- 音频输入区域 - 分成两个按钮 -->
        <div class="audio-input-group">
          <!-- 左侧：上传音频文件 -->
          <div class="file-input-wrapper half-width">
            <input
              ref="audioInput"
              type="file"
              accept="audio/*"
              @change="handleAudioUpload"
              class="file-input"
              id="audio-input"
            />
            <label for="audio-input" class="file-label">
              <span class="upload-icon">
                <IconCamera v-if="!currentRound?.audioFile || isRecording" :size="20" />
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              </span>
              <span class="file-text">上传音频</span>
            </label>
          </div>

          <!-- 右侧：实时录音 -->
          <button
            type="button"
            @click="isRecording ? stopRecording() : startRecording()"
            class="record-button half-width"
            :class="{ recording: isRecording }"
          >
            <span class="upload-icon">
              <IconMicrophone :size="20" :color="isRecording ? '#C62828' : 'currentColor'" />
            </span>
            <span class="record-text">
              {{ isRecording ? formatRecordingTime(recordingTime) : '实时录音' }}
            </span>
            <span v-if="isRecording" class="recording-indicator"></span>
          </button>
        </div>

        <!-- 音频文件名显示（如果有） -->
        <div v-if="currentRound?.audioFile && !isRecording" class="audio-file-info">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>{{ currentRound.audioFile.name }}</span>
        </div>
      </div>

      <!-- 图片上传区域 -->
      <div class="upload-section">
        <h2 class="section-title">上传照片</h2>
        <p class="section-desc">1 - 5 张图片，记录这个故事的精彩瞬间</p>

        <div class="file-input-wrapper">
          <input
            ref="imageInput"
            type="file"
            accept="image/*"
            multiple
            @change="handleImageUpload"
            class="file-input"
            id="image-input"
          />
          <label for="image-input" class="file-label">
            <span class="upload-icon">
              <IconCamera v-if="currentRound?.imageFiles.length === 0" :size="24" />
              <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </span>
            <span class="file-text">
              {{
                currentRound?.imageFiles.length! > 0
                  ? `已选择 ${currentRound?.imageFiles.length} 张图片`
                  : '点击选择图片'
              }}
            </span>
          </label>
        </div>

        <!-- 图片预览 -->
        <div v-if="currentRound?.imagePreviewUrls && currentRound.imagePreviewUrls.length > 0" class="image-preview-grid">
          <div
            v-for="(url, index) in currentRound.imagePreviewUrls"
            :key="index"
            class="preview-item"
          >
            <img :src="url" :alt="`预览图 ${index + 1}`" />
            <div class="preview-number">{{ index + 1 }}</div>
          </div>
        </div>
      </div>

      <!-- 错误提示 -->
      <div v-if="errorMessage" class="error-message">{{ errorMessage }}</div>

      <!-- 操作按钮组 -->
      <div class="button-group">
        <button
          @click="handleContinue"
          class="action-button continue-button"
          :disabled="!canContinue || reportStore.isProcessing"
        >
          <IconPlus v-if="!reportStore.isProcessing" :size="20" />
          <span>{{ reportStore.isProcessing ? '处理中...' : '继续录音' }}</span>
        </button>

        <button
          @click="handleGenerate"
          class="action-button generate-button"
          :disabled="!canGenerate || reportStore.isProcessing"
        >
          <IconSparkles v-if="!reportStore.isProcessing" :size="20" />
          <span>{{ reportStore.isProcessing ? '生成中...' : '生成我的年度故事' }}</span>
        </button>
      </div>

      <!-- 辅助按钮 -->
      <div class="utility-buttons">
        <button @click="handleReset" class="utility-btn" :disabled="reportStore.isProcessing">
          <IconRefresh :size="16" />
          <span>重置当前轮次</span>
        </button>
      </div>

      <!-- 使用说明 -->
      <div class="tips">
        <p><strong>💡 使用说明：</strong></p>
        <ul>
          <li><strong>"继续录音"</strong>：保存当前内容，开始下一轮录制</li>
          <li><strong>"生成报告"</strong>：完成所有录制，生成完整的年度回忆视频</li>
          <li>每轮讲述一个独立的故事，可以是美食、工作、运动等不同主题</li>
          <li>图片会在播放时自动轮播，营造电影感</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 主题色定义 */
:root {
  --smoke-gray: #5F707A; /* 青烟副色 */
  --fire-red: #C62828; /* 红火主色 */
  --text-dark: #1A1A1A; /* 墨黑 */
  --bg-light: #F4F4F4; /* 纸张感背景 */
}

.upload-container {
  height: 100vh; /* 固定高度，确保滚动生效 */
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center center;
  overflow-y: auto; /* 允许垂直滚动 */
  overflow-x: hidden; /* 禁止水平滚动 */
}

.bg-overlay {
  position: absolute;
  inset: 0;
  background: rgba(34, 34, 34, 0.822);
  z-index: 1;
}

.bg-layers {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}

.bg-layer {
  position: absolute;
  inset: 0;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center center;
  transition: opacity 1.2s ease-in-out;
  opacity: 0;
}

.upload-card {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 1100px;
  background: transparent;
  border-radius: 0;
  padding: 4rem 4rem;
  box-shadow: none;
  color: #ffffff;
  text-shadow: 0 6px 24px rgba(0,0,0,0.6);
  margin: auto; /* 居中并允许滚动 */
}

.title {
  font-size: 3.5rem;
  font-weight: 800;
  text-align: center;
  color: #ffffff;
  margin-bottom: 0.25rem;
  letter-spacing: -1px;
}

.subtitle {
  text-align: center;
  color: rgba(255,255,255,0.85);
  margin-bottom: 2rem;
  font-size: 1.25rem;
}

/* 轮次指示器 */
.round-indicator {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 1rem;
  margin-bottom: 2rem;
}

.round-badge {
  background: transparent;
  padding: 0.5rem 1.5rem;
  border: 1px solid #C62828; /* 红火色边框 */
  border-radius: 20px;
  font-size: 1rem;
  font-weight: 700;
  position: relative;
}

.info-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: transparent;
  border: 1px solid #5F707A; /* 青烟色边框 */
  padding: 0.5rem 1rem;
  border-radius: 20px;
  color: white;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s;
}

.info-btn:hover {
  border-color: rgba(255, 255, 255, 0.5);
  transform: translateY(-2px);
}

.upload-section {
  margin-bottom: 2rem;
}

.section-title {
  font-size: 1.5rem;
  font-weight: 700;
  color: #ffffff;
  margin-bottom: 0.5rem;
}

.section-desc {
  font-size: 0.95rem;
  color: rgba(255,255,255,0.85);
  margin-bottom: 1rem;
}

/* 音频输入组 - 分成两半 */
.audio-input-group {
  display: flex;
  gap: 0.75rem;
  width: 100%;
}

.half-width {
  flex: 1;
  min-width: 0;
}

.file-input-wrapper {
  position: relative;
}

.file-input {
  display: none;
}

.file-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1.25rem 0.75rem;
  border: 1px dashed #5F707A; /* 青烟色虚线边框 */
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  background: rgba(255, 255, 255, 0.05);
  width: 100%;
}

.file-label:hover {
  border-color: rgba(255,255,255,0.6);
  border-style: solid; /* 悬停时变为实线 */
  transform: translateY(-2px);
}

/* 录音按钮 */
.record-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1.25rem 0.75rem;
  border: 1px dashed #5F707A;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  background: rgba(255, 255, 255, 0.05);
  color: #ffffff;
  font-size: 0.95rem;
  position: relative;
}

.record-button:hover:not(.recording) {
  border-color: rgba(255,255,255,0.6);
  border-style: solid;
  transform: translateY(-2px);
}

.record-button.recording {
  border-color: #C62828;
  border-style: solid;
  background: rgba(198, 40, 40, 0.1);
  animation: recordingPulse 2s ease-in-out infinite;
}

@keyframes recordingPulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(198, 40, 40, 0.4);
  }
  50% {
    box-shadow: 0 0 0 8px rgba(198, 40, 40, 0);
  }
}

/* 录音指示器 */
.recording-indicator {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  width: 8px;
  height: 8px;
  background: #C62828;
  border-radius: 50%;
  animation: blink 1s ease-in-out infinite;
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.record-text {
  font-weight: 500;
  min-width: 60px;
  text-align: center;
}

/* 音频文件信息 */
.audio-file-info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
  padding: 0.5rem 0.75rem;
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.3);
  border-radius: 8px;
  color: rgba(255, 255, 255, 0.9);
  font-size: 0.9rem;
}

.audio-file-info svg {
  flex-shrink: 0;
  color: #10b981;
}

.upload-icon {
  font-size: 1.5rem;
}

.file-text {
  font-size: 1rem;
  color: #ffffff;
  font-weight: 600;
}

.image-preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 0.75rem;
  margin-top: 1rem;
}

.preview-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  border: 2px solid rgba(255,255,255,0.3);
}

.preview-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-number {
  position: absolute;
  top: 4px;
  right: 4px;
  background: rgba(0, 0, 0, 0.7);
  color: white;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  font-weight: bold;
}

.error-message {
  padding: 0.75rem;
  background: rgba(255,50,50,0.12);
  color: #ffd1d1;
  border-radius: 8px;
  margin-bottom: 1rem;
  font-size: 0.95rem;
  text-align: center;
}

/* 按钮组 */
.button-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
  margin-bottom: 1rem;
}

.action-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1.25rem;
  border-radius: 12px;
  font-size: 1.1rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.3s ease;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.338);
}

.continue-button {
  background: transparent;
  border: 2px solid #5F707A; /* 青烟色边框 */
  color: #ffffff;
}

.continue-button:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.8);
  transform: translateY(-3px) scale(1.01);
  box-shadow: 0 18px 60px rgba(95, 112, 122, 0.5);
}

.generate-button {
  background: transparent;
  border: 2px solid #C62828; /* 红火色边框 */
  color: #ffffff;
}

.generate-button:hover:not(:disabled) {
  border-color: #ff4444;
  transform: translateY(-3px) scale(1.01);
  box-shadow: 0 18px 60px rgba(198, 40, 40, 0.5);
}

.action-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* 辅助按钮 */
.utility-buttons {
  display: flex;
  justify-content: center;
  gap: 1rem;
  margin-bottom: 2rem;
}

.utility-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.5rem;
  background: transparent;
  border: 1px solid #5F707A; /* 青烟色边框 */
  border-radius: 8px;
  color: white;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s;
}

.utility-btn:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.4);
  transform: translateY(-2px);
}

.utility-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  border-color: rgba(95, 112, 122, 0.3);
}

/* 使用说明 */
.tips {
  background: rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(10px);
  padding: 1.5rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 0.9rem;
  line-height: 1.6;
}

.tips p {
  margin-bottom: 0.75rem;
}

.tips ul {
  list-style: none;
  padding-left: 0;
}

.tips li {
  margin-bottom: 0.5rem;
  padding-left: 1.5rem;
  position: relative;
}

.tips li::before {
  content: '•';
  position: absolute;
  left: 0.5rem;
  color: rgba(102, 126, 234, 0.8);
}

@media (max-width: 900px) {
  .upload-card {
    padding: 3rem 1.5rem;
  }

  .title {
    font-size: 2.25rem;
  }

  .button-group {
    grid-template-columns: 1fr;
  }

  .image-preview-grid {
    grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
  }
}

/* 右上角用户入口 */
.user-corner {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 100;
}

.user-corner-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.15);
  border: 1px solid rgba(255, 255, 255, 0.25);
  color: white;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: all 0.2s;
}

.user-corner-btn:hover {
  background: rgba(255, 255, 255, 0.25);
}

.user-corner-login {
  width: auto;
  border-radius: 8px;
  padding: 0.35rem 0.8rem;
  font-size: 0.8rem;
  font-weight: 500;
}

.user-dropdown, .auth-dropdown {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  min-width: 160px;
  background: rgba(20, 20, 20, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  padding: 0.5rem;
  backdrop-filter: blur(12px);
}

.dropdown-name {
  display: block;
  padding: 0.5rem 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  margin-bottom: 0.25rem;
}

.dropdown-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.5rem 0.75rem;
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.85rem;
  cursor: pointer;
  border-radius: 6px;
  text-decoration: none;
}

.dropdown-item:hover {
  background: rgba(255, 255, 255, 0.08);
  color: white;
}

.auth-dropdown {
  min-width: 220px;
  padding: 1rem;
}

.quick-auth-form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.qa-input {
  padding: 0.5rem 0.75rem;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  color: white;
  font-size: 0.85rem;
  outline: none;
}

.qa-input:focus {
  border-color: rgba(102, 126, 234, 0.5);
}

.qa-input::placeholder {
  color: rgba(255, 255, 255, 0.3);
}

.qa-error {
  color: #ff6b6b;
  font-size: 0.75rem;
  margin: 0;
}

.qa-submit {
  padding: 0.5rem;
  background: rgba(102, 126, 234, 0.6);
  border: none;
  border-radius: 6px;
  color: white;
  font-size: 0.85rem;
  cursor: pointer;
}

.qa-submit:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.8);
}

.qa-submit:disabled {
  opacity: 0.5;
}

.qa-toggle {
  background: none;
  border: none;
  color: rgba(102, 126, 234, 0.8);
  font-size: 0.75rem;
  cursor: pointer;
  padding: 0;
}

.qa-toggle:hover {
  color: rgba(102, 126, 234, 1);
}
</style>
