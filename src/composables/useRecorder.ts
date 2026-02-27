import { ref, onUnmounted } from 'vue'

interface UseRecorderOptions {
  onAudioReady: (file: File) => void
  onError?: (msg: string) => void
}

export function useRecorder({ onAudioReady, onError }: UseRecorderOptions) {
  const isRecording = ref(false)
  const recordingTime = ref(0)
  const recordingCompleted = ref(false)

  let mediaRecorder: MediaRecorder | null = null
  let mediaStream: MediaStream | null = null
  let audioChunks: Blob[] = []
  let recordingTimer: number | null = null

  const MAX_RECORDING_SECONDS = 300 // 5分钟

  const formatRecordingTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const stopRecording = () => {
    if (mediaRecorder && isRecording.value) {
      mediaRecorder.stop()
      isRecording.value = false
      if (recordingTimer) {
        clearInterval(recordingTimer)
        recordingTimer = null
      }
      // 备用释放：如果 onstop 回调中未能释放（边缘情况保护）
      setTimeout(() => {
        if (mediaStream) {
          mediaStream.getTracks().forEach(track => track.stop())
          mediaStream = null
        }
      }, 3000)
    }
  }

  const startRecording = async () => {
    recordingCompleted.value = false

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError?.('您的浏览器不支持录音功能')
      return
    }

    const isSecureContext = window.isSecureContext || window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

    if (!isSecureContext) {
      onError?.('录音功能需要在HTTPS或localhost环境下使用')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      })
      mediaStream = stream

      const AUDIO_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac']
      const mimeType = AUDIO_MIME_CANDIDATES.find(t => MediaRecorder.isTypeSupported(t)) ?? ''
      const ext = mimeType.includes('webm') ? 'webm' : 'mp4'
      mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
      audioChunks = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunks.push(event.data)
      }

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunks, { type: mimeType })
        const fileName = `recording_${Date.now()}.${ext}`
        const audioFile = new File([audioBlob], fileName, { type: mimeType })
        // 立即释放麦克风，停止浏览器占用指示
        if (mediaStream) {
          mediaStream.getTracks().forEach(track => track.stop())
          mediaStream = null
        }
        recordingCompleted.value = true
        onAudioReady(audioFile)
      }

      mediaRecorder.start()
      isRecording.value = true
      recordingTime.value = 0
      recordingTimer = window.setInterval(() => {
        recordingTime.value++
        if (recordingTime.value >= MAX_RECORDING_SECONDS) {
          stopRecording()
          onError?.('已达到5分钟上限，录音自动停止')
        }
      }, 1000)
    } catch (error: any) {
      if (error.name === 'NotAllowedError') {
        onError?.('麦克风权限被拒绝，请在浏览器设置中允许')
      } else if (error.name === 'NotFoundError') {
        onError?.('未检测到麦克风设备')
      } else {
        onError?.(`录音失败: ${error.message || '未知错误'}`)
      }
    }
  }

  onUnmounted(() => {
    if (recordingTimer) clearInterval(recordingTimer)
    if (isRecording.value) stopRecording()
    if (mediaStream) {
      mediaStream.getTracks().forEach(track => track.stop())
      mediaStream = null
    }
  })

  return { isRecording, recordingTime, recordingCompleted, formatRecordingTime, startRecording, stopRecording }
}
