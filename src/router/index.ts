import { createRouter, createWebHistory } from 'vue-router'
import UploadView from '../views/UploadView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'upload',
      component: UploadView,
    },
    {
      path: '/play',
      name: 'play',
      component: () => import('../views/PlayView.vue'),
    },
    {
      path: '/share/:shareId',
      name: 'share',
      component: () => import('../views/SharePlayView.vue'),
      props: true,
    },
    {
      path: '/my-shares',
      name: 'myShares',
      component: () => import('../views/MySharesView.vue'),
    },
  ],
})

export default router
