<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import ShareModal from '@/components/ShareModal.vue'
import type { ShareListItem, AnnualReportData, Chapter } from '@/types'

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()

// UUID 生成函数
const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

// 登录表单
const isRegisterMode = ref(false)
const username = ref('')
const password = ref('')
const authError = ref('')
const authLoading = ref(false)

// 分享列表
const shares = ref<ShareListItem[]>([])
const sharesLoading = ref(false)
const sharesError = ref('')
const copySuccessId = ref<string | null>(null)

// 选择模式
const isSelectionMode = ref(false)
const selectedShareIds = ref<Set<string>>(new Set())
const mergeDialogVisible = ref(false)
const mergeTitle = ref('')
const isMerging = ref(false)
const mergeError = ref('')

// 删除确认
const deleteConfirmId = ref<string | null>(null)
const isDeleting = ref(false)

const confirmDelete = (shareId: string, e: Event) => {
  e.stopPropagation()
  deleteConfirmId.value = shareId
}

const cancelDelete = () => {
  deleteConfirmId.value = null
}

const executeDelete = async () => {
  if (!deleteConfirmId.value) return
  isDeleting.value = true
  try {
    const res = await fetch(`/api/share/${deleteConfirmId.value}`, {
      method: 'DELETE',
      headers: authStore.token ? { 'Authorization': `Bearer ${authStore.token}` } : {}
    })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.message || '删除失败')
    }
    deleteConfirmId.value = null
    await loadShares()
  } catch (err: any) {
    alert(err.message || '删除失败')
  } finally {
    isDeleting.value = false
  }
}

// 计算默认的合并标题
const defaultMergeTitle = computed(() => {
  return Array.from(selectedShareIds.value)
    .map(id => shares.value.find(s => s.share_id === id)?.report_title || '')
    .filter(Boolean)
    .join(' · ')
})

