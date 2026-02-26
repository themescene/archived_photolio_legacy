import type { GenerateRiddleAResponse, GenerateMatchBResponse } from "@/types"

// 使用后端代理，避免 CORS 问题（千问 API，比智谱更稳定）
const API_BASE_URL = "/api/qwen-couplet-proxy"

/**
 * 清理对联文本：去除标点符号（AI 有时会夹带逗号/句号），限制字数
 * 对联/横批里不应有标点，如有则表示 AI 合并了两句，取最后一段
 */
const cleanCoupletText = (text: string, maxLen: number): string => {
  if (!text) return text
  // 若包含中文逗号（AI 把两句合并了），取最后一段
  const parts = text.split(/[，,]/)
  const cleaned = parts[parts.length - 1] ?? text
  // 去除所有非汉字/非字母/非数字字符，限制最大字数
  return cleaned.replace(/[\s\p{P}]/gu, '').substring(0, maxLen)
}

console.log("=== 春联服务配置 ===")
console.log("API URL:", API_BASE_URL)

/**
 * 通用 API 调用函数（通过后端代理）
 */
const callVisionAPI = async (messages: any[]): Promise<any> => {
  // 构建请求负载
  const payload = {
    model: "qwen-vl-max", // 千问视觉模型，同时支持图文和纯文本，速度快、稳定
    stream: false,
    max_tokens: 1024,
    messages: messages
  }

  try {
    const response = await fetch(API_BASE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    })

    if (!response.ok) {
      throw new Error(`API 请求失败: ${response.status} - ${await response.text()}`)
    }

    const content = await response.text()
    console.log("=== 原始响应内容 ===")
    console.log(content)

    // 解析返回的 JSON 内容
    const firstBrace = content.indexOf('{')
    const lastBrace = content.lastIndexOf('}')

    if (firstBrace !== -1 && lastBrace !== -1) {
      const jsonStr = content.substring(firstBrace, lastBrace + 1)
      console.log("提取的JSON字符串:", jsonStr)
      return JSON.parse(jsonStr)
    }

    console.error("=== 未找到 JSON 格式 ===")
    console.error("原始内容:", content)
    throw new Error("响应格式错误")
  } catch (e) {
    console.error("=== callVisionAPI 抛出错误 ===")
    console.error("错误:", e)
    throw e
  }
}

/**
 * 创建视觉分析消息（包含 base64 图片）
 */
const createVisualMessage = (prompt: string, base64Image: string) => {
  // ✅ 核心修复：确保图片带有标准 Base64 头部声明，防止 AI 无法解析
  const imageUrl = base64Image.startsWith("data:image") 
    ? base64Image 
    : `data:image/jpeg;base64,${base64Image}`

  // ✅ 核心修复：使用标准图文混合数组格式，让 AI 真正“睁眼看图”
  return [
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageUrl } }
      ]
    }
  ]
}

/**
 * 阶段1: 识图 -> 上联
 */
export const generateRiddleA = async (base64Image: string): Promise<GenerateRiddleAResponse> => {
  // ✅ 核心修复：去掉了“春节”二字的诱导，让 AI 客观描述任何图片
  const recognitionPrompt = "请仔细观察这张图片，客观描述你看到了哪些具体的元素、物体、颜色和场景。"

  console.log("=== 步骤1：识别图片 ===")

  let recognitionResult
  try {
    // 真正调用 createVisualMessage 将图片发过去
    recognitionResult = await callVisionAPI(createVisualMessage(recognitionPrompt, base64Image))
  } catch (e) {
    console.error("=== 图片识别失败 ===")
    console.error("错误:", e)
    throw e
  }

  const imageDescription = recognitionResult?.choices?.[0]?.message?.content || ""
  console.log("图片识别结果:", imageDescription)

  // ✅ 核心修复：严格限制字数，改“一副”为“一句”
  const generationPrompt = `根据以下图片描述，只生成【一句】七字上联（如果图片与春节无关，请结合图片内容写出有喜庆/美好寓意的句子，例如股票图可以写“牛线冲天红柱起”等意象）：

图片描述：${imageDescription}

要求：
1. 严格限制为 7 个汉字的上联（绝对不能写下联，不能超过7个字！）。
2. 生成 2-4 个相关线索标签（用 # 开头），标签要符合图片的真实内容。

必须严格按以下 JSON 格式返回，不要任何解释：
{
  "topCouplet": "必须且只能是7个汉字",
  "tags": ["#标签1", "#标签2"]
}`

  const generationMessages = [
    {
      role: "user",
      content: generationPrompt
    }
  ]

  console.log("=== 步骤2：生成上联 ===")

  let result
  try {
    result = await callVisionAPI(generationMessages)
  } catch (e) {
    console.error("=== 生成上联失败 ===")
    console.error("错误:", e)
    throw e
  }

  console.log("=== AI 返回结果 (阶段1) ===")
  console.log("完整 result:", result)

  const parsed = result?.choices?.[0]?.message?.content || null
  console.log("AI 返回的 content:", parsed)

  if (!parsed) {
    console.error("AI 返回内容为空")
    return {
      tags: ["#识别失败"],
      topCouplet: "爆竹声中一岁除",
      horizontal: "新春大吉"
    }
  }

  // 尝试解析 JSON
  let jsonData
  try {
    if (typeof parsed === 'string') {
      const cleaned = parsed.trim()
      const firstBrace = cleaned.indexOf('{')
      const lastBrace = cleaned.lastIndexOf('}')
      if (firstBrace !== -1 && lastBrace !== -1) {
        jsonData = JSON.parse(cleaned.substring(firstBrace, lastBrace + 1))
      } else {
        jsonData = JSON.parse(cleaned)
      }
    } else {
      jsonData = parsed
    }

    console.log("解析后的 JSON 数据:", jsonData)

    if (jsonData && jsonData.topCouplet && jsonData.topCouplet.length > 0) {
      return {
        tags: jsonData.tags || [],
        topCouplet: cleanCoupletText(jsonData.topCouplet, 7),
        horizontal: cleanCoupletText(jsonData.horizontal || "普天同庆", 4)
      }
    } else {
      console.warn("上联为空或无效，使用默认值")
      return { tags: [], topCouplet: "爆竹声中一岁除", horizontal: "新春大吉" }
    }
  } catch (e) {
    console.error("=== JSON 解析失败 ===")
    console.error("解析错误:", e)
    return { tags: ["#解析错误"], topCouplet: "爆竹声中一岁除", horizontal: "新春大吉" }
  }
}

