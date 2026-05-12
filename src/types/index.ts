// 模板类型
export type TemplateType = 'food' | 'work' | 'entertainment' | 'sports' | 'hobby' | 'reflection' | 'pixel_surf' | 'wooden_box' | 'valentine' | 'travel_vlog'

// 文风类型（4 种）
export type StyleKey = '家书' | '独白' | '给兄弟' | '给闺蜜'

// ==================== 文本段落（Compose 编辑器用） ====================

/**
 * 编辑器中的文本段落单元。
 * - style: 当前段落的文风来源（'user' 表示用户输入/未经文风改写）
 * - cache: 各文风改写结果的缓存，避免重复请求
 */
export interface TextSegment {
  id: string
  /** 当前显示文字 */
  content: string
  /** 原始 ASR / 用户输入文字，永久保留，供切换文风时作为基准 */
  originalContent: string
  /** 当前是哪个文风的结果（'user' 为未改写） */
  style: StyleKey | 'user'
  /** 各文风的改写缓存 */
  cache: Partial<Record<StyleKey, string>>
}

// ==================== 协同编辑权限 ====================

export interface EditPermissions {
  can_view: boolean
  can_edit: boolean
  is_owner: boolean
  editing_lock: { user_id: string; locked_at: string } | null
  lock_is_mine: boolean
  lock_is_stale: boolean
}

// ==================== 新架构：多轮次数据结构 ====================

// 图片标签（接口A返回）
export interface ImageTag {
  image_index: number
  ocr_text: string
  visual_tags: string[]
}

// 图片分析结果（/api/analyze-image 返回）
export interface ImageAnalysis {
  description: string
  comment: string
  memory_questions: string[]
  visual_tags: string[]
  ocr_text: string
  image_url: string
  thumbnail_url?: string  // 缩略图URL（用于列表展示）
}

// 单个轮次的原始数据
export interface Round {
  round_index: number
  audioFile: File | null
  imageFiles: File[]
  textContent?: string         // 打字输入的文字内容
  imageAnalysis?: ImageAnalysis // 图片AI分析结果
  // 接口A返回后填充
  asr_text?: string
  audio_duration?: number
  image_tags?: ImageTag[]
  // 用于前端显示的URL (blob URL)
  audioPreviewUrl?: string
  imagePreviewUrls?: string[]
  // 服务器端文件URL (接口A返回)
  audio_url?: string
  image_urls?: string[]
  thumbnail_url?: string  // 缩略图URL（用于列表展示）
}

// Episode图片
export interface EpisodeImage {
  image_url: string
  display_order: number
  media_type?: 'image' | 'video'  // 媒体类型，undefined 或 'image' 表示图片
  is_cover_only?: boolean          // 仅作为封面缩略图，不参与轮播（视频上传时的中间帧）
  thumbnail_url?: string           // 视频缩略图 URL（后端提帧生成）
  duration?: number                // 视频时长（秒）
}

// 图片转场配置
export interface ImageTransition {
  type: 'dissolve' | 'static'
  interval: number // 秒
}

// 文案内容
export interface Copywriting {
  h1: string // 主标题（3-12字）
  h2: string // 副标题（5-17字）
  body?: string // 正文
  /** 当前 body 使用的文风，null/undefined 表示无文风（原文）。
   *  与 body 同时保存，是判断"当前显示的是哪个文风"的唯一权威来源。*/
  style?: StyleKey | null
}

// 音频段（协同编辑时多人追加录音）
export interface AudioSegment {
  url: string
  duration: number
  author_id?: string
  added_at?: string
}

// Episode（章节）- 接口B返回
export interface Episode {
  episode_id: number
  round_index: number
  template_id: TemplateType
  audio_url: string
  audio_start_time: number
  audio_duration: number
  images: EpisodeImage[]
  image_transition: ImageTransition
  copywriting: Copywriting
  /** 创建此 episode 的用户 ID；null/undefined 表示历史数据，不限制编辑权 */
  author_id?: string | null
  /** 作者选择的显示署名（可与用户名不同）*/
  author_display_name?: string
  /** 追加录音列表（按时间顺序播放）*/
  audio_segments?: AudioSegment[]
  /** 是否在成品中展示播放录音按钮；undefined/true 表示展示（默认），false 表示隐藏 */
  show_audio?: boolean
}

// 目录章节（仅合并报告有此字段）
export interface Chapter {
  title: string          // 原始画匣子标题
  start_index: number    // 该章节第一个 episode 在 episodes[] 中的下标
  episode_count: number  // 该章节包含的 episode 数量
  cover_image?: string   // 封面图 URL（取原始报告第一个 episode 的第一张图）
}