const handleAuth = async () => {
  authError.value = ''
  authLoading.value = true

  try {
    if (isRegisterMode.value) {
      await authStore.register(username.value, password.value)
    } else {
      await authStore.login(username.value, password.value)
    }
    username.value = ''
    password.value = ''
    loadShares()
  } catch (error: any) {
    authError.value = error.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

const loadShares = async () => {
  if (!authStore.isLoggedIn) return

  sharesLoading.value = true
  sharesError.value = ''

  try {
    shares.value = await authStore.fetchMyShares()
  } catch (error: any) {
    sharesError.value = error.message || '加载失败'
  } finally {
    sharesLoading.value = false
  }
}

const buildFullUrl = (shareUrl: string) => {
  return `${window.location.origin}${shareUrl}`
}

const SHARE_MSG = `\n\n亲爱的朋友：\n\n新年快乐！好久不见，十分想念，不知道你近来如何？\n\n辞旧迎新之际，我把这一年的回忆做成了"记忆海报"分享给你 ，也想看看你这一年过得怎么样？\n\n看一看：点开链接，阅览由 AI 辅助生成的记忆描写，重温那些跃然纸上的时光 。`

const copyLink = async (shareUrl: string, shareId: string) => {
  const text = buildFullUrl(shareUrl) + SHARE_MSG
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const input = document.createElement('input')
    input.value = text
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
  }
  copySuccessId.value = shareId
  setTimeout(() => { copySuccessId.value = null }, 2000)
}

const formatDate = (isoString: string) => {
  try {
    const date = new Date(isoString)
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  } catch {
    return isoString
  }
}

// 分享面板
const showShareModal = ref(false)
const sharePanelId = ref('')
const sharePanelTitle = ref('')
type TabKey = 'share' | 'edit' | 'history'
const shareModalTab = ref<TabKey>('share')

const openShareModal = (share: ShareListItem, tab: TabKey, e: Event) => {
  e.stopPropagation()
  sharePanelId.value = share.share_id
  sharePanelTitle.value = share.report_title
  shareModalTab.value = tab
  showShareModal.value = true
}

// 切换选择
const toggleSelect = (shareId: string) => {
  if (selectedShareIds.value.has(shareId)) {
    selectedShareIds.value.delete(shareId)
  } else {
    selectedShareIds.value.add(shareId)
  }
}

// 显示合并对话框
const showMergeDialog = () => {
  mergeTitle.value = defaultMergeTitle.value
  mergeDialogVisible.value = true
  mergeError.value = ''
}

// 关闭合并对话框
const closeMergeDialog = () => {
  mergeDialogVisible.value = false
  mergeTitle.value = ''
  mergeError.value = ''
}

// 执行合并
const mergeShares = async () => {
  if (!mergeTitle.value.trim()) {
    mergeError.value = '请输入片语集名称'
    return
  }

  isMerging.value = true
  mergeError.value = ''

  try {
    const selectedIds = Array.from(selectedShareIds.value)

    // 并发 fetch 所有选中 share 的完整数据
    const reportPromises = selectedIds.map(id =>
      fetch(`/api/share/${id}`)
        .then(res => {
          if (!res.ok) throw new Error(`获取报告失败: ${id}`)
          return res.json()
        })
        .then(data => data.data.report as AnnualReportData)
    )

    const reports = await Promise.all(reportPromises)

    // 构建 chapters 数组 + 拼接 episodes
    const chapters: Chapter[] = []
    const mergedEpisodes: any[] = []
    let totalDuration = 0

    for (const report of reports) {
      const offset = mergedEpisodes.length

      if (report.chapters && report.chapters.length > 0) {
        // 已是合并报告：展开其内部章节，调整 start_index 偏移，线性叠加
        for (const ch of report.chapters) {
          chapters.push({
            title: ch.title,
            start_index: offset + ch.start_index,
            episode_count: ch.episode_count,
            cover_image: ch.cover_image
          })
        }
      } else {
        // 普通单报告：整体作为一个章节
        chapters.push({
          title: report.report_title,
          start_index: offset,
          episode_count: report.episodes.length,
          cover_image: report.episodes[0]?.images[0]?.image_url
        })
      }

      // 拼接 episodes，重新编号 episode_id
      report.episodes.forEach((ep) => {
        mergedEpisodes.push({
          ...ep,
          episode_id: mergedEpisodes.length
        })
      })

      totalDuration += report.total_duration
    }

    // 构建合并后的报告数据
    const mergedReport: AnnualReportData = {
      report_title: mergeTitle.value.trim(),
      total_duration: totalDuration,
      episodes: mergedEpisodes,
      chapters
    }

    // 调用 POST /api/save-share 保存
    const response = await fetch('/api/save-share', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authStore.token && { 'Authorization': `Bearer ${authStore.token}` })
      },
      body: JSON.stringify({
        session_id: generateUUID(),
        report: mergedReport
      })
    })

    if (!response.ok) {
      throw new Error('保存合并报告失败')
    }

    const result = await response.json()
    const newShareId = result.data?.share_id || result.share_id

    if (!newShareId) {
      throw new Error('未获取到新的分享ID')
    }

    // 关闭对话框，重置选择，刷新列表
    closeMergeDialog()
    selectedShareIds.value.clear()
    isSelectionMode.value = false
    await loadShares()

    // 跳转到新片语集的播放页
    router.push(`/share/${newShareId}`)

  } catch (error: any) {
    mergeError.value = error.message || '合并失败'
  } finally {
    isMerging.value = false
  }
}

onMounted(() => {
  if (authStore.isLoggedIn) {
    loadShares()
  }
})
</script>

