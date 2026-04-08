<script setup lang="ts">
import { ref } from 'vue'
import { useLangStore } from '@/stores/lang'

const emit = defineEmits<{
  'start-raw-mode': []
  'start-nfc-mode': []
  'start-couplet': []
}>()

const expanded = ref(false)
const langStore = useLangStore()
</script>

<template>
  <div class="more-modes-wrapper">
    <button class="action-card-btn more-modes-card" @click="expanded = !expanded">
      <div class="card-text">
        <h2 class="card-title">{{ langStore.t('more_modes') }}</h2>
        <p class="card-desc">{{ langStore.t('more_modes_desc') }}</p>
      </div>
      <div class="more-modes-arrow" :class="{ open: expanded }">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 8 10 12 14 8" />
        </svg>
      </div>
    </button>

    <div v-if="expanded" class="more-modes-list">
      <button class="mode-item" @click="emit('start-raw-mode')">
        <span class="mode-icon"><SvgIcon name="image" size="1.4rem" /></span>
        <div class="mode-info">
          <span class="mode-name">{{ langStore.t('mode_raw_name') }}</span>
          <span class="mode-desc">{{ langStore.t('mode_raw_desc') }}</span>
        </div>
      </button>
      <button class="mode-item" @click="emit('start-nfc-mode')">
        <span class="mode-icon"><SvgIcon name="phone" size="1.4rem" /></span>
        <div class="mode-info">
          <span class="mode-name">{{ langStore.t('mode_nfc_name') }}</span>
          <span class="mode-desc">{{ langStore.t('mode_nfc_desc') }}</span>
        </div>
      </button>
      <button class="mode-item" @click="emit('start-couplet')">
        <span class="mode-icon"><SvgIcon name="red-envelope" size="1.4rem" /></span>
        <div class="mode-info">
          <span class="mode-name">{{ langStore.t('mode_couplet_name') }}</span>
          <span class="mode-desc">{{ langStore.t('mode_couplet_desc') }}</span>
        </div>
      </button>
    </div>
  </div>
</template>

<style>
/* ── 更多玩法卡片 ── */
.more-modes-wrapper {
  margin-bottom: 1rem;
}

.more-modes-card {
  margin-bottom: 0 !important;
}

.more-modes-card .card-title {
  font-size: 1.1rem;
}

.more-modes-arrow {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 0.25s ease;
  opacity: 0.5;
}

.more-modes-arrow.open {
  transform: rotate(180deg);
}

/* ── 展开列表 ── */
.more-modes-list {
  border-radius: 0 0 16px 16px;
  overflow: hidden;
  margin-top: -1px;
  border: 1px solid;
  border-top: none;
}

.is-dark .more-modes-list {
  background: rgba(255, 255, 255, 0.03);
  border-color: rgba(255, 255, 255, 0.1);
}

.is-light .more-modes-list {
  background: #FDFBF8;
  border-color: rgba(61, 46, 31, 0.08);
}

.mode-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s;
}

.mode-item:not(:last-child) {
  border-bottom: 1px solid;
}

.is-dark .mode-item:not(:last-child) {
  border-bottom-color: rgba(255, 255, 255, 0.06);
}

.is-light .mode-item:not(:last-child) {
  border-bottom-color: rgba(61, 46, 31, 0.07);
}

.is-dark .mode-item:hover {
  background: rgba(255, 255, 255, 0.05);
}

.is-light .mode-item:hover {
  background: rgba(61, 46, 31, 0.04);
}

.mode-icon {
  font-size: 1.4rem;
  flex-shrink: 0;
  width: 32px;
  text-align: center;
}

.mode-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mode-name {
  font-size: 0.95rem;
  font-weight: 600;
}

.is-dark .mode-name { color: #F7F3EE; }
.is-light .mode-name { color: #2C2218; }

.mode-desc {
  font-size: 0.8rem;
  opacity: 0.5;
}

.is-light .mode-desc { color: #6B5F52; }

/* 展开时卡片底部圆角去掉 */
.more-modes-wrapper .more-modes-card {
  transition: border-radius 0.2s;
}

.more-modes-list + .more-modes-card,
.more-modes-wrapper:has(.more-modes-list) .more-modes-card {
  border-radius: 16px 16px 0 0;
}
</style>
