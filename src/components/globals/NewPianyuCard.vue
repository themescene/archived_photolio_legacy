<script setup lang="ts">
const emit = defineEmits<{ 'new-pianyu': [] }>()
</script>

<template>
  <button @click="emit('new-pianyu')" class="action-card-btn new-pianyu-card">
    <div class="card-text">
      <h2 class="card-title">新建画匣子</h2>
      <p class="card-desc">记录此刻的心情</p>
    </div>
    <div class="card-icon-plus">+</div>
  </button>
</template>

<style>
@import '../../styles/globals/buttons.css';
</style>
