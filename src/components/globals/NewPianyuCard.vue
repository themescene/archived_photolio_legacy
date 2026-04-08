<script setup lang="ts">
import { useLangStore } from '@/stores/lang'

const emit = defineEmits<{ 'new-pianyu': [] }>()
const langStore = useLangStore()
</script>

<template>
  <button @click="emit('new-pianyu')" class="action-card-btn new-pianyu-card">
    <div class="card-text">
      <h2 class="card-title">{{ langStore.t('new_pianyu') }}</h2>
      <p class="card-desc">{{ langStore.t('new_pianyu_desc') }}</p>
    </div>
    <div class="card-icon-plus">+</div>
  </button>
</template>

<style>
@import '../../styles/globals/buttons.css';
</style>
