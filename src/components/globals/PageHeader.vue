<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useLangStore } from '@/stores/lang'

const langStore = useLangStore()

const subtitlesZh = [
  '三两笔着墨，存成温情的诗',
  '把生活碎片，寄给想念的人',
  '记录此刻，温暖彼岸',
  '一张图，一段话，一封家书',
  '把平凡日子，过成电影画面',
]
const subtitlesEn = [
  'A few strokes, turned into tender verse.',
  "Gather life's fragments, send them to who you miss.",
  'Capture the moment, warm the other shore.',
  'One photo, one thought, one letter home.',
  'Make the ordinary feel like a movie.',
]

const currentSubtitleIndex = ref(0)
const displayedText = ref('')
const isTyping = ref(true)
let typewriterTimer: number | null = null
let subtitleRotateTimer: number | null = null

const startTypewriter = () => {
  const subtitles = langStore.lang === 'en' ? subtitlesEn : subtitlesZh
  const fullText = subtitles[currentSubtitleIndex.value] ?? ''
  let charIndex = 0
  isTyping.value = true
  displayedText.value = ''

  typewriterTimer = window.setInterval(() => {
    if (charIndex < fullText.length) {
      displayedText.value = fullText.slice(0, charIndex + 1)
      charIndex++
    } else {
      isTyping.value = false
      if (typewriterTimer) clearInterval(typewriterTimer)
    }
  }, 80)
}

const rotateSubtitle = () => {
  subtitleRotateTimer = window.setInterval(() => {
    if (typewriterTimer) clearInterval(typewriterTimer)
    const subtitles = langStore.lang === 'en' ? subtitlesEn : subtitlesZh
    currentSubtitleIndex.value = (currentSubtitleIndex.value + 1) % subtitles.length
    startTypewriter()
  }, 7000)
}

// Restart typewriter when language changes
watch(() => langStore.lang, () => {
  if (typewriterTimer) clearInterval(typewriterTimer)
  startTypewriter()
})

onMounted(() => {
  startTypewriter()
  rotateSubtitle()
})

onUnmounted(() => {
  if (typewriterTimer) clearInterval(typewriterTimer)
  if (subtitleRotateTimer) clearInterval(subtitleRotateTimer)
})
</script>

<template>
  <div class="page-header-group">
    <h1 class="main-title">{{ langStore.t('site_title') }}</h1>
    <p class="sub-title-typewriter">
      {{ displayedText }}<span class="cursor-blink" :class="{ 'is-typing': isTyping }"></span>
    </p>
  </div>
</template>

<style>
@import '../../styles/globals/header.css';
</style>
