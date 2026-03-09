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
  let audioContext: AudioContext | null = null
  let analyserNode: AnalyserNode | null = null
  let silenceSeconds = 0
  let hasSpoken = false

  const MAX_RECORDING_SECONDS = 300 // 5分钟
  const SILENCE_THRESHOLD = 0.05    // 音量阈值（0~1）
  const SILENCE_WARN_SECONDS = 15   // 连续静音超过此秒数后警告

  const formatRecordingTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const _closeAudioContext = () => {
    if (audioContext) {
      audioContext.close().catch(() => {})
      audioContext = null
      analyserNode = null
    }
    silenceSeconds = 0
    hasSpoken = false
  }

  const stopRecording = () => {
    if (mediaRecorder && isRecording.value) {
      mediaRecorder.stop()
      isRecording.value = false
      if (recordingTimer) {
        clearInterval(recordingTimer)
        recordingTimer = null
      }
      _closeAudioContext()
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

      // 音量监测（静音检测），iOS/Safari 不支持时静默跳过
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        if (AudioCtx) {
          audioContext = new AudioCtx()
          const source = audioContext.createMediaStreamSource(stream)
          analyserNode = audioContext.createAnalyser()
          analyserNode.fftSize = 256
          source.connect(analyserNode)
          silenceSeconds = 0
          hasSpoken = false
        }
      } catch (_) { /* 不支持则跳过静音检测 */ }

      mediaRecorder.start()
      isRecording.value = true
      recordingTime.value = 0
      recordingTimer = window.setInterval(() => {
        recordingTime.value++

        // 静音检测：连续 SILENCE_WARN_SECONDS 秒音量低于阈值则警告并停止
        if (analyserNode && !hasSpoken) {
          const data = new Uint8Array(analyserNode.frequencyBinCount)
          analyserNode.getByteFrequencyData(data)
          const avg = data.reduce((a, b) => a + b, 0) / data.length / 255
          if (avg > SILENCE_THRESHOLD) {
            hasSpoken = true
            silenceSeconds = 0
          } else {
            silenceSeconds++
            if (silenceSeconds >= SILENCE_WARN_SECONDS) {
              stopRecording()
              onError?.('麦克风音量过低，请检查麦克风是否正常工作，或前往系统设置授予麦克风权限后重试')
              return
            }
          }
        }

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
    _closeAudioContext()
    if (mediaStream) {
      mediaStream.getTracks().forEach(track => track.stop())
      mediaStream = null
    }
  })

  return { isRecording, recordingTime, recordingCompleted, formatRecordingTime, startRecording, stopRecording }
}
