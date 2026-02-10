<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import type { ShareListItem } from '@/types'

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()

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

const copyLink = async (shareUrl: string, shareId: string) => {
  const fullUrl = buildFullUrl(shareUrl)
  try {
    await navigator.clipboard.writeText(fullUrl)
  } catch {
    const input = document.createElement('input')
    input.value = fullUrl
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
        <button @click="authStore.logout()" class="logout-btn">退出登录</button>
      </div>

      <div v-if="sharesLoading" class="shares-loading">加载中...</div>
      <div v-else-if="sharesError" class="shares-error">{{ sharesError }}</div>
      <div v-else-if="shares.length === 0" class="shares-empty">
        <p>还没有分享记录</p>
        <button @click="router.push('/')" class="create-btn">去创建一个</button>
      </div>

      <div v-else class="shares-list">
        <div v-for="share in shares" :key="share.share_id" class="share-item">
          <div class="share-info">
            <h3 class="share-title">{{ share.report_title }}</h3>
            <p class="share-date">{{ formatDate(share.created_at) }}</p>
          </div>
          <div class="share-actions">
            <a :href="share.share_url" target="_blank" class="action-btn view-btn">查看</a>
            <button @click="copyLink(share.share_url, share.share_id)" class="action-btn copy-btn">
              {{ copySuccessId === share.share_id ? '已复制!' : '复制链接' }}
            </button>
          </div>
        </div>
      </div>
    </div>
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

.is-dark .user-bar {
  background: rgba(255, 255, 255, 0.05);
}

.is-light .user-bar {
  background: #f9f9f9;
}

.user-name {
  font-weight: 600;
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

.view-btn {
  background: rgba(102, 126, 234, 0.3);
}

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
