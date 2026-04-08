<script setup lang="ts">
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'

defineProps<{ showBack: boolean }>()
const emit = defineEmits<{ back: [] }>()

const themeStore = useThemeStore()
const langStore = useLangStore()
</script>

<template>
  <header class="top-nav-bar">
    <div class="nav-left">
      <button v-if="showBack" @click="emit('back')" class="circle-btn">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" stroke-width="2"/></svg>
      </button>
    </div>
    <div class="nav-right">
      <button @click="langStore.toggle()" class="circle-btn lang-toggle-btn" :title="langStore.t('lang_toggle')">
        {{ langStore.t('lang_toggle') }}
      </button>
      <button @click="themeStore.toggle()" class="circle-btn">
        <svg v-if="themeStore.isDark" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
        <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>
      </button>
      <slot />
    </div>
  </header>
</template>

<style>
@import '../../styles/globals/buttons.css';
</style>
