<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'

const emit = defineEmits<{
  'saving-memory': []
}>()

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()

// ── 用户菜单 ──
const showUserMenu = ref(false)

// ── 登录/注册面板 ──
const showAuthPanel = ref(false)
const authIsRegister = ref(false)
const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)

const handleQuickAuth = async () => {
  authError.value = ''
  authLoading.value = true
  // 登录前检测是否有待保存的回忆
  const hasPendingSession = !!localStorage.getItem('pianyu_pending_session')
  try {
    if (authIsRegister.value) {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthPanel.value = false
    authUsername.value = ''
    authPassword.value = ''
    // 若有新回忆待保存，通知父组件显示遮罩后刷新页面
    if (hasPendingSession) {
      emit('saving-memory')
      setTimeout(() => { window.location.reload() }, 1200)
    }
  } catch (error: any) {
    authError.value = error.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

/** 供父组件通过 ref 调用，以编程方式打开登录面板 */
const openPanel = () => {
  showAuthPanel.value = true
}

defineExpose({ openPanel })
</script>

<template>
  <!-- 已登录：显示头像菜单 -->
  <div v-if="authStore.isLoggedIn" class="user-menu-wrapper">
    <button @click="showUserMenu = !showUserMenu" class="circle-btn user-avatar-btn">
      {{ authStore.user?.username?.charAt(0)?.toUpperCase() || '?' }}
    </button>
    <div v-if="showUserMenu" class="user-dropdown-card" @click="showUserMenu = false">
      <div class="username-label">{{ authStore.user?.username }}</div>
      <div class="dropdown-divider"></div>
      <button
        class="dropdown-link"
        @click.stop="showUserMenu = false; router.push('/my-shares')"
        @touchend.stop.prevent="showUserMenu = false; router.push('/my-shares')"
      >片语集</button>
      <button @click="authStore.logout()" class="dropdown-link logout-text">退出登录</button>
    </div>
  </div>

  <!-- 未登录：显示登录按钮 -->
  <button v-else @click="showAuthPanel = true" class="circle-btn login-btn">
    登录
  </button>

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
</template>

<!-- 非 scoped：依赖全局 DOM 中祖先 .is-dark/.is-light 进行主题切换 -->
<style>
@import '../../styles/auth/login.css';
</style>