// 完整报告数据（接口B返回）
export interface AnnualReportData {
  report_title: string
  total_duration: number
  episodes: Episode[]
  chapters?: Chapter[]   // 新增，普通单报告无此字段，合并报告有
  nfc_fullscreen?: boolean // NFC 展播模式：打开分享链接时自动全屏播放首个媒体
}

// ==================== 旧架构（保留用于兼容性） ====================

// 单个页面/板块的数据结构（旧版）
export interface StoryPage {
  template_type: TemplateType
  start_time: number // 音频时间点（秒）
  h1: string // 主标题（6字内）
  h3: string // 副标题（30字内）
  image_index: number // 对应用户上传的第几张图片
}

// 用户上传的原始数据（旧版）
export interface UserUploadData {
  audioFile: File | null
  imageFiles: File[]
}

// ==================== 版本快照 ====================

export interface VersionSnapshot {
  version_id: string
  created_at: string
  report_title: string
}

// ==================== 分享相关类型 ====================

// 保存分享后返回的信息
export interface ShareInfo {
  share_id: string
  share_url: string
  group_id?: string | null  // 所属群组 ID（若此画匣子属于某群组）
}

// 分享列表项（我的分享页面用）
export interface ShareListItem {
  share_id: string
  report_title: string
  created_at: string
  share_url: string
  cover_image?: string // 封面缩略图URL（可选，用于卡片背景）
  subtitle?: string // 副标题（可选）
  is_owner?: boolean // 是否为自己创建（false = 点赞/收藏的他人画匣子）
}

// 认证用户信息
export interface AuthUser {
  user_id: string
  username: string
  token: string
  default_display_name?: string
}

// ==================== 评论 ====================

export interface Comment {
  comment_id: string
  author_id: string
  author_display_name: string
  content: string
  media_urls: string[]
  created_at: string
}

// ==================== 春联相关类型 ====================

// 春联游戏步骤
export type CoupletStep = 'UPLOAD_A' | 'PREVIEW_A' | 'SHARE' | 'VIEW_HINTS' | 'GUESS_B' | 'PREVIEW_B' | 'REVEAL'

// 春联数据
export interface Couplet {
  top: string      // 上联
  bottom: string   // 下联
  horizontal: string // 横批
}

// 春联游戏挑战
export interface CoupletChallenge {
  id: string
  step: CoupletStep

  // 用户A数据
  imageA?: string
  tagsA?: string[] // 谜面线索
  topCouplet?: string

  // 用户B数据
  imageB?: string
  bottomCouplet?: string
  horizontal?: string
}

// 春联游戏API响应 - 生成上联和标签
export interface GenerateRiddleAResponse {
  tags: string[]
  topCouplet: string
  horizontal?: string  // 横批（可选，用于保存时）
}

// 春联游戏API响应 - 生成下联和横批
export interface GenerateMatchBResponse {
  tags?: string[]  // 图片分析标签
  bottomCouplet: string
  horizontal: string
}

// ==================== API响应类型 ====================

// 接口A响应
export interface ProcessRoundResponse {
  status: 'success' | 'error'
  data?: {
    session_id: string
    round_index: number
    asr_text: string
    audio_duration: number
    image_tags: ImageTag[]
    audio_url: string  // ✅ 新增: 服务器端音频URL
    image_urls: string[]  // ✅ 新增: 服务器端图片URLs
  }
  error_code?: string
  message?: string
}

// 接口B响应
export interface GenerateReportResponse {
  status: 'success' | 'error'
  data?: AnnualReportData
  error_code?: string
  message?: string
}

// ==================== 群组·画匣子 ====================

export type HomeTab = 'personal' | 'activity' | 'liked' | 'groups'

export interface GroupInfo {
  group_id: string
  group_name: string      // = 发起画匣子的 h1 标题
  member_count: number
  max_members: number | null
  cover_url: string
  latest_created_at: string
  my_role: 'creator' | 'member'
  is_solo?: boolean           // true = 仅自己的内容（私人画匣子）
  has_personal_pinned?: boolean // true = 用户选过"两边都放"
}

export interface GroupMemory {
  share_id: string
  title: string
  author_name: string
  created_at: string
  cover_url: string
  chapter_index: number   // 在群组中的排序位（1-based）
}

// ==================== 预置链接 ====================

export interface PresetLink {
  preset_id: string
  creator_user_id: string
  created_at: string
  bound_share_id: string | null
  status: 'empty' | 'filled'
  label: string | null
  bound_type: 'share' | 'nfc' | 'couplet' | null
  bound_url: string | null
  nfc_media_type: 'video' | 'audio' | 'file' | null
}
