import { createRouter, createWebHistory } from 'vue-router'
import UploadView from '../views/UploadView.vue'
import { useLoadingStore } from '../stores/loading'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'upload',
      component: UploadView,
      // 拦截 ?preset=<id> 直链：不要再展示「新建画匣子」单按钮全屏页，
      // 转到 NFC 卡片页让用户选模式（图文/视频/音频/文件）。
      // action=upload 是从卡片页「图文」入口正常跳过来的，必须放行。
      beforeEnter: (to) => {
        const preset = (to.query.preset as string | undefined)?.trim()
        if (preset && to.query.action !== 'upload') {
          const isNfcUid = /^04[0-9A-Fa-f]{12}$/i.test(preset)
          const normalized = isNfcUid ? preset.toUpperCase() : preset
          try { localStorage.setItem('pianyu_active_preset', normalized) } catch { /* silent */ }
          return {
            name: 'nfcVideo',
            query: isNfcUid ? { uid: normalized } : { preset: normalized },
          }
        }
      },
    },
    {
      path: '/play',
      name: 'play',
      component: () => import('../views/PlayView.vue'),
    },
    {
      // NFC UID Mirroring 落地页：处理 /share/?uid=04XXXX 格式的 URL
      path: '/share/',
      name: 'nfcUidLanding',
      component: () => import('../views/NfcUidLandingView.vue'),
    },
    {
      path: '/share/:shareId',
      name: 'share',
      component: () => import('../views/SharePlayView.vue'),
      props: true,
    },
    {
      // 带邀请码的分享路由：visitng this URL joins user as editor
      path: '/share/:shareId/:inviteCode',
      name: 'shareWithInvite',
      component: () => import('../views/SharePlayView.vue'),
      props: true,
    },
    {
      path: '/my-shares',
      name: 'myShares',
      component: () => import('../views/MySharesView.vue'),
    },
    {
      path: '/couplet-game',
      name: 'coupletGame',
      component: () => import('../views/CoupletGameView.vue'),
    },
    {
      path: '/couplet-game/:gameId',
      name: 'coupletGameWithId',
      component: () => import('../views/CoupletGameView.vue'),
      props: true,
    },
    {
      path: '/couplet/:shareId',
      name: 'coupletDisplay',
      component: () => import('../views/CoupletDisplayView.vue'),
      props: true,
    },
    {
      path: '/group/:groupId',
      name: 'groupView',
      component: () => import('../views/GroupView.vue'),
      props: true,
    },
    {
      // NFC 内容类型选择落地页
      path: '/nfc-video',
      name: 'nfcVideo',
      component: () => import('../views/NfcLandingView.vue'),
    },
    {
      // NFC 上传历史记录页
      path: '/nfc-history',
      name: 'nfcHistory',
      component: () => import('../views/NfcHistoryView.vue'),
    },
    {
      path: '/nfc-audio',
      name: 'nfcAudio',
      component: () => import('../views/NfcAudioPlayerView.vue'),
    },
    {
      path: '/nfc-dl',
      name: 'nfcDl',
      component: () => import('../views/NfcFileDownloadView.vue'),
    },
    {
      path: '/p/:presetId',
      name: 'preset',
      component: () => import('../views/PresetView.vue'),
      props: true,
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'notFound',
      component: () => import('../views/NotFoundView.vue'),
    },
  ],
})

// 导航守卫 - 在返回主界面时显示加载遮罩
router.beforeEach((to, from, next) => {
  if (to.name === 'upload' && from.name !== undefined) {
    const loadingStore = useLoadingStore()
    loadingStore.showLoading(500)
  }
  next()
})

export default router
