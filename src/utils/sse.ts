/**
 * 通用 SSE 流读取工具
 *
 * 负责从 Response.body 中逐块读取 SSE 数据，按行解析 `data: {...}` 格式的 JSON 消息，
 * 并将每条消息交给 onMessage 回调处理业务逻辑。
 *
 * @param resp      - fetch 返回的 Response 对象（body 必须存在）
 * @param onMessage - 每条消息的处理回调；返回 `true` 时提前终止读取（等价于旧代码的 streamDone）
 */
export async function readSSEStream(
  resp: Response,
  onMessage: (msg: unknown) => boolean | void
): Promise<void> {
  if (!resp.body) throw new Error('响应体为空')

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''

    let shouldStop = false
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const raw = line.slice(6).trim()
      if (!raw) continue
      try {
        const msg = JSON.parse(raw) as unknown
        if (onMessage(msg) === true) {
          shouldStop = true
          break
        }
      } catch { /* skip malformed JSON */ }
    }
    if (shouldStop) break
  }
}
