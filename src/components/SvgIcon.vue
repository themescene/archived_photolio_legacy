<script setup lang="ts">
import closeSvg from '@/assets/icons/close.svg?raw'
import checkSvg from '@/assets/icons/check.svg?raw'
import folderSvg from '@/assets/icons/folder.svg?raw'
import warningSvg from '@/assets/icons/warning.svg?raw'
import lockSvg from '@/assets/icons/lock.svg?raw'
import lightbulbSvg from '@/assets/icons/lightbulb.svg?raw'
import videoSvg from '@/assets/icons/video.svg?raw'
import sparkleSvg from '@/assets/icons/sparkle.svg?raw'
import imageSvg from '@/assets/icons/image.svg?raw'
import phoneSvg from '@/assets/icons/phone.svg?raw'
import redEnvelopeSvg from '@/assets/icons/red-envelope.svg?raw'
import groupSvg from '@/assets/icons/group.svg?raw'
import gearSvg from '@/assets/icons/gear.svg?raw'
import uploadSvg from '@/assets/icons/upload.svg?raw'
import zoomSvg from '@/assets/icons/zoom.svg?raw'
import sadSvg from '@/assets/icons/sad.svg?raw'
import foodSvg from '@/assets/icons/food.svg?raw'
import refreshSvg from '@/assets/icons/refresh.svg?raw'

const icons: Record<string, string> = {
  close: closeSvg,
  check: checkSvg,
  folder: folderSvg,
  warning: warningSvg,
  lock: lockSvg,
  lightbulb: lightbulbSvg,
  video: videoSvg,
  sparkle: sparkleSvg,
  image: imageSvg,
  phone: phoneSvg,
  'red-envelope': redEnvelopeSvg,
  group: groupSvg,
  gear: gearSvg,
  upload: uploadSvg,
  zoom: zoomSvg,
  sad: sadSvg,
  food: foodSvg,
  refresh: refreshSvg,
}

withDefaults(defineProps<{
  name: string
  size?: string
}>(), {
  size: '1em',
})
</script>

<template>
  <span
    v-if="icons[name]"
    v-html="icons[name]"
    class="svg-icon"
    :style="{ width: size, height: size }"
  />
</template>

<style scoped>
.svg-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  vertical-align: middle;
}
.svg-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
