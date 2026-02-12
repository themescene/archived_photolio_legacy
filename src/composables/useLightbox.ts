import { ref, computed } from 'vue'

export function useLightbox() {
  const isOpen = ref(false)
  const imgSrc = ref('')
  const scale = ref(1)
  const tx = ref(0)
  const ty = ref(0)

  let _pinchDist = 0
  let _dragging = false
  let _dragStartX = 0
  let _dragStartY = 0
  let _txStart = 0
  let _tyStart = 0

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

  const open = (src: string) => {
    imgSrc.value = src
    scale.value = 1
    tx.value = 0
    ty.value = 0
    isOpen.value = true
    document.body.style.overflow = 'hidden'
  }

  const close = () => {
    isOpen.value = false
    document.body.style.overflow = ''
  }

  const imgStyle = computed(() => ({
    transform: `translate(${tx.value}px, ${ty.value}px) scale(${scale.value})`,
    transformOrigin: 'center center',
    transition: _dragging ? 'none' : 'transform 0.15s ease',
    cursor: scale.value > 1 ? 'grab' : 'zoom-in',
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
    } else if (e.touches.length === 1) {
      const t0 = e.touches.item(0)!
      if (scale.value > 1) {
        _dragging = true
        _dragStartX = t0.clientX
        _dragStartY = t0.clientY
        _txStart = tx.value
        _tyStart = ty.value
      }
    }
  }

  const onTouchMove = (e: TouchEvent) => {
    e.preventDefault()
    if (e.touches.length === 2) {
      const t1 = e.touches.item(0)!
      const t2 = e.touches.item(1)!
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      if (_pinchDist > 0) {
        scale.value = clamp(scale.value * (dist / _pinchDist), 1, 8)
        if (scale.value === 1) { tx.value = 0; ty.value = 0 }
      }
      _pinchDist = dist
    } else if (e.touches.length === 1 && _dragging) {
      const t0 = e.touches.item(0)!
      tx.value = _txStart + t0.clientX - _dragStartX
      ty.value = _tyStart + t0.clientY - _dragStartY
    }
  }

  const onTouchEnd = () => {
    _dragging = false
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
    open, close,
    onWheel, onTouchStart, onTouchMove, onTouchEnd, onDblClick
  }
}