<template>
  <div class="my-shares-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <div class="page-header">
      <button @click="router.push('/')" class="back-link">← 返回首页</button>
      <h1>片语集</h1>
    </div>

    <!-- 未登录：显示登录/注册 -->
    <div v-if="!authStore.isLoggedIn" class="auth-section">
      <div class="auth-card">
        <h2>{{ isRegisterMode ? '注册账号' : '登录' }}</h2>
        <p class="auth-hint">登录后可以查看你的所有分享历史</p>

        <form @submit.prevent="handleAuth" class="auth-form">
          <input
            v-model="username"
            type="text"
            placeholder="用户名"
            class="auth-input"
            autocomplete="username"
          />
          <input
            v-model="password"
            type="password"
            placeholder="密码"
            class="auth-input"
            autocomplete="current-password"
          />
          <p v-if="authError" class="auth-error">{{ authError }}</p>
          <button type="submit" class="auth-submit" :disabled="authLoading">
            {{ authLoading ? '处理中...' : (isRegisterMode ? '注册' : '登录') }}
          </button>
        </form>

        <button @click="isRegisterMode = !isRegisterMode" class="toggle-mode">
          {{ isRegisterMode ? '已有账号？去登录' : '没有账号？去注册' }}
        </button>
      </div>
    </div>

    <!-- 已登录：显示分享列表 -->
    <div v-else class="shares-section">
      <div class="user-bar">
        <span class="user-name">{{ authStore.user?.username }}</span>
        <div class="user-bar-actions">
          <button @click="authStore.logout()" class="logout-btn">退出登录</button>
        </div>
      </div>

      <!-- 片语集标题栏 -->
      <div class="shares-header" v-if="shares.length > 0">
        <h2>片语集</h2>
        <button @click="isSelectionMode = !isSelectionMode" class="merge-shortcut-btn">
          {{ isSelectionMode ? '取消选择' : '合并精彩瞬间' }}
        </button>
      </div>

      <div v-if="sharesLoading" class="shares-loading">加载中...</div>
      <div v-else-if="sharesError" class="shares-error">{{ sharesError }}</div>
      <div v-else-if="shares.length === 0" class="shares-empty">
        <p>还没有分享记录</p>
        <button @click="router.push('/')" class="create-btn">去创建一个</button>
      </div>

      <div v-else class="shares-list">
        <div v-for="share in shares" :key="share.share_id" class="share-item" :class="{ 'is-selected': selectedShareIds.has(share.share_id) }">
          <div v-if="isSelectionMode" class="checkbox-wrapper">
            <input
              type="checkbox"
              :id="`share-${share.share_id}`"
              :checked="selectedShareIds.has(share.share_id)"
              @change="toggleSelect(share.share_id)"
              class="share-checkbox"
            />
          </div>
          <div class="share-info">
            <h3 class="share-title">{{ share.report_title }}</h3>
            <p class="share-date">{{ formatDate(share.created_at) }}</p>
          </div>
          <div class="share-actions" v-if="!isSelectionMode">
            <a :href="share.share_url" target="_blank" class="action-btn view-btn">查看</a>
            <button @click="copyLink(share.share_url, share.share_id)" class="action-btn copy-btn">
              {{ copySuccessId === share.share_id ? '已复制!' : '复制链接' }}
            </button>
            <button @click="openShareModal(share, 'edit', $event)" class="action-btn edit-btn">编辑</button>
            <button @click="openShareModal(share, 'share', $event)" class="action-btn share-manage-btn">分享</button>
            <button @click="confirmDelete(share.share_id, $event)" class="action-btn delete-btn">删除</button>
          </div>
        </div>
      </div>

      <!-- 合并浮动按钮 -->
      <div v-if="isSelectionMode && selectedShareIds.size >= 2" class="merge-float-bar">
        <button @click="showMergeDialog" class="merge-btn">
          合并所选 ({{ selectedShareIds.size }})
        </button>
      </div>

      <!-- 合并对话框 -->
      <div v-if="mergeDialogVisible" class="modal-overlay" @click.self="closeMergeDialog">
        <div class="merge-dialog">
          <h3>合并片语集</h3>
          <p class="merge-hint">输入合并后的片语集名称</p>

          <input
            v-model="mergeTitle"
            type="text"
            placeholder="输入名称，例如：A · B · C"
            class="merge-input"
            @keyup.enter="mergeShares"
          />

          <p v-if="mergeError" class="merge-error">{{ mergeError }}</p>

          <div class="merge-dialog-actions">
            <button @click="closeMergeDialog" class="merge-cancel-btn">取消</button>
            <button @click="mergeShares" class="merge-confirm-btn" :disabled="isMerging">
              {{ isMerging ? '合并中...' : '确认合并' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 删除确认对话框 -->
    <div v-if="deleteConfirmId" class="modal-overlay" @click.self="cancelDelete">
      <div class="merge-dialog">
        <h3>删除片语</h3>
        <p class="merge-hint">确定要删除这条片语吗？此操作不可撤销。</p>
        <div class="merge-dialog-actions">
          <button @click="cancelDelete" class="merge-cancel-btn">取消</button>
          <button @click="executeDelete" class="delete-confirm-btn" :disabled="isDeleting">
            {{ isDeleting ? '删除中...' : '确认删除' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 分享设置面板 -->
    <ShareModal
      v-if="showShareModal && sharePanelId"
      :shareId="sharePanelId"
      :shareTitle="sharePanelTitle"
      :initialTab="shareModalTab"
      @close="showShareModal = false"
      @updated="loadShares"
    />
  </div>
</template>

<style scoped>
.my-shares-page {
  min-height: 100vh;
  padding: 2rem;
  max-width: 700px;
  margin: 0 auto;
  position: relative;
}

.is-dark .my-shares-page {
  background: #0a0a0a;
  color: white;
}

.is-light .my-shares-page {
  background: #ffffff !important;
  color: #333333;
}

.page-header {
  margin-bottom: 2rem;
}

.back-link {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 0.9rem;
  padding: 0;
  margin-bottom: 1rem;
  display: block;
}

.is-dark .back-link {
  color: rgba(255, 255, 255, 0.6);
}

.is-dark .back-link:hover {
  color: white;
}

.is-light .back-link {
  color: rgba(0, 0, 0, 0.6);
}

.is-light .back-link:hover {
  color: #000;
}

.page-header h1 {
  font-size: 1.8rem;
  font-weight: 700;
}

/* 认证区域 */
.auth-section {
  display: flex;
  justify-content: center;
  padding-top: 3rem;
}

.auth-card {
  width: 100%;
  max-width: 360px;
  border-radius: 16px;
  padding: 2rem;
  text-align: center;
}

.is-dark .auth-card {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.is-light .auth-card {
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.1);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.auth-card h2 {
  font-size: 1.3rem;
  margin-bottom: 0.5rem;
}

.is-dark .auth-hint {
  color: rgba(255, 255, 255, 0.5);
}

.is-light .auth-hint {
  color: rgba(0, 0, 0, 0.7);
}

.auth-hint {
  font-size: 0.85rem;
  margin-bottom: 1.5rem;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.auth-input {
  padding: 0.75rem 1rem;
  border-radius: 8px;
  font-size: 1rem;
  outline: none;
}

.is-dark .auth-input {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: white;
}

.is-dark .auth-input:focus {
  border-color: rgba(102, 126, 234, 0.6);
}

.is-dark .auth-input::placeholder {
  color: rgba(255, 255, 255, 0.35);
}

.is-light .auth-input {
  background: white;
  border: 1px solid rgba(0, 0, 0, 0.12);
  color: #333;
}

.is-light .auth-input:focus {
  border-color: rgba(102, 126, 234, 0.8);
}

.is-light .auth-input::placeholder {
  color: rgba(0, 0, 0, 0.35);
}

.auth-error {
  color: #ff6b6b;
  font-size: 0.85rem;
  text-align: left;
}

.auth-submit {
  padding: 0.75rem;
  border: none;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s;
}

.is-dark .auth-submit {
  background: rgba(102, 126, 234, 0.6);
  color: white;
}

.is-dark .auth-submit:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.8);
}

.is-light .auth-submit {
  background: #333;
  color: white;
}

.is-light .auth-submit:hover:not(:disabled) {
  background: #555;
}

.auth-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.toggle-mode {
  background: none;
  border: none;
  color: rgba(102, 126, 234, 0.8);
  cursor: pointer;
  font-size: 0.85rem;
  margin-top: 1rem;
}

.toggle-mode:hover {
  color: rgba(102, 126, 234, 1);
}

/* 用户栏 */
.user-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  padding: 0.75rem 1rem;
  border-radius: 10px;
}

/* 片语集标题栏 */
.shares-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  padding: 0 0.5rem;
}

.shares-header h2 {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0;
  flex: 1;
}

.merge-shortcut-btn {
  padding: 0.5rem 1.2rem;
  border-radius: 8px;
  border: none;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.is-dark .merge-shortcut-btn {
  background: rgba(102, 126, 234, 0.6);
  color: white;
  border: 1px solid rgba(102, 126, 234, 0.8);
}

.is-dark .merge-shortcut-btn:hover {
  background: rgba(102, 126, 234, 0.8);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
}

.is-light .merge-shortcut-btn {
  background: rgba(102, 126, 234, 0.8);
  color: white;
  border: 1px solid rgba(102, 126, 234, 0.9);
}

.is-light .merge-shortcut-btn:hover {
  background: rgba(102, 126, 234, 1);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.is-dark .user-bar {
  background: rgba(255, 255, 255, 0.05);
}

.is-light .user-bar {
  background: #f9f9f9;
}

.user-name {
  font-weight: 600;
}

.user-bar-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.selection-toggle-btn {
  background: none;
  padding: 0.4rem 0.8rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
}

.is-dark .selection-toggle-btn {
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.6);
}

.is-dark .selection-toggle-btn:hover {
  color: white;
  border-color: rgba(255, 255, 255, 0.3);
}

.is-light .selection-toggle-btn {
  border: 1px solid rgba(0, 0, 0, 0.15);
  color: rgba(0, 0, 0, 0.75);
}

.is-light .selection-toggle-btn:hover {
  color: #000;
  border-color: rgba(0, 0, 0, 0.3);
}

.logout-btn {
  background: none;
  padding: 0.4rem 0.8rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
}

.is-dark .logout-btn {
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.6);
}

.is-dark .logout-btn:hover {
  color: white;
  border-color: rgba(255, 255, 255, 0.3);
}

.is-light .logout-btn {
  border: 1px solid rgba(0, 0, 0, 0.15);
  color: rgba(0, 0, 0, 0.75);
}

.is-light .logout-btn:hover {
  color: #000;
  border-color: rgba(0, 0, 0, 0.3);
}

/* 分享列表 */
.shares-loading, .shares-error, .shares-empty {
  text-align: center;
  padding: 3rem 0;
}

.is-dark .shares-loading, .is-dark .shares-empty {
  color: rgba(255, 255, 255, 0.5);
}

.is-light .shares-loading, .is-light .shares-empty {
  color: rgba(0, 0, 0, 0.7);
}

.shares-error {
  color: #ff6b6b;
}

.create-btn {
  display: inline-block;
  margin-top: 1rem;
  padding: 0.6rem 1.5rem;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.9rem;
}

.is-dark .create-btn {
  background: rgba(102, 126, 234, 0.5);
  color: white;
}

.is-dark .create-btn:hover {
  background: rgba(102, 126, 234, 0.7);
}

.is-light .create-btn {
  background: #333;
  color: white;
}

.is-light .create-btn:hover {
  background: #555;
}

.shares-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.share-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.25rem;
  border-radius: 12px;
  transition: background 0.2s;
}

.is-dark .share-item {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.is-dark .share-item:hover {
  background: rgba(255, 255, 255, 0.07);
}

.is-dark .share-item.is-selected {
  background: rgba(102, 126, 234, 0.2);
  border-color: rgba(102, 126, 234, 0.4);
}

.is-light .share-item {
  background: #f0f0f0;
  border: 1px solid rgba(0, 0, 0, 0.15);
}

.is-light .share-item:hover {
  background: #f3f3f3;
}

.is-light .share-item.is-selected {
  background: rgba(102, 126, 234, 0.1);
  border-color: rgba(102, 126, 234, 0.3);
}

.checkbox-wrapper {
  margin-right: 0.75rem;
}

.share-checkbox {
  cursor: pointer;
  width: 20px;
  height: 20px;
}

.share-title {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.share-date {
  font-size: 0.8rem;
}

.is-dark .share-date {
  color: rgba(255, 255, 255, 0.4);
}

.is-light .share-date {
  color: rgba(0, 0, 0, 0.65);
}

.share-actions {
  display: flex;
  gap: 0.5rem;
  flex-shrink: 0;
}

.action-btn {
  padding: 0.4rem 0.8rem;
  border-radius: 6px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
  text-decoration: none;
}

.is-dark .action-btn {
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.05);
  color: white;
}

.is-dark .action-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.is-light .action-btn {
  border: 1px solid rgba(0, 0, 0, 0.15);
  background: #f0f0f0;
  color: #000;
}

.is-light .action-btn:hover {
  background: #e0e0e0;
}

.view-btn { background: rgba(102, 126, 234, 0.3); }
.is-dark .edit-btn { background: rgba(255,180,50,0.15); border-color: rgba(255,180,50,0.4); color: rgba(255,210,100,0.9); }
.is-light .edit-btn { background: rgba(255,180,50,0.1); border-color: rgba(255,150,0,0.35); color: rgba(180,100,0,0.9); }
.is-dark .delete-btn { background: rgba(255,80,80,0.1); border-color: rgba(255,80,80,0.35); color: rgba(255,120,120,0.9); }
.is-dark .delete-btn:hover { background: rgba(255,80,80,0.25); }
.is-light .delete-btn { background: rgba(255,80,80,0.08); border-color: rgba(200,50,50,0.3); color: rgba(180,30,30,0.9); }
.is-light .delete-btn:hover { background: rgba(255,80,80,0.18); }

.delete-confirm-btn {
  flex: 1;
  padding: 0.75rem 1rem;
  border: none;
  border-radius: 8px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  background: rgba(220, 50, 50, 0.8);
  color: white;
}
.delete-confirm-btn:hover:not(:disabled) { background: rgba(220, 50, 50, 1); }
.delete-confirm-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.is-dark .view-btn {
  border-color: rgba(102, 126, 234, 0.5);
}

.is-dark .view-btn:hover {
  background: rgba(102, 126, 234, 0.5);
}

.is-light .view-btn {
  background: rgba(102, 126, 234, 0.15);
  border-color: rgba(102, 126, 234, 0.4);
  color: rgba(102, 126, 234, 0.9);
}

.is-light .view-btn:hover {
  background: rgba(102, 126, 234, 0.2);
}

/* 合并相关样式 */
.merge-float-bar {
  position: fixed;
  bottom: 2rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  padding: 0 1rem;
  width: 100%;
  max-width: 700px;
}

.merge-btn {
  display: block;
  width: 100%;
  padding: 1rem;
  border: none;
  border-radius: 12px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.is-dark .merge-btn {
  background: rgba(102, 126, 234, 0.7);
  color: white;
}

.is-dark .merge-btn:hover {
  background: rgba(102, 126, 234, 0.9);
}

.is-light .merge-btn {
  background: rgba(102, 126, 234, 0.8);
  color: white;
}

.is-light .merge-btn:hover {
  background: rgba(102, 126, 234, 1);
}

/* 模态对话框 */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  padding: 1rem;
}

.merge-dialog {
  background: white;
  border-radius: 16px;
  padding: 2rem;
  max-width: 400px;
  width: 100%;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
}

.is-dark .merge-dialog {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.is-light .merge-dialog {
  background: white;
}

.merge-dialog h3 {
  font-size: 1.3rem;
  margin-bottom: 0.5rem;
  font-weight: 600;
}

.merge-hint {
  font-size: 0.85rem;
  margin-bottom: 1rem;
}

.is-dark .merge-hint {
  color: rgba(255, 255, 255, 0.6);
}

.is-light .merge-hint {
  color: rgba(0, 0, 0, 0.7);
}

.merge-input {
  width: 100%;
  padding: 0.75rem 1rem;
  margin-bottom: 0.75rem;
  border-radius: 8px;
  font-size: 0.95rem;
  border: none;
  outline: none;
  box-sizing: border-box;
}

.is-dark .merge-input {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: white;
}

.is-dark .merge-input:focus {
  border-color: rgba(102, 126, 234, 0.6);
}

.is-dark .merge-input::placeholder {
  color: rgba(255, 255, 255, 0.35);
}

.is-light .merge-input {
  background: #f5f5f5;
  border: 1px solid rgba(0, 0, 0, 0.12);
  color: #333;
}

.is-light .merge-input:focus {
  border-color: rgba(102, 126, 234, 0.8);
}

.is-light .merge-input::placeholder {
  color: rgba(0, 0, 0, 0.35);
}

.merge-error {
  color: #ff6b6b;
  font-size: 0.85rem;
  margin-bottom: 1rem;
}

.merge-dialog-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.merge-cancel-btn, .merge-confirm-btn {
  flex: 1;
  padding: 0.75rem 1rem;
  border: none;
  border-radius: 8px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.is-dark .merge-cancel-btn {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.8);
}

.is-dark .merge-cancel-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  color: white;
}

.is-light .merge-cancel-btn {
  background: #f0f0f0;
  color: #333;
}

.is-light .merge-cancel-btn:hover {
  background: #e0e0e0;
}

.is-dark .merge-confirm-btn {
  background: rgba(102, 126, 234, 0.7);
  color: white;
}

.is-dark .merge-confirm-btn:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.9);
}

.is-light .merge-confirm-btn {
  background: rgba(102, 126, 234, 0.8);
  color: white;
}

.is-light .merge-confirm-btn:hover:not(:disabled) {
  background: rgba(102, 126, 234, 1);
}

.merge-confirm-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 600px) {
  .my-shares-page {
    padding: 1rem;
  }

  .share-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .share-actions {
    width: 100%;
  }

  .action-btn {
    flex: 1;
    text-align: center;
  }
}
</style>
