import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { AuthUser, ShareListItem } from '@/types'
import { API_BASE } from '@/constants/api'

const AUTH_TOKEN_KEY = 'auth_token'
const AUTH_USER_KEY = 'auth_user'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(null)
  const user = ref<{ user_id: string; username: string; avatar_url?: string | null; default_display_name?: string | null } | null>(null)

  const isLoggedIn = computed(() => !!token.value && !!user.value)

  // 从 localStorage 恢复
  const loadFromStorage = () => {
    const savedToken = localStorage.getItem(AUTH_TOKEN_KEY)
    const savedUser = localStorage.getItem(AUTH_USER_KEY)
    if (savedToken && savedUser) {
      token.value = savedToken
      try {
        const parsed = JSON.parse(savedUser)
        // 修正旧数据中存储的 http://localhost 绝对路径 → 相对路径，避免 Mixed Content 错误
        if (parsed?.avatar_url?.startsWith('http://')) {
          try {
            parsed.avatar_url = new URL(parsed.avatar_url).pathname
          } catch {
            parsed.avatar_url = null
          }
        }
        user.value = parsed
      } catch {
        user.value = null
      }
    }
  }

  const saveToStorage = () => {
    if (token.value && user.value) {
      localStorage.setItem(AUTH_TOKEN_KEY, token.value)
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user.value))
    }
  }

  // 登录/注册后尝试关联未登录时的session
  const claimPendingSession = async (authToken: string) => {
    const pendingSessionId = localStorage.getItem('pianyu_pending_session')
    if (!pendingSessionId) return

    try {
      await fetch(`${API_BASE}/user/claim-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ session_id: pendingSessionId })
      })
      localStorage.removeItem('pianyu_pending_session')
    } catch (e) {
      console.warn('关联session失败:', e)
    }
  }

  const register = async (username: string, password: string) => {
    const response = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })

    const result = await response.json()

    if (result.status === 'success' && result.data) {
      const data = result.data as AuthUser
      token.value = data.token
      user.value = { user_id: data.user_id, username: data.username, avatar_url: null }
      saveToStorage()
      localStorage.setItem(AUTH_TOKEN_KEY, data.token)
      await claimPendingSession(data.token)
      return data
    } else {
      throw new Error(result.message || '注册失败')
    }
  }

  const login = async (username: string, password: string) => {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })

    const result = await response.json()

    if (result.status === 'success' && result.data) {
      const data = result.data as AuthUser
      token.value = data.token
      user.value = { user_id: data.user_id, username: data.username, avatar_url: null }
      saveToStorage()
      localStorage.setItem(AUTH_TOKEN_KEY, data.token)
      await claimPendingSession(data.token)
      // 登录后异步拉取头像等完整信息
      fetchMe().catch(() => {})
      return data
    } else {
      throw new Error(result.message || '登录失败')
    }
  }

  const logout = () => {
    token.value = null
    user.value = null
    localStorage.removeItem(AUTH_TOKEN_KEY)
    localStorage.removeItem(AUTH_USER_KEY)
    // 清掉上一个用户残留的 reportStore 状态与缓存（含 savedShareId），
    // 否则下次登录后上传新图，saveShare 会因 savedShareId 仍在而早返回旧 share，新图变成"鬼图"
    import('./report').then(({ useReportStore }) => {
      try { useReportStore().reset() } catch { /* silent */ }
    }).catch(() => { /* silent */ })
  }

  /** 获取当前用户完整信息（含 avatar_url） */
  const fetchMe = async () => {
    if (!token.value) return
    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        headers: { 'Authorization': `Bearer ${token.value}` }
      })
      const result = await response.json()
      if (result.status === 'success' && result.data && user.value) {
        user.value = {
          ...user.value,
          avatar_url: result.data.avatar_url ?? null,
          default_display_name: result.data.default_display_name ?? null,
        }
        saveToStorage()
      }
    } catch (e) {
      console.warn('fetchMe 失败:', e)
    }
  }

  /** 通过用户名找回密码（无验证，直接重置） */
  const resetPassword = async (username: string, newPassword: string) => {
    const response = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, new_password: newPassword })
    })
    const result = await response.json()
    if (result.status !== 'success') {
      throw new Error(result.message || '重置失败')
    }
    return result.message
  }

  /** 上传头像（multipart），成功后更新本地 user.avatar_url */
  const uploadAvatar = async (file: File) => {
    if (!token.value) throw new Error('未登录')
    const formData = new FormData()
    formData.append('avatar', file)

    const response = await fetch(`${API_BASE}/auth/upload-avatar`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token.value}` },
      body: formData
    })
    const result = await response.json()
    if (result.status === 'success' && result.data && user.value) {
      user.value = { ...user.value, avatar_url: result.data.avatar_url }
      saveToStorage()
      return result.data.avatar_url as string
    } else {
      throw new Error(result.message || '上传失败')
    }
  }

  /** 更新账号默认署名 */
  const updateDefaultDisplayName = async (name: string) => {
    if (!token.value) throw new Error('未登录')
    const response = await fetch(`${API_BASE}/auth/default-display-name`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token.value}` },
      body: JSON.stringify({ default_display_name: name })
    })
    const result = await response.json()
    if (result.status === 'success' && user.value) {
      user.value = { ...user.value, default_display_name: result.data.default_display_name || null }
      saveToStorage()
      return result.data.default_display_name as string
    } else {
      throw new Error(result.message || '更新失败')
    }
  }

  const fetchMyShares = async (type?: 'personal' | 'liked'): Promise<ShareListItem[]> => {
    if (!token.value) throw new Error('未登录')

    const url = type ? `${API_BASE}/user/shares?type=${type}` : `${API_BASE}/user/shares`
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${token.value}` }
    })

    const result = await response.json()

    if (result.status === 'success' && result.data) {
      return result.data.shares as ShareListItem[]
    } else {
      throw new Error(result.message || '获取分享列表失败')
    }
  }

  // 初始化时恢复
  loadFromStorage()
  // 有 token 时异步刷新头像
  if (token.value) {
    fetchMe().catch(() => {})
  }

  return {
    token,
    user,
    isLoggedIn,
    register,
    login,
    logout,
    fetchMe,
    resetPassword,
    uploadAvatar,
    updateDefaultDisplayName,
    fetchMyShares,
    loadFromStorage
  }
})
