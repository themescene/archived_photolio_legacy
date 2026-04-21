<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import devwechatImg from '@/assets/devwechat.png'

const emit = defineEmits<{
  'saving-memory': []
}>()

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

// ── 用户菜单 ──
const showUserMenu = ref(false)

// ── 登录/注册/找回密码 面板 ──
const showAuthPanel = ref(false)
// mode: 'login' | 'register' | 'forgot' | 'forgot-contact' | 'forgot-dev'
const authMode = ref<'login' | 'register' | 'forgot' | 'forgot-contact' | 'forgot-dev'>('login')

const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)
const authSuccess = ref('')

// 找回密码专用字段
const forgotUsername = ref('')
const forgotNewPassword = ref('')
const forgotConfirmPassword = ref('')

// ── 头像上传 & 个人资料 ──
const showProfileModal = ref(false)
const avatarUploading = ref(false)
const avatarError = ref('')
const avatarInput = ref<HTMLInputElement | null>(null)

// 默认署名编辑
const editingDisplayName = ref(false)
const displayNameInput = ref('')
const displayNameSaving = ref(false)
const displayNameError = ref('')
const displayNameSuccess = ref(false)

const openDisplayNameEdit = () => {
  displayNameInput.value = authStore.user?.default_display_name || ''
  displayNameError.value = ''
  displayNameSuccess.value = false
  editingDisplayName.value = true
}

const saveDisplayName = async () => {
  displayNameError.value = ''
  displayNameSaving.value = true
  try {
    await authStore.updateDefaultDisplayName(displayNameInput.value)
    displayNameSuccess.value = true
    setTimeout(() => {
      displayNameSuccess.value = false
      editingDisplayName.value = false
    }, 1200)
  } catch (e: any) {
    displayNameError.value = e.message || t('auth_save_failed')
  } finally {
    displayNameSaving.value = false
  }
}

// ── 登录/注册 ──
const handleQuickAuth = async () => {
  authError.value = ''
  authSuccess.value = ''
  authLoading.value = true
  const hasPendingSession = !!localStorage.getItem('pianyu_pending_session')
  try {
    if (authMode.value === 'register') {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthPanel.value = false
    authUsername.value = ''
    authPassword.value = ''
    if (hasPendingSession) {
      emit('saving-memory')
      setTimeout(() => { window.location.reload() }, 1200)
    }
  } catch (error: any) {
    authError.value = error.message || t('share_op_failed')
  } finally {
    authLoading.value = false
  }
}

// ── 找回密码 ──
const handleForgotPassword = () => {
  authError.value = ''
  authSuccess.value = ''
  if (!forgotUsername.value.trim()) {
    authError.value = t('auth_username_required')
    return
  }
  if (forgotUsername.value.trim() === 'test25') {
    authMode.value = 'forgot-dev'
  } else {
    switchMode('forgot-contact')
  }
}

// 开发者彩蛋：实际密码重置
const handleDevReset = async () => {
  authError.value = ''
  authSuccess.value = ''
  if (!forgotNewPassword.value) {
    authError.value = t('auth_new_password_required')
    return
  }
  if (forgotNewPassword.value.length < 4) {
    authError.value = t('auth_password_min_length')
    return
  }
  if (forgotNewPassword.value !== forgotConfirmPassword.value) {
    authError.value = t('auth_password_mismatch')
    return
  }
  authLoading.value = true
  try {
    await authStore.resetPassword(forgotUsername.value.trim(), forgotNewPassword.value)
    authSuccess.value = t('auth_reset_success')
    setTimeout(() => {
      authMode.value = 'login'
      authSuccess.value = ''
      authUsername.value = forgotUsername.value
      forgotUsername.value = ''
      forgotNewPassword.value = ''
      forgotConfirmPassword.value = ''
    }, 1500)
  } catch (error: any) {
    authError.value = error.message || t('auth_reset_failed')
  } finally {
    authLoading.value = false
  }
}

const openForgot = () => {
  authError.value = ''
  authSuccess.value = ''
  authMode.value = 'forgot'
}

const switchMode = (mode: 'login' | 'register' | 'forgot' | 'forgot-contact' | 'forgot-dev') => {
  authMode.value = mode
  authError.value = ''
  authSuccess.value = ''
}

// ── 头像上传 ──
const triggerAvatarUpload = () => {
  avatarInput.value?.click()
}

const handleAvatarChange = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  avatarError.value = ''
  avatarUploading.value = true
  try {
    await authStore.uploadAvatar(file)
  } catch (err: any) {
    avatarError.value = err.message || t('auth_upload_failed')
  } finally {
    avatarUploading.value = false
    // 清空 input 以便重复选同一文件
    if (avatarInput.value) avatarInput.value.value = ''
  }
}

