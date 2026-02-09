<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { ShareListItem } from '@/types'

const router = useRouter()
const authStore = useAuthStore()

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
  <div class="my-shares-page">
    <div class="page-header">
      <button @click="router.push('/')" class="back-link">← 返回首页</button>
      <h1>我的分享</h1>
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
  background: #0a0a0a;
  color: white;
  padding: 2rem;
  max-width: 700px;
  margin: 0 auto;
}

.page-header {
  margin-bottom: 2rem;
}

.back-link {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  font-size: 0.9rem;
  padding: 0;
  margin-bottom: 1rem;
  display: block;
}

.back-link:hover {
  color: white;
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
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  padding: 2rem;
  text-align: center;
}

.auth-card h2 {
  font-size: 1.3rem;
  margin-bottom: 0.5rem;
}

.auth-hint {
  color: rgba(255, 255, 255, 0.5);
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
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  color: white;
  font-size: 1rem;
  outline: none;
}

.auth-input:focus {
  border-color: rgba(102, 126, 234, 0.6);
}

.auth-input::placeholder {
  color: rgba(255, 255, 255, 0.35);
}

.auth-error {
  color: #ff6b6b;
  font-size: 0.85rem;
  text-align: left;
}

.auth-submit {
  padding: 0.75rem;
  background: rgba(102, 126, 234, 0.6);
  border: none;
  border-radius: 8px;
  color: white;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s;
}

.auth-submit:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.8);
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
  background: rgba(255, 255, 255, 0.05);
  border-radius: 10px;
}

.user-name {
  font-weight: 600;
}

.logout-btn {
  background: none;
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.6);
  padding: 0.4rem 0.8rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8rem;
}

.logout-btn:hover {
  color: white;
  border-color: rgba(255, 255, 255, 0.3);
}

/* 分享列表 */
.shares-loading, .shares-error, .shares-empty {
  text-align: center;
  padding: 3rem 0;
  color: rgba(255, 255, 255, 0.5);
}

.shares-error {
  color: #ff6b6b;
}

.create-btn {
  display: inline-block;
  margin-top: 1rem;
  padding: 0.6rem 1.5rem;
  background: rgba(102, 126, 234, 0.5);
  border: none;
  border-radius: 8px;
  color: white;
  cursor: pointer;
  font-size: 0.9rem;
}

.create-btn:hover {
  background: rgba(102, 126, 234, 0.7);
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
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  transition: background 0.2s;
}

.share-item:hover {
  background: rgba(255, 255, 255, 0.07);
}

.share-title {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.share-date {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.4);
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
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.05);
  color: white;
}

.action-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.view-btn {
  background: rgba(102, 126, 234, 0.3);
  border-color: rgba(102, 126, 234, 0.5);
}

.view-btn:hover {
  background: rgba(102, 126, 234, 0.5);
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
