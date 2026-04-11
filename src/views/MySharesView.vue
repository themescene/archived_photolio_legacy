<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import ShareModal from '@/components/ShareModal.vue'
import ComprehensiveShareModal from '@/components/ComprehensiveShareModal.vue'
import type { ShareListItem, AnnualReportData } from '@/types'
import { API_BASE } from '@/constants/api'

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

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
      throw new Error(data.message || t('btn_delete'))
    }
    deleteConfirmId.value = null
    await loadShares()
  } catch (err: any) {
    alert(err.message || t('btn_delete'))
  } finally {
    isDeleting.value = false
  }
}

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
    authError.value = error.message || t('share_op_failed')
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
    sharesError.value = error.message || t('ms_loading')
  } finally {
    sharesLoading.value = false
  }
}

const buildFullUrl = (shareUrl: string) => {
  return `${window.location.origin}${shareUrl}`
}

const SHARE_MSG = () => t('ms_share_msg')

const copyLink = async (shareUrl: string, shareId: string) => {
  const text = buildFullUrl(shareUrl) + SHARE_MSG()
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
    return date.toLocaleDateString(langStore.lang === 'en' ? 'en-US' : 'zh-CN', {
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

// 综合分享弹窗
const showComprehensiveShareModal = ref(false)
const comprehensiveShareId = ref('')
const comprehensiveShareUrl = ref('')
const comprehensiveReport = ref<AnnualReportData | null>(null)
const loadingReport = ref(false)

const openComprehensiveShareModal = async (share: ShareListItem, e: Event) => {
  e.stopPropagation()
  comprehensiveShareId.value = share.share_id
  comprehensiveShareUrl.value = share.share_url
  comprehensiveReport.value = null
  showComprehensiveShareModal.value = true

  // 加载 report 数据
  loadingReport.value = true
  try {
    const res = await fetch(`${API_BASE}/share/${share.share_id}`)
    const j = await res.json()
    if (j.status === 'success' && j.data?.report) {
      comprehensiveReport.value = j.data.report
    }
  } catch (err) {
    console.error('Failed to load report:', err)
  } finally {
    loadingReport.value = false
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
      <button @click="router.push('/')" class="back-link">{{ t('ms_back') }}</button>
      <h1>{{ t('ms_page_title') }}</h1>
    </div>

    <!-- 未登录：显示登录/注册 -->
    <div v-if="!authStore.isLoggedIn" class="auth-section">
      <div class="auth-card">
        <h2>{{ isRegisterMode ? t('ms_register_title') : t('ms_login_title') }}</h2>
        <p class="auth-hint">{{ t('ms_login_hint') }}</p>

        <form @submit.prevent="handleAuth" class="auth-form">
          <input
            v-model="username"
            type="text"
            :placeholder="t('share_username')"
            class="auth-input"
            autocomplete="username"
          />
          <input
            v-model="password"
            type="password"
            :placeholder="t('share_password')"
            class="auth-input"
            autocomplete="current-password"
          />
          <p v-if="authError" class="auth-error">{{ authError }}</p>
          <button type="submit" class="auth-submit" :disabled="authLoading">
            {{ authLoading ? t('share_processing') : (isRegisterMode ? t('share_register') : t('share_login')) }}
          </button>
        </form>

        <button @click="isRegisterMode = !isRegisterMode" class="toggle-mode">
          {{ isRegisterMode ? t('ms_has_account') : t('ms_no_account') }}
        </button>
      </div>
    </div>

    <!-- 已登录：显示分享列表 -->
    <div v-else class="shares-section">
      <div class="user-bar">
        <span class="user-name">{{ authStore.user?.username }}</span>
        <div class="user-bar-actions">
          <button @click="authStore.logout()" class="logout-btn">{{ t('menu_logout') }}</button>
        </div>
      </div>

      <!-- 画匣子标题栏 -->
      <div class="shares-header" v-if="shares.length > 0">
        <h2>{{ t('ms_section_title') }}</h2>
      </div>

      <div v-if="sharesLoading" class="shares-loading">{{ t('ms_loading') }}</div>
      <div v-else-if="sharesError" class="shares-error">{{ sharesError }}</div>
      <div v-else-if="shares.length === 0" class="shares-empty">
        <p>{{ t('ms_empty') }}</p>
        <button @click="router.push('/')" class="create-btn">{{ t('ms_create_btn') }}</button>
      </div>

      <div v-else class="shares-list">
        <div v-for="share in shares" :key="share.share_id" class="share-item">
          <div class="share-info">
            <h3 class="share-title">{{ share.report_title }}</h3>
            <p class="share-date">{{ formatDate(share.created_at) }}</p>
          </div>
          <div class="share-actions">
            <a :href="share.share_url" target="_blank" class="action-btn view-btn">{{ t('ms_view_btn') }}</a>
            <button @click="copyLink(share.share_url, share.share_id)" class="action-btn copy-btn">
              {{ copySuccessId === share.share_id ? t('btn_copied') : t('btn_copy_link') }}
            </button>
            <button @click="openShareModal(share, 'edit', $event)" class="action-btn edit-btn">{{ t('ms_edit_btn') }}</button>
            <button @click="openComprehensiveShareModal(share, $event)" class="action-btn share-manage-btn">{{ t('btn_share') }}</button>
            <button @click="confirmDelete(share.share_id, $event)" class="action-btn delete-btn">{{ t('btn_delete') }}</button>
          </div>
        </div>
      </div>

    </div>

    <!-- 删除确认对话框 -->
    <div v-if="deleteConfirmId" class="modal-overlay" @click.self="cancelDelete">
      <div class="merge-dialog">
        <h3>{{ t('delete_title') }}</h3>
        <p class="merge-hint">{{ t('delete_confirm_text') }}</p>
        <div class="merge-dialog-actions">
          <button @click="cancelDelete" class="merge-cancel-btn">{{ t('btn_cancel') }}</button>
          <button @click="executeDelete" class="delete-confirm-btn" :disabled="isDeleting">
            {{ isDeleting ? t('btn_deleting') : t('btn_confirm_delete') }}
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

    <!-- 综合分享弹窗 -->
    <ComprehensiveShareModal
      v-if="showComprehensiveShareModal && comprehensiveShareId"
      :shareId="comprehensiveShareId"
      :shareUrl="comprehensiveShareUrl"
      :report="comprehensiveReport"
      :loading="loadingReport"
      @close="showComprehensiveShareModal = false"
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

/* 画匣子标题栏 */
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

.is-light .share-item {
  background: #f0f0f0;
  border: 1px solid rgba(0, 0, 0, 0.15);
}

.is-light .share-item:hover {
  background: #f3f3f3;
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

.merge-dialog-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.merge-cancel-btn {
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
