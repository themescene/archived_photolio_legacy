import { ref } from 'vue'
import { STYLE_COLORS } from '@/constants/editor'
import type { StyleKey } from '@/constants/editor'
import type { Ref } from 'vue'

export interface SegmentInfo {
  id: string
  originalContent: string   // 该段原文（用户输入/ASR）
  style: StyleKey | 'user'  // 当前显示的文风
  cache: Partial<Record<StyleKey, string>>  // 各文风缓存
}

interface UseSegmentEditorOptions {
  editorEl: Ref<HTMLDivElement | null>
  activeStyle: Ref<StyleKey | null>
  themeStore: { isDark: boolean }
}

export function useSegmentEditor(options: UseSegmentEditorOptions) {
  const { editorEl, activeStyle, themeStore } = options

  const segments = ref<SegmentInfo[]>([])
  const textContent = ref('')
  const originalText = ref('')
  let _editorUpdating = false

  const genSegId = () => `s${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

  /** 获取段落当前应显示的文字 */
  const getSegDisplay = (seg: SegmentInfo, style: StyleKey | null): string => {
    if (!style) return seg.originalContent
    return seg.cache[style] ?? seg.originalContent
  }

  /** 获取段落的显示文风（用于染色） */
  const getSegDisplayStyle = (seg: SegmentInfo, style: StyleKey | null): StyleKey | 'user' => {
    if (!style) return 'user'
    return seg.cache[style] ? style : 'user'
  }

  /** 从纯文本初始化 segments（每行一段，标记为 user） */
  const initSegmentsFromText = (text: string) => {
    const paras = text.split('\n')
    segments.value = paras.map(p => ({
      id: genSegId(), originalContent: p,
      style: 'user' as const, cache: {},
    }))
  }

  /** 将 segments 渲染到 contenteditable，染色显示 */
  const renderEditor = () => {
    if (!editorEl.value || _editorUpdating) return
    _editorUpdating = true

    const sel = window.getSelection()
    let savedRange: Range | null = null
    if (sel && sel.rangeCount > 0) {
      savedRange = sel.getRangeAt(0).cloneRange()
    }

    const isDark = themeStore.isDark
    const curStyle = activeStyle.value
    const html = segments.value.map(seg => {
      const displayStyle = getSegDisplayStyle(seg, curStyle)
      const col = isDark ? STYLE_COLORS[displayStyle].dark : STYLE_COLORS[displayStyle].light
      const content = getSegDisplay(seg, curStyle)
      const esc = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      return `<span data-id="${seg.id}" data-style="${displayStyle}" style="color:${col}">${esc}</span>`
    }).join('<br>')
    editorEl.value.innerHTML = html

    if (savedRange && sel) {
      try { sel.removeAllRanges(); sel.addRange(savedRange) } catch { /* ignore */ }
    }
    _editorUpdating = false
  }

  /** 同步 textContent（用于提交时读取） */
  const syncTextContent = () => {
    const curStyle = activeStyle.value
    textContent.value = segments.value.map(s => getSegDisplay(s, curStyle)).join('\n')
  }

  /**
   * 流式更新时直接写入 innerHTML，绕过 segments 重建。
   * 由 startImmediateASR 和 applyStyleFilter 在流式阶段调用。
   */
  const setRawHtml = (html: string) => {
    if (!editorEl.value || _editorUpdating) return
    _editorUpdating = true
    editorEl.value.innerHTML = html
    _editorUpdating = false
  }

  /** contenteditable input 事件：检测用户编辑
   *
   * 关键设计：以 editorEl.innerText 作为唯一真相来源。
   * innerText 会将 <br>、<div>、<p> 等块元素统一转换为 '\n'，
   * 因此无论用户怎么打字（在 span 内、回车新段、粘贴等），
   * 都能正确捕获全部内容，不会丢失 span 外的文字。
   * 按行位置与现有 segments 匹配，以便复用已有的文风缓存。
   */
  const onSegmentEditorInput = () => {
    if (_editorUpdating || !editorEl.value) return

    // 从 DOM 读取全部纯文本，去掉 contenteditable 可能追加的末尾换行
    const rawText = (editorEl.value.innerText ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n$/, '')

    const lines = rawText ? rawText.split('\n') : []

    if (!lines.length) {
      segments.value = []
      textContent.value = ''
      originalText.value = ''
      return
    }

    // 按行位置匹配旧 segment，尽量复用文风缓存；新增或修改的行重置为 user
    const updated: SegmentInfo[] = lines.map((line, i) => {
      const existing = segments.value[i]
      if (!existing) {
        return { id: genSegId(), originalContent: line, style: 'user' as const, cache: {} }
      }
      // 行内容与已显示文字一致 → 未改动，保留缓存
      if (line === getSegDisplay(existing, activeStyle.value) || line === existing.originalContent) {
        return existing
      }
      // 内容变了 → 这行成为新原文，清空缓存
      return { id: existing.id, originalContent: line, style: 'user' as const, cache: {} }
    })

    segments.value = updated
    originalText.value = updated.map(s => s.originalContent).join('\n')
    syncTextContent()
  }

  /** paste: 剥除 HTML，只插入纯文字 */
  const onEditorPaste = (e: ClipboardEvent) => {
    e.preventDefault()
    const txt = e.clipboardData?.getData('text/plain') ?? ''
    document.execCommand('insertText', false, txt)
  }

  return {
    segments,
    textContent,
    originalText,
    genSegId,
    getSegDisplay,
    syncTextContent,
    renderEditor,
    setRawHtml,
    initSegmentsFromText,
    onSegmentEditorInput,
    onEditorPaste,
  }
}
