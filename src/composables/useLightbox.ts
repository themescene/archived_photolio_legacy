import { ref, computed } from 'vue'

export function useLightbox() {
  const isOpen = ref(false)
  const imgSrc = ref('')
  const scale = ref(1)
  const tx = ref(0)
  const ty = ref(0)

  // Multi-image gallery state
  const imageList = ref<string[]>([])
  const currentIndex = ref(0)
  const hasMultiple = computed(() => imageList.value.length > 1)
  const counterText = computed(() =>
    hasMultiple.value ? `${currentIndex.value + 1} / ${imageList.value.length}` : ''
  )

  let _pinchDist = 0
  let _dragging = false
  let _dragStartX = 0
  let _dragStartY = 0
  let _txStart = 0
  let _tyStart = 0
  // Swipe navigation (when scale === 1)
  let _swipeStartX = 0
  let _swipeStartY = 0
  let _swiping = false

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

  const _resetTransform = () => {
    scale.value = 1
    tx.value = 0
    ty.value = 0
  }

  /**
   * Open lightbox.
   * @param src - Current image URL
   * @param images - Optional array of all image URLs for gallery mode
   * @param startIndex - Optional starting index in images array
   */
  const open = (src: string, images?: string[], startIndex?: number) => {
    if (images && images.length > 0) {
      // Filter out empty URLs
      imageList.value = images.filter(u => !!u)
      // Find the correct starting index
      if (startIndex !== undefined && startIndex >= 0 && startIndex < imageList.value.length) {
        currentIndex.value = startIndex
      } else {
        const idx = imageList.value.indexOf(src)
        currentIndex.value = idx >= 0 ? idx : 0
      }
      imgSrc.value = imageList.value[currentIndex.value] || src
    } else {
      imageList.value = []
      currentIndex.value = 0
      imgSrc.value = src
    }
    _resetTransform()
    isOpen.value = true
    document.body.style.overflow = 'hidden'
  }

  const close = () => {
    isOpen.value = false
    document.body.style.overflow = ''
  }

  const prev = () => {
    if (!hasMultiple.value) return
    _resetTransform()
    currentIndex.value = (currentIndex.value - 1 + imageList.value.length) % imageList.value.length
    imgSrc.value = imageList.value[currentIndex.value] || ''
  }

  const next = () => {
    if (!hasMultiple.value) return
    _resetTransform()
    currentIndex.value = (currentIndex.value + 1) % imageList.value.length
    imgSrc.value = imageList.value[currentIndex.value] || ''
  }

  const imgStyle = computed(() => ({
    transform: `translate(${tx.value}px, ${ty.value}px) scale(${scale.value})`,
    transformOrigin: 'center center',
    transition: _dragging ? 'none' : 'transform 0.15s ease',
    cursor: scale.value > 1 ? 'grab' : (hasMultiple.value ? 'default' : 'zoom-in'),
    maxWidth: '100vw',
    maxHeight: '100vh',
    userSelect: 'none' as const
  }))

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 0.87
    scale.value = clamp(scale.value * factor, 1, 8)
    if (scale.value === 1) { tx.value = 0; ty.value = 0 }
  }

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      const t1 = e.touches.item(0)!
      const t2 = e.touches.item(1)!
      _pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      _dragging = false
      _swiping = false
    } else if (e.touches.length === 1) {
      const t0 = e.touches.item(0)!
      if (scale.value > 1) {
        // Zoomed in: drag to pan
        _dragging = true
        _swiping = false
        _dragStartX = t0.clientX
        _dragStartY = t0.clientY
        _txStart = tx.value
        _tyStart = ty.value
      } else {
        // Not zoomed: track for swipe navigation
        _swiping = true
        _dragging = false
        _swipeStartX = t0.clientX
        _swipeStartY = t0.clientY
      }
    }
  }

  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      e.preventDefault()
      const t1 = e.touches.item(0)!
      const t2 = e.touches.item(1)!
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      if (_pinchDist > 0) {
        scale.value = clamp(scale.value * (dist / _pinchDist), 1, 8)
        if (scale.value === 1) { tx.value = 0; ty.value = 0 }
      }
      _pinchDist = dist
    } else if (e.touches.length === 1 && _dragging) {
      e.preventDefault()
      const t0 = e.touches.item(0)!
      tx.value = _txStart + t0.clientX - _dragStartX
      ty.value = _tyStart + t0.clientY - _dragStartY
    } else if (e.touches.length === 1 && _swiping) {
      // Only prevent default if horizontal swipe detected (avoid blocking vertical scroll)
      const t0 = e.touches.item(0)!
      const dx = Math.abs(t0.clientX - _swipeStartX)
      const dy = Math.abs(t0.clientY - _swipeStartY)
      if (dx > dy && dx > 10) e.preventDefault()
    }
  }

  const onTouchEnd = (e: TouchEvent) => {
    if (_swiping && hasMultiple.value) {
      const endX = e.changedTouches[0]?.clientX ?? _swipeStartX
      const diff = _swipeStartX - endX
      if (Math.abs(diff) > 50) {
        if (diff > 0) next()
        else prev()
      }
    }
    _dragging = false
    _swiping = false
    if (scale.value < 1) { scale.value = 1; tx.value = 0; ty.value = 0 }
  }

  const onDblClick = () => {
    if (scale.value > 1) {
      scale.value = 1; tx.value = 0; ty.value = 0
    } else {
      scale.value = 2.5
    }
  }

  return {
    isOpen, imgSrc, imgStyle,
    hasMultiple, currentIndex, counterText,
    open, close, prev, next,
    onWheel, onTouchStart, onTouchMove, onTouchEnd, onDblClick
  }
}
