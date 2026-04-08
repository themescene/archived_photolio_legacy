import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

const translations = {
  zh: {
    // PageHeader
    site_title: '画匣子',
    subtitle_0: '三两笔着墨，存成温情的诗',
    subtitle_1: '把生活碎片，寄给想念的人',
    subtitle_2: '记录此刻，温暖彼岸',
    subtitle_3: '一张图，一段话，一封家书',
    subtitle_4: '把平凡日子，过成电影画面',

    // Buttons
    lang_toggle: 'EN',

    // NewPianyuCard
    new_pianyu: '新建画匣子',
    new_pianyu_desc: '记录此刻的心情',

    // MoreModesCard
    more_modes: '更多玩法',
    more_modes_desc: '原图 · NFC · 对联 …',
    mode_raw_name: '原图模式',
    mode_raw_desc: '保留完整画质，不压缩',
    mode_nfc_name: 'NFC',
    mode_nfc_desc: '视频/音频/文件直链，碰一碰播放',
    mode_couplet_name: '对联默契挑战',
    mode_couplet_desc: '和好友一起创作春联',

    // Home tabs
    tab_personal: '我的画匣子',
    tab_activity: '更多玩法',
    tab_liked: '我赞过的',
    tab_groups: '群组·画匣子',
    tab_about: '关于画匣子',

    // Section labels
    section_memories: '画匣子',

    // Card actions
    btn_share: '分享',
    btn_delete: '删除',
    btn_remove: '移除',
    btn_copy_link: '复制链接',
    btn_copied: '已复制',
    btn_replace: '替换',
    btn_confirm: '确认',
    btn_cancel: '取消',

    // Pending preview
    badge_unsaved: '未保存',
    hint_preview_login: '点击预览 · 登录后永久保存',

    // Empty states
    empty_liked: '还没有点赞过的回忆',
    empty_groups: '暂无群组',
    empty_content: '暂无内容',

    // NFC
    nfc_type_audio: '音频',
    nfc_type_file: '文件',
    nfc_type_video: '视频',
    nfc_download: '下载文件',

    // Activity section labels
    section_couplet: '春联',
    section_preset: '预置链接',
    preset_create_btn: '生成链接',
    preset_batch_btn: '批量生成',
    preset_filled: '已填充',
    preset_empty_status: '空壳',
    preset_empty_hint: '暂无预置链接，点击"生成链接"创建',

    // Upload page
    pill_original_mode: '原图模式',
    btn_more_modes: '更多玩法',
    upload_nfc_name: 'NFC 视频 / 音频 / 文件',
    upload_nfc_desc: '上传文件获得专属直链，NFC 贴纸碰一碰即播放',
    upload_couplet_name: '对联默契挑战',
    upload_couplet_desc: '和好友各填半联，AI 生成你们的专属春联',

    // Input tabs
    input_text: '打字',
    input_record: '录音',

    // Recording states
    btn_stop: '停止',
    text_transcribing: '转写中',
    text_done: '完成',
    btn_add_recording: '+ 追加录音',
    placeholder_text: '此刻在想什么？写点碎碎念吧...',
    asr_loading: '正在转写语音...',

    // Style section
    style_label: '文风：',
    style_original: '原文',

    // Settings
    settings_title: '画匣子设置',
    settings_original_mode: '原图模式',
    settings_original_hint: '图片不压缩（≤20MB），视频保持原码率（≤100MB）',
    settings_usage_hint: '今日剩余',
    settings_usage_unit: '次',
    settings_auto_audio: '语音自动播放',
    settings_auto_audio_hint: '关闭后播放页不自动播放语音',
    settings_template: '模板偏好',
    template_auto: '自动',
    template_food: '美食',
    template_work: '工作',
    template_sports: '运动',
    template_entertainment: '娱乐',
    template_hobby: '爱好',
    template_reflection: '随想',
    template_pixel_surf: '像素冲浪',

    // Folder picker
    save_to: '保存到',
    folder_personal: '我的画匣子',
    folder_both: '两边都放',
    folder_only_this_group: '仅该群组',
    folder_group_placeholder: '+ 放进群组（可选）',

    // Video status
    video_uploading: '视频上传中',
    video_transcoding: '视频转码中...',
    no_close_page: '请勿关闭页面',
    media_hint: '媒体较多，处理需要一点时间～',

    // Submit button states
    btn_video_processing: '视频处理中...',
    btn_video_failed: '视频上传失败',
    btn_recording: '录音中...',
    btn_transcribing_btn: '转写中...',
    btn_style_processing: '文风处理中...',
    btn_generating: '回忆中...',
    btn_finish: '完成',

    // Preset landing
    preset_landing_hint: '碰一碰，留下你的画匣子',
    preset_landing_btn: '新建画匣子',

    // Group notice / author
    author_placeholder: '署名（留空则显示用户名）',

    // Delete dialogs
    delete_title: '删除画匣子',
    delete_confirm_text: '确定要删除这条画匣子吗？此操作不可撤销。',
    btn_confirm_delete: '确认删除',
    btn_deleting: '删除中...',
    delete_group_title_creator: '解散群组',
    delete_group_title_member: '删除我的画匣子',
    delete_group_creator_text: '确定要删除并解散这个群组吗？群组里你自己的画匣子将被删除，此操作不可撤销。',
    delete_group_member_text: '确定要删除你在这个群组中的画匣子吗？仅删除你自己的部分，群组其他成员的画匣子不受影响。此操作不可撤销。',

    // JS confirm dialogs
    confirm_unbind: '解绑后此链接将重置为空壳，原内容仍可通过直链访问。确认替换？',
    confirm_unlike: '确认从"我赞过的"中移除？',
    confirm_exit: '确认退出吗？你的修改尚未保存',
  },
  en: {
    // PageHeader
    site_title: 'Photolio',
    subtitle_0: 'A few strokes, turned into tender verse.',
    subtitle_1: "Gather life's fragments, send them to who you miss.",
    subtitle_2: 'Capture the moment, warm the other shore.',
    subtitle_3: 'One photo, one thought, one letter home.',
    subtitle_4: 'Make the ordinary feel like a movie.',

    // Buttons
    lang_toggle: '中',

    // NewPianyuCard
    new_pianyu: 'New Memory',
    new_pianyu_desc: 'Capture this moment',

    // MoreModesCard
    more_modes: 'More',
    more_modes_desc: 'HD · NFC · Couplet …',
    mode_raw_name: 'HD Mode',
    mode_raw_desc: 'Upload at full quality, no compression',
    mode_nfc_name: 'NFC',
    mode_nfc_desc: 'Direct link for video/audio/file. Tap to play.',
    mode_couplet_name: 'Couplet Challenge',
    mode_couplet_desc: 'Create a spring couplet with a friend',

    // Home tabs
    tab_personal: 'My Memories',
    tab_activity: 'More',
    tab_liked: 'Liked',
    tab_groups: 'Groups',
    tab_about: 'About',

    // Section labels
    section_memories: 'Memories',

    // Card actions
    btn_share: 'Share',
    btn_delete: 'Delete',
    btn_remove: 'Remove',
    btn_copy_link: 'Copy Link',
    btn_copied: 'Copied',
    btn_replace: 'Replace',
    btn_confirm: 'Confirm',
    btn_cancel: 'Cancel',

    // Pending preview
    badge_unsaved: 'Unsaved',
    hint_preview_login: 'Preview · Sign in to save',

    // Empty states
    empty_liked: 'No liked memories yet',
    empty_groups: 'No groups yet',
    empty_content: 'Nothing here',

    // NFC
    nfc_type_audio: 'Audio',
    nfc_type_file: 'File',
    nfc_type_video: 'Video',
    nfc_download: 'Download',

    // Activity section labels
    section_couplet: 'Couplet',
    section_preset: 'Preset Links',
    preset_create_btn: 'Create Link',
    preset_batch_btn: 'Batch Create',
    preset_filled: 'Filled',
    preset_empty_status: 'Empty',
    preset_empty_hint: 'No preset links. Click "Create Link" to start.',

    // Upload page
    pill_original_mode: 'HD Mode',
    btn_more_modes: 'More',
    upload_nfc_name: 'NFC Video / Audio / File',
    upload_nfc_desc: 'Upload a file to get a direct link. Tap with NFC to play.',
    upload_couplet_name: 'Couplet Challenge',
    upload_couplet_desc: 'Each fill half a couplet — AI creates your unique spring couplet.',

    // Input tabs
    input_text: 'Text',
    input_record: 'Record',

    // Recording states
    btn_stop: 'Stop',
    text_transcribing: 'Transcribing',
    text_done: 'Done',
    btn_add_recording: '+ Add recording',
    placeholder_text: "What's on your mind? Write something...",
    asr_loading: 'Transcribing voice...',

    // Style section
    style_label: 'Style: ',
    style_original: 'Original',

    // Settings
    settings_title: 'Settings',
    settings_original_mode: 'HD Mode',
    settings_original_hint: 'No image compression (≤20MB), video keeps original bitrate (≤100MB)',
    settings_usage_hint: 'Remaining today',
    settings_usage_unit: '',
    settings_auto_audio: 'Auto-play Audio',
    settings_auto_audio_hint: "When off, audio won't auto-play on the player page",
    settings_template: 'Template',
    template_auto: 'Auto',
    template_food: 'Food',
    template_work: 'Work',
    template_sports: 'Sports',
    template_entertainment: 'Entertainment',
    template_hobby: 'Hobby',
    template_reflection: 'Reflection',
    template_pixel_surf: 'Pixel Surf',

    // Folder picker
    save_to: 'Save to',
    folder_personal: 'My Memories',
    folder_both: 'Both',
    folder_only_this_group: 'Group only',
    folder_group_placeholder: '+ Add to group (optional)',

    // Video status
    video_uploading: 'Uploading video',
    video_transcoding: 'Transcoding...',
    no_close_page: 'Keep page open',
    media_hint: 'Processing multiple files, please wait...',

    // Submit button states
    btn_video_processing: 'Processing video...',
    btn_video_failed: 'Video upload failed',
    btn_recording: 'Recording...',
    btn_transcribing_btn: 'Transcribing...',
    btn_style_processing: 'Applying style...',
    btn_generating: 'Creating...',
    btn_finish: 'Done',

    // Preset landing
    preset_landing_hint: 'Tap to leave your memory',
    preset_landing_btn: 'New Memory',

    // Group notice / author
    author_placeholder: 'Display name (optional)',

    // Delete dialogs
    delete_title: 'Delete Memory',
    delete_confirm_text: 'Are you sure you want to delete this memory? This cannot be undone.',
    btn_confirm_delete: 'Delete',
    btn_deleting: 'Deleting...',
    delete_group_title_creator: 'Disband Group',
    delete_group_title_member: 'Delete My Memory',
    delete_group_creator_text: "Are you sure you want to delete and disband this group? Your memory will be removed. This cannot be undone.",
    delete_group_member_text: "Are you sure you want to delete your memory in this group? Only your contribution will be removed. This cannot be undone.",

    // JS confirm dialogs
    confirm_unbind: 'This link will be reset to empty — original content stays accessible via direct link. Confirm replace?',
    confirm_unlike: 'Remove from "Liked"?',
    confirm_exit: 'Discard changes and exit?',
  },
} as const

export type LangKey = keyof typeof translations.zh

export const useLangStore = defineStore('lang', () => {
  const LANG_KEY = 'pianyu_lang'

  const getInitialLang = (): 'zh' | 'en' => {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved === 'zh' || saved === 'en') return saved
    return 'zh'
  }

  const lang = ref<'zh' | 'en'>(getInitialLang())

  const toggle = () => {
    lang.value = lang.value === 'zh' ? 'en' : 'zh'
  }

  watch(lang, (val) => {
    localStorage.setItem(LANG_KEY, val)
  })

  const t = (key: LangKey): string => {
    return (translations[lang.value] as Record<string, string>)[key]
      ?? (translations.zh as Record<string, string>)[key]
      ?? key
  }

  return { lang, toggle, t }
})
