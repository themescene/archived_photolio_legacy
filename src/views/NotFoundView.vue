<script setup lang="ts">
import { useRouter } from 'vue-router'

const router = useRouter()
</script>

<template>
  <div class="min-h-screen flex flex-col items-center justify-center bg-gray-950 text-center px-6">
    <p class="text-2xl font-medium text-gray-100 mb-3">哎呀，这段记忆好像断片了～</p>
    <p class="text-sm text-gray-400 mb-8">先回首页看看吧</p>
    <button
      class="px-6 py-2 rounded-full bg-gray-800 text-white text-sm hover:bg-gray-700 transition-colors"
      @click="router.replace('/')"
    >
      返回首页
    </button>
  </div>
</template>