/** 供父组件通过 ref 调用，以编程方式打开登录面板 */
const openPanel = () => {
  showAuthPanel.value = true
  authMode.value = 'login'
}

defineExpose({ openPanel })
</script>

<template>
  <!-- 已登录：显示头像菜单 -->
  <div v-if="authStore.isLoggedIn" class="user-menu-wrapper">
    <button @click="showUserMenu = !showUserMenu" class="circle-btn user-avatar-btn">
      <img
        v-if="authStore.user?.avatar_url"
        :src="authStore.user.avatar_url"
        class="user-avatar-img"
        alt="avatar"
      />
      <span v-else>{{ authStore.user?.username?.charAt(0)?.toUpperCase() || '?' }}</span>
    </button>
    <div v-if="showUserMenu" class="user-dropdown-card" @click="showUserMenu = false">
      <div class="username-label">{{ authStore.user?.username }}</div>
      <div class="dropdown-divider"></div>
      <button
        class="dropdown-link"
        @click.stop="showUserMenu = false; showProfileModal = true; avatarError = ''"
        @touchend.stop.prevent="showUserMenu = false; showProfileModal = true; avatarError = ''"
      >{{ t('menu_edit_avatar') }}</button>
      <button
        class="dropdown-link"
        @click.stop="showUserMenu = false; router.push('/my-shares')"
        @touchend.stop.prevent="showUserMenu = false; router.push('/my-shares')"
      >{{ t('menu_my_memories') }}</button>
      <button @click="authStore.logout()" class="dropdown-link logout-text">{{ t('menu_logout') }}</button>
    </div>
  </div>

  <!-- 未登录：显示登录按钮 -->
  <button v-else @click="showAuthPanel = true; authMode = 'login'" class="circle-btn login-btn">
    {{ t('btn_login') }}
  </button>

  <!-- ══════════════ 登录/注册/找回密码 面板 ══════════════ -->
  <div v-if="showAuthPanel" class="auth-overlay">
    <div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

      <!-- 登录 / 注册 模式 -->
      <template v-if="authMode === 'login' || authMode === 'register'">
        <div class="auth-tabs-row">
          <div class="auth-tabs">
            <button :class="{ active: authMode === 'login' }" @click="switchMode('login')">{{ t('share_login') }}</button>
            <button :class="{ active: authMode === 'register' }" @click="switchMode('register')">{{ t('share_register') }}</button>
          </div>
          <button class="auth-close-btn" @click="showAuthPanel = false">✕</button>
        </div>
        <input v-model="authUsername" type="text" :placeholder="t('share_username')" class="auth-input" @keyup.enter="handleQuickAuth" />
        <input v-model="authPassword" type="password" :placeholder="t('share_password')" class="auth-input" @keyup.enter="handleQuickAuth" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <button @click="handleQuickAuth" :disabled="authLoading" class="auth-submit-btn">
          {{ authLoading ? t('share_processing') : (authMode === 'register' ? t('share_register') : t('share_login')) }}
        </button>
        <button class="auth-text-link" @click="openForgot">{{ t('auth_forgot_password') }}</button>
      </template>

      <!-- 找回密码 模式 -->
      <template v-else-if="authMode === 'forgot'">
        <div class="auth-header-row">
          <button class="auth-back-btn" @click="switchMode('login')">{{ t('auth_back') }}</button>
          <span class="auth-panel-title">{{ t('auth_forgot_title') }}</span>
        </div>
        <p class="auth-hint">输入你的用户名，我们将引导你联系客服找回密码</p>
        <input v-model="forgotUsername" type="text" :placeholder="t('share_username')" class="auth-input" @keyup.enter="handleForgotPassword" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <button @click="handleForgotPassword" class="auth-submit-btn">完成</button>
      </template>

      <!-- 开发者彩蛋：密码重置表单（用户名 = test25） -->
      <template v-else-if="authMode === 'forgot-dev'">
        <div class="auth-header-row">
          <button class="auth-back-btn" @click="switchMode('forgot')">{{ t('auth_back') }}</button>
          <span class="auth-panel-title">重置密码</span>
        </div>
        <input v-model="forgotUsername" type="text" :placeholder="t('share_username')" class="auth-input" />
        <input v-model="forgotNewPassword" type="password" :placeholder="t('auth_new_password_placeholder')" class="auth-input" />
        <input v-model="forgotConfirmPassword" type="password" :placeholder="t('auth_confirm_password_placeholder')" class="auth-input" @keyup.enter="handleDevReset" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <p v-if="authSuccess" class="auth-success">{{ authSuccess }}</p>
        <button @click="handleDevReset" :disabled="authLoading" class="auth-submit-btn">
          {{ authLoading ? t('auth_resetting') : t('auth_reset_btn') }}
        </button>
      </template>

      <!-- 联系开发者 模式（忘记用户名） -->
      <template v-else-if="authMode === 'forgot-contact'">
        <div class="auth-header-row">
          <button class="auth-back-btn" @click="switchMode('forgot')">{{ t('auth_back') }}</button>
          <span class="auth-panel-title">{{ t('auth_contact_title') }}</span>
        </div>
        <p class="auth-hint">{{ t('auth_contact_hint') }}</p>
        <div class="wechat-qr-wrapper">
          <img :src="devwechatImg" alt="developer wechat qr" class="wechat-qr-img" />
        </div>
        <p class="auth-hint auth-hint-small">{{ t('auth_contact_note') }}</p>
      </template>

    </div>
  </div>

  <!-- ══════════════ 头像 & 资料编辑弹窗 ══════════════ -->
  <div v-if="showProfileModal" class="auth-overlay">
    <div class="auth-panel profile-modal" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
      <div class="auth-header-row">
        <span class="auth-panel-title">{{ t('profile_title') }}</span>
        <button class="auth-back-btn" @click="showProfileModal = false"><SvgIcon name="close" size="1em" /></button>
      </div>

      <!-- 当前头像预览 -->
      <div class="avatar-preview-wrapper">
        <img
          v-if="authStore.user?.avatar_url"
          :src="authStore.user.avatar_url"
          class="avatar-preview-img"
          alt="avatar"
        />
        <div v-else class="avatar-preview-placeholder">
          {{ authStore.user?.username?.charAt(0)?.toUpperCase() || '?' }}
        </div>
      </div>

      <p class="auth-hint">{{ t('profile_avatar_hint') }}</p>
      <p v-if="avatarError" class="auth-error">{{ avatarError }}</p>

      <!-- 隐藏 file input -->
      <input
        ref="avatarInput"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        style="display:none"
        @change="handleAvatarChange"
      />

      <button @click="triggerAvatarUpload" :disabled="avatarUploading" class="auth-submit-btn">
        {{ avatarUploading ? t('profile_uploading') : t('profile_select_avatar') }}
      </button>

      <!-- 默认署名 -->
      <div class="profile-divider"></div>
      <p class="auth-hint profile-hint-label">{{ t('profile_display_name_label') }}</p>
      <p class="auth-hint" style="font-size:0.75rem;margin-top:-0.4rem;">{{ t('profile_display_name_hint') }}</p>
      <template v-if="!editingDisplayName">
        <div class="display-name-row">
          <span class="display-name-value">{{ authStore.user?.default_display_name || t('profile_display_name_empty') }}</span>
          <button class="display-name-edit-btn" @click="openDisplayNameEdit">{{ t('profile_edit_btn') }}</button>
        </div>
      </template>
      <template v-else>
        <input
          v-model="displayNameInput"
          class="auth-input"
          :placeholder="t('profile_display_name_placeholder')"
          maxlength="20"
          @keyup.enter="saveDisplayName"
        />
        <p v-if="displayNameError" class="auth-error">{{ displayNameError }}</p>
        <p v-if="displayNameSuccess" class="auth-success">{{ t('profile_saved') }}</p>
        <div class="display-name-actions">
          <button class="auth-text-link" @click="editingDisplayName = false">{{ t('btn_cancel') }}</button>
          <button @click="saveDisplayName" :disabled="displayNameSaving" class="auth-submit-btn" style="flex:1">
            {{ displayNameSaving ? t('profile_saving') : t('profile_save_btn') }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.profile-divider {
  height: 1px;
  background: rgba(128, 128, 128, 0.2);
  margin: 0.5rem 0;
}
.profile-hint-label {
  font-weight: 600;
  margin-bottom: 0.1rem;
}
.display-name-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0;
}
.display-name-value {
  flex: 1;
  font-size: 0.9rem;
  opacity: 0.8;
}
.display-name-edit-btn {
  font-size: 0.78rem;
  padding: 0.25rem 0.65rem;
  border-radius: 6px;
  border: 1px solid rgba(102, 126, 234, 0.5);
  background: rgba(102, 126, 234, 0.2);
  color: rgba(180, 200, 255, 0.9);
  cursor: pointer;
  transition: background 0.2s;
  white-space: nowrap;
}
.display-name-edit-btn:hover { background: rgba(102, 126, 234, 0.4); }
.display-name-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
</style>

<!-- 非 scoped：依赖全局 DOM 中祖先 .is-dark/.is-light 进行主题切换 -->
<style>
@import '../../styles/auth/login.css';
</style>
