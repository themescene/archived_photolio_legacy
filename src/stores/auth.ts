import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { AuthUser, ShareListItem } from '@/types'

const AUTH_TOKEN_KEY = 'auth_token'
const AUTH_USER_KEY = 'auth_user'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(null)
  const user = ref<{ user_id: string; username: string } | null>(null)

  const isLoggedIn = computed(() => !!token.value && !!user.value)

  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'

  // 从 localStorage 恢复
  const loadFromStorage = () => {
    const savedToken = localStorage.getItem(AUTH_TOKEN_KEY)
    const savedUser = localStorage.getItem(AUTH_USER_KEY)
    if (savedToken && savedUser) {
      token.value = savedToken
      try {
        user.value = JSON.parse(savedUser)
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
      await fetch(`${apiBaseUrl}/user/claim-session`, {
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
    const response = await fetch(`${apiBaseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })

    const result = await response.json()

    if (result.status === 'success' && result.data) {
      const data = result.data as AuthUser
      token.value = data.token
      user.value = { user_id: data.user_id, username: data.username }
      saveToStorage()
      localStorage.setItem(AUTH_TOKEN_KEY, data.token)
      await claimPendingSession(data.token)
      return data
    } else {
      throw new Error(result.message || '注册失败')
    }
  }

  const login = async (username: string, password: string) => {
    const response = await fetch(`${apiBaseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })

    const result = await response.json()

    if (result.status === 'success' && result.data) {
      const data = result.data as AuthUser
      token.value = data.token
      user.value = { user_id: data.user_id, username: data.username }
      saveToStorage()
      localStorage.setItem(AUTH_TOKEN_KEY, data.token)
      await claimPendingSession(data.token)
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
  }

  const fetchMyShares = async (): Promise<ShareListItem[]> => {
    if (!token.value) throw new Error('未登录')

    const response = await fetch(`${apiBaseUrl}/user/shares`, {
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

  return {
    token,
    user,
    isLoggedIn,
    register,
    login,
    logout,
    fetchMyShares,
    loadFromStorage
  }
})