/**
 * 阶段2: 识图 -> 对下联
 */
export const generateMatchB = async (base64ImageB: string, topCouplet: string): Promise<GenerateMatchBResponse> => {
  const recognitionPrompt = "请仔细观察这张图片，客观描述你看到了哪些具体的元素、物体、颜色和场景。"

  console.log("=== 步骤1：识别图片 ===")

  let recognitionResult
  try {
    recognitionResult = await callVisionAPI(createVisualMessage(recognitionPrompt, base64ImageB))
  } catch (e) {
    console.error("=== 图片识别失败 ===")
    console.error("错误:", e)
    throw e
  }

  const imageDescription = recognitionResult?.choices?.[0]?.message?.content || ""
  console.log("图片识别结果:", imageDescription)

  // ✅ 核心修复：严格限制下联和横批的字数
  const generationPrompt = `上联是：${topCouplet}

根据以下图片描述，生成【一句】七字下联和【一个】四字横批：

图片描述：${imageDescription}

要求：
1. 下联：严格限制为 7 个汉字，需与上联平仄对仗，且符合当前图片的真实内容。
2. 横批：严格限制为 4 个汉字，需总结上下联的意境。

必须严格按以下 JSON 格式返回，不要任何解释：
{
  "bottomCouplet": "必须且只能是7个汉字",
  "horizontal": "必须且只能是4个汉字"
}`

  const generationMessages = [
    {
      role: "user",
      content: generationPrompt
    }
  ]

  console.log("=== 步骤2：生成下联 ===")

  let result
  try {
    result = await callVisionAPI(generationMessages)
  } catch (e) {
    console.error("=== 生成下联失败 ===")
    console.error("错误:", e)
    throw e
  }

  console.log("=== AI 返回结果 (阶段2) ===")
  console.log("完整 result:", result)

  const parsed = result?.choices?.[0]?.message?.content || null
  console.log("AI 返回的 content:", parsed)

  if (!parsed) {
    console.error("AI 返回内容为空")
    return {
      tags: [],
      bottomCouplet: "春风送暖入屠苏",
      horizontal: "新春大吉"
    }
  }

  // 尝试解析 JSON
  let jsonData
  try {
    if (typeof parsed === 'string') {
      const cleaned = parsed.trim()
      const firstBrace = cleaned.indexOf('{')
      const lastBrace = cleaned.lastIndexOf('}')
      if (firstBrace !== -1 && lastBrace !== -1) {
        jsonData = JSON.parse(cleaned.substring(firstBrace, lastBrace + 1))
      } else {
        jsonData = JSON.parse(cleaned)
      }
    } else {
      jsonData = parsed
    }

    console.log("解析后的 JSON 数据:", jsonData)

    if (jsonData && jsonData.bottomCouplet && jsonData.bottomCouplet.length > 0) {
      return {
        tags: jsonData.tags || [],
        bottomCouplet: cleanCoupletText(jsonData.bottomCouplet, 7),
        horizontal: cleanCoupletText(jsonData.horizontal || "普天同庆", 4)
      }
    } else {
      console.warn("下联为空或无效，使用默认值")
      return { tags: [], bottomCouplet: "春风送暖入屠苏", horizontal: "新春大吉" }
    }
  } catch (e) {
    console.error("=== JSON 解析失败 ===")
    console.error("解析错误:", e)
    return { tags: [], bottomCouplet: "春风送暖入屠苏", horizontal: "新春大吉" }
  }
}