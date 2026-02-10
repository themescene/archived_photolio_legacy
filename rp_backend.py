"""
轮次处理模块

实现单个Round的处理逻辑(接口A的核心)
整合 ASR + OCR + 视觉标签提取
"""

from typing import List, Dict
from .models import RoundData, ImageTag
from .audio_processor import process_single_audio
from .image_processor import process_single_image_with_tags


def process_single_round(
    round_index: int,
    audio_path: str,
    image_paths: List[str]
) -> Dict:
    """
    处理单个轮次(ASR + OCR + 视觉标签)

    这是接口A: POST /api/process-round 的核心逻辑

    Args:
        round_index: 轮次索引(从0开始)
        audio_path: 音频文件路径
        image_paths: 图片文件路径列表(当前版本仅支持1张)

    Returns:
        {
            "status": "success" | "error",
            "round_data": RoundData对象,
            "asr_text": "识别的文字...",
            "audio_duration": 32.5,
            "image_tags": [
                {
                    "image_index": 0,
                    "ocr_text": "沙县小吃",
                    "visual_tags": ["食物", "餐馆"]
                }
            ],
            "error": "错误信息(如果有)"
        }
    """
    try:
        # 验证图片数量(当前版本仅支持1张)
        if len(image_paths) != 1:
            return {
                "status": "error",
                "error": f"当前版本仅支持1张图片，但收到了{len(image_paths)}张",
                "error_code": "IMAGE_COUNT_INVALID"
            }

        # ============================================
        # 第一步: 处理音频(ASR + 时长)
        # ============================================
        print(f"[Round {round_index}] 处理音频: {audio_path}")
        audio_result = process_single_audio(audio_path)

        if audio_result["status"] != "success":
            return {
                "status": "error",
                "error": f"音频处理失败: {audio_result.get('error', '未知错误')}",
                "error_code": "ASR_FAILED"
            }

        asr_text = audio_result["transcript"]
        audio_duration = audio_result["audio_duration"]

        # 验证音频时长
        if audio_duration is None:
            audio_duration = 0.0  # 降级处理
            print(f"[警告] 无法获取音频时长,使用默认值 0.0")

        if audio_duration > 300:  # 超过5分钟
            return {
                "status": "error",
                "error": f"音频时长超过5分钟限制: {audio_duration:.1f}秒",
                "error_code": "AUDIO_TOO_LONG"
            }

        if audio_duration < 10 and audio_duration > 0:  # 少于10秒
            return {
                "status": "error",
                "error": f"音频时长少于10秒: {audio_duration:.1f}秒",
                "error_code": "AUDIO_TOO_SHORT"
            }

        # ============================================
        # 第二步: 处理图片(描述 + OCR + 视觉标签)
        # ============================================
        print(f"[Round {round_index}] 处理 {len(image_paths)} 张图片...")
        image_tags = []

        for idx, img_path in enumerate(image_paths):
            print(f"  - 处理图片 {idx}: {img_path}")
            img_result = process_single_image_with_tags(img_path)

            if img_result["status"] != "success":
                print(f"  [X] 图片处理失败: {img_result.get('error', '未知错误')}")
                # 不中断整个流程,继续处理其他图片
                image_tags.append(ImageTag(
                    image_index=idx,
                    ocr_text="",
                    visual_tags=[]
                ))
            else:
                image_tags.append(ImageTag(
                    image_index=idx,
                    ocr_text=img_result.get("ocr_text", ""),
                    visual_tags=img_result.get("visual_tags", [])
                ))
                print(f"  ✓ OCR: {img_result.get('ocr_text', '无')}")
                print(f"  ✓ 标签: {', '.join(img_result.get('visual_tags', []))}")

        # ============================================
        # 第三步: 构建 RoundData 对象
        # ============================================
        round_data = RoundData(
            round_index=round_index,
            audio_path=audio_path,
            image_paths=image_paths,
            asr_text=asr_text,
            audio_duration=audio_duration,
            image_tags=image_tags
        )

        # ============================================
        # 第四步: 返回结果
        # ============================================
        return {
            "status": "success",
            "round_data": round_data,
            "asr_text": asr_text,
            "audio_duration": audio_duration,
            "image_tags": [
                {
                    "image_index": tag.image_index,
                    "ocr_text": tag.ocr_text,
                    "visual_tags": tag.visual_tags
                }
                for tag in image_tags
            ]
        }

    except Exception as e:
        return {
            "status": "error",
            "error": f"处理轮次时出错: {str(e)}",
            "error_code": "INTERNAL_ERROR"
        }


def validate_round_files(audio_path: str, image_paths: List[str]) -> Dict:
    """
    验证轮次文件的有效性

    Args:
        audio_path: 音频文件路径
        image_paths: 图片文件路径列表

    Returns:
        {
            "valid": bool,
            "error": str (如果无效)
        }
    """
    import os
    from .config import Config

    # 验证音频文件
    if not os.path.exists(audio_path):
        return {"valid": False, "error": f"音频文件不存在: {audio_path}"}

    audio_ext = os.path.splitext(audio_path)[1].lower()
    if audio_ext not in Config.SUPPORTED_AUDIO_FORMATS:
        return {
            "valid": False,
            "error": f"音频格式不支持: {audio_ext}",
            "error_code": "FILE_FORMAT_INVALID"
        }

    # 验证图片文件(当前版本仅支持1张)
    if len(image_paths) != 1:
        return {
            "valid": False,
            "error": f"当前版本仅支持1张图片，但收到了{len(image_paths)}张",
            "error_code": "IMAGE_COUNT_INVALID"
        }

    for img_path in image_paths:
        if not os.path.exists(img_path):
            return {"valid": False, "error": f"图片文件不存在: {img_path}"}

        img_ext = os.path.splitext(img_path)[1].lower()
        if img_ext not in Config.SUPPORTED_IMAGE_FORMATS:
            return {
                "valid": False,
                "error": f"图片格式不支持: {img_ext}",
                "error_code": "FILE_FORMAT_INVALID"
            }

    return {"valid": True}


if __name__ == "__main__":
    # 测试代码
    import sys

    if len(sys.argv) < 3:
        print("用法: python -m src.round_processor <音频路径> <图片路径1> [图片路径2] ...")
        sys.exit(1)

    audio_path = sys.argv[1]
    image_paths = sys.argv[2:]

    print(f"测试 Round 处理器")
    print(f"音频: {audio_path}")
    print(f"图片: {len(image_paths)} 张")
    print("-" * 50)

    result = process_single_round(
        round_index=0,
        audio_path=audio_path,
        image_paths=image_paths
    )

    if result["status"] == "success":
        print("\n✅ 处理成功！")
        print(f"ASR 文字: {result['asr_text']}")
        print(f"音频时长: {result['audio_duration']}秒")
        print(f"图片标签: {len(result['image_tags'])} 个")
    else:
        print(f"\n❌ 处理失败: {result['error']}")
