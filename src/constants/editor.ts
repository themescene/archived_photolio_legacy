export type StyleKey = '家书' | '独白' | '给兄弟' | '给闺蜜'
export type TemplateId = 'food' | 'work' | 'entertainment' | 'sports' | 'hobby' | 'reflection' | 'pixel_surf' | 'wooden_box' | 'valentine' | 'travel_vlog'

export const TEMPLATES: { id: TemplateId; label: string }[] = [
  { id: 'wooden_box',    label: '匣子' },
  { id: 'food',          label: '美食' },
  { id: 'work',          label: '工作' },
  { id: 'entertainment', label: '娱乐' },
  { id: 'sports',        label: '运动' },
  { id: 'hobby',         label: '爱好' },
  { id: 'reflection',    label: '感悟' },
  { id: 'pixel_surf',    label: '像素风' },
  { id: 'valentine',     label: '情人节' },
  { id: 'travel_vlog',   label: '旅行' },
]

export const STYLE_LABELS: Record<StyleKey, string> = {
  家书: '给家人', 独白: '给自己', 给兄弟: '给兄弟', 给闺蜜: '给闺蜜',
}

export const STYLE_COLORS: Record<StyleKey | 'user', { light: string; dark: string }> = {
  user:   { light: '#333333', dark: '#e0e0e0' },
  家书:   { light: '#9c5a1a', dark: '#e8a87c' },
  独白:   { light: '#1a5a9c', dark: '#89b4d8' },
  给兄弟: { light: '#1a7a3a', dark: '#82d4a3' },
  给闺蜜: { light: '#9c1a6a', dark: '#f09cc4' },
}
