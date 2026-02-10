"""
Flask API 接口层

实现 API_SPEC.md 定义的两个核心接口:
- 接口A: POST /api/process-round - 轮次素材预处理
- 接口B: POST /api/generate-report - 全局导演决策
"""

import os
import uuid
import traceback
from pathlib import Path
from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.utils import secure_filename
from src.round_processor import process_single_round, process_text_round, validate_round_files
from src.report_generator import generate_episodes_report
from src.models import RoundData, ImageTag
from src.share_manager import save_share, load_share, resolve_urls_to_absolute, list_user_shares
from src.auth_manager import register_user, login_user, get_user_from_token

# ======================================
# 在 Flask 初始化前加载 .env 文件
# ======================================
from dotenv import load_dotenv

# 加载 .env 文件 (禁用 Flask 的自动加载以避免 BOM 编码问题)
env_path = Path(__file__).parent / '.env'
if env_path.exists():
    load_dotenv(env_path, encoding='utf-8-sig')

# 初始化 Flask 应用
app = Flask(__name__)
# 禁用 Flask 的自动 .env 加载
app.config['ENV'] = os.environ.get('FLASK_ENV', 'development')

# 启用CORS(允许前端跨域访问)
CORS(app, resources={
    r"/api/*": {
        "origins": ["http://localhost:5173", "http://localhost:5174", "http://localhost:3000"],
        "methods": ["GET", "POST", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization"]
    }
})

# 配置
UPLOAD_FOLDER = Path('./data/uploads')
UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 限制50MB

# 允许的文件格式
ALLOWED_AUDIO_EXTENSIONS = {'.mp3', '.wav', '.m4a', '.flac'}
ALLOWED_IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.bmp'}


def allowed_file(filename: str, allowed_extensions: set) -> bool:
    """检查文件扩展名是否允许"""
    return Path(filename).suffix.lower() in allowed_extensions


# ============================================
# 接口 A: 轮次素材预处理
# ============================================
@app.route('/api/process-round', methods=['POST'])
def api_process_round():
    """
    处理单个轮次(ASR + OCR + 视觉标签)

    请求参数 (multipart/form-data):
        - session_id: 会话ID (string)
        - round_index: 轮次索引 (int)
        - audio: 音频文件 (File)
        - images: 图片文件数组 (File[])

    返回 (JSON):
        {
            "status": "success",
            "data": {
                "session_id": "uuid-1234-5678",
                "round_index": 0,
                "asr_text": "...",
                "audio_duration": 32.5,
                "image_tags": [...]
            }
        }
    """
    try:
        # ============================================
        # 第一步: 验证参数
        # ============================================
        session_id = request.form.get('session_id')
        round_index = request.form.get('round_index')

        if not session_id:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_SESSION_ID",
                "message": "缺少 session_id 参数"
            }), 400

        if round_index is None:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_ROUND_INDEX",
                "message": "缺少 round_index 参数"
            }), 400

        try:
            round_index = int(round_index)
        except ValueError:
            return jsonify({
                "status": "error",
                "error_code": "INVALID_ROUND_INDEX",
                "message": "round_index 必须是整数"
            }), 400

        # 验证音频文件
        if 'audio' not in request.files:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_AUDIO",
                "message": "缺少音频文件"
            }), 400

        audio_file = request.files['audio']
        if audio_file.filename == '':
            return jsonify({
                "status": "error",
                "error_code": "EMPTY_AUDIO",
                "message": "音频文件名为空"
            }), 400

        if not allowed_file(audio_file.filename, ALLOWED_AUDIO_EXTENSIONS):
            return jsonify({
                "status": "error",
                "error_code": "FILE_FORMAT_INVALID",
                "message": f"音频格式不支持: {Path(audio_file.filename).suffix}"
            }), 400

        # 验证图片文件（当前版本仅支持1张）
        if 'images' not in request.files:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_IMAGES",
                "message": "缺少图片文件"
            }), 400

        image_files = request.files.getlist('images')
        if len(image_files) != 1:
            return jsonify({
                "status": "error",
                "error_code": "IMAGE_COUNT_INVALID",
                "message": f"当前版本仅支持1张图片，但收到了{len(image_files)}张"
            }), 400

        for img_file in image_files:
            if not allowed_file(img_file.filename, ALLOWED_IMAGE_EXTENSIONS):
                return jsonify({
                    "status": "error",
                    "error_code": "FILE_FORMAT_INVALID",
                    "message": f"图片格式不支持: {Path(img_file.filename).suffix}"
                }), 400

        # ============================================
        # 第二步: 保存文件
        # ============================================
        session_dir = UPLOAD_FOLDER / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

        # 保存音频
        audio_filename = secure_filename(f"round_{round_index}_audio{Path(audio_file.filename).suffix}")
        audio_path = session_dir / audio_filename
        audio_file.save(str(audio_path))

        # 保存图片
        image_paths = []
        for idx, img_file in enumerate(image_files):
            img_filename = secure_filename(f"round_{round_index}_img_{idx}{Path(img_file.filename).suffix}")
            img_path = session_dir / img_filename
            img_file.save(str(img_path))
            image_paths.append(str(img_path))

        # ============================================
        # 第三步: 调用 Round 处理器
        # ============================================
        result = process_single_round(
            round_index=round_index,
            audio_path=str(audio_path),
            image_paths=image_paths
        )

        # ============================================
        # 第四步: 返回结果(包含服务器文件URL)
        # ============================================
        if result["status"] == "success":
            # 生成可访问的文件URL
            base_url = request.host_url.rstrip('/')
            audio_url = f"{base_url}/uploads/{session_id}/{audio_filename}"
            image_urls = [
                f"{base_url}/uploads/{session_id}/{Path(img_path).name}"
                for img_path in image_paths
            ]

            return jsonify({
                "status": "success",
                "data": {
                    "session_id": session_id,
                    "round_index": round_index,
                    "asr_text": result["asr_text"],
                    "audio_duration": result["audio_duration"],
                    "image_tags": result["image_tags"],
                    "audio_url": audio_url,  # ✅ 新增: 音频文件URL
                    "image_urls": image_urls  # ✅ 新增: 图片文件URLs
                }
            }), 200
        else:
            return jsonify({
                "status": "error",
                "error_code": result.get("error_code", "PROCESSING_FAILED"),
                "message": result.get("error", "处理失败")
            }), 500

    except Exception as e:
        # 打印完整错误堆栈到控制台
        print("\n" + "="*60)
        print("❌ 接口A错误:")
        print("="*60)
        traceback.print_exc()
        print("="*60 + "\n")

        return jsonify({
            "status": "error",
            "error_code": "INTERNAL_ERROR",
            "message": f"服务器内部错误: {str(e)}"
        }), 500


# ============================================
# 接口 B: 全局导演决策
# ============================================
@app.route('/api/generate-report', methods=['POST'])
def api_generate_report():
    """
    生成最终报告(LLM 全局决策)

    请求参数 (application/json):
        {
            "session_id": "uuid-1234-5678",
            "rounds": [
                {
                    "round_index": 0,
                    "audio_url": "https://...",
                    "asr_text": "...",
                    "audio_duration": 32.5,
                    "images": [
                        {
                            "image_index": 0,
                            "image_url": "https://...",
                            "ocr_text": "...",
                            "visual_tags": ["标签1", "标签2"]
                        }
                    ]
                }
            ]
        }

    返回 (JSON):
        {
            "status": "success",
            "data": {
                "report_title": "...",
                "total_duration": 125.8,
                "episodes": [...]
            }
        }
    """
    try:
        # ============================================
        # 第一步: 解析请求
        # ============================================
        data = request.get_json()

        if not data:
            return jsonify({
                "status": "error",
                "error_code": "INVALID_JSON",
                "message": "请求体不是有效的JSON"
            }), 400

        session_id = data.get('session_id')
        rounds_data = data.get('rounds')

        if not session_id:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_SESSION_ID",
                "message": "缺少 session_id 参数"
            }), 400

        if not rounds_data or not isinstance(rounds_data, list):
            return jsonify({
                "status": "error",
                "error_code": "MISSING_ROUNDS",
                "message": "缺少 rounds 参数或格式错误"
            }), 400

        if len(rounds_data) == 0:
            return jsonify({
                "status": "error",
                "error_code": "EMPTY_ROUNDS",
                "message": "rounds 数组为空"
            }), 400

        # ============================================
        # 第二步: 构建 RoundData 对象列表
        # ============================================
        rounds = []

        for round_data in rounds_data:
            # 提取图片标签
            image_tags = []
            for img_data in round_data.get('images', []):
                image_tags.append(ImageTag(
                    image_index=img_data.get('image_index', 0),
                    ocr_text=img_data.get('ocr_text', ''),
                    visual_tags=img_data.get('visual_tags', [])
                ))

            # 构建 RoundData
            round_obj = RoundData(
                round_index=round_data.get('round_index', 0),
                audio_path=round_data.get('audio_url', ''),  # 使用 URL
                image_paths=[img['image_url'] for img in round_data.get('images', [])],
                asr_text=round_data.get('asr_text', ''),
                audio_duration=round_data.get('audio_duration', 0.0),
                image_tags=image_tags
            )

            rounds.append(round_obj)

        # ============================================
        # 第三步: 调用报告生成器
        # ============================================
        result = generate_episodes_report(rounds)

        # ============================================
        # 第四步: 返回结果
        # ============================================
        if result["status"] == "success":
            return jsonify({
                "status": "success",
                "data": result["report_json"]
            }), 200
        else:
            return jsonify({
                "status": "error",
                "error_code": "GENERATION_FAILED",
                "message": result.get("error", "生成报告失败")
            }), 500

    except Exception as e:
        # 打印完整错误堆栈到控制台
        print("\n" + "="*60)
        print("❌ 接口B错误:")
        print("="*60)
        traceback.print_exc()
        print("="*60 + "\n")

        return jsonify({
            "status": "error",
            "error_code": "INTERNAL_ERROR",
            "message": f"服务器内部错误: {str(e)}"
        }), 500


# ============================================
# 静态文件服务(提供上传文件访问)
# ============================================
@app.route('/uploads/<session_id>/<filename>', methods=['GET'])
def serve_uploaded_file(session_id, filename):
    """提供上传文件的访问"""
    from flask import send_from_directory
    upload_dir = UPLOAD_FOLDER / session_id
    return send_from_directory(upload_dir, filename)


# ============================================
# 接口 C: 保存分享
# ============================================
@app.route('/api/save-share', methods=['POST'])
def api_save_share():
    """
    保存报告并生成分享链接

    请求参数 (application/json):
        {
            "session_id": "uuid-1234-5678",
            "report": { AnnualReportData }
        }
    可选Header: Authorization: Bearer {token}

    返回:
        { "status": "success", "data": { "share_id": "aB3kX9mZ", "share_url": "/share/aB3kX9mZ" } }
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({
                "status": "error",
                "error_code": "INVALID_JSON",
                "message": "请求体不是有效的JSON"
            }), 400

        session_id = data.get('session_id')
        report_data = data.get('report')

        if not session_id:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_SESSION_ID",
                "message": "缺少 session_id 参数"
            }), 400

        if not report_data:
            return jsonify({
                "status": "error",
                "error_code": "MISSING_REPORT",
                "message": "缺少 report 参数"
            }), 400

        # 可选：从认证header获取user_id
        user_id = None
        auth_header = request.headers.get('Authorization', '')
        if auth_header.startswith('Bearer '):
            token = auth_header[7:]
            user = get_user_from_token(token)
            if user:
                user_id = user['user_id']

        host_url = request.host_url.rstrip('/')
        result = save_share(
            session_id=session_id,
            report_data=report_data,
            user_id=user_id,
            host_url=host_url
        )

        return jsonify({
            "status": "success",
            "data": result
        }), 200

    except Exception as e:
        print("\n" + "="*60)
        print("❌ 保存分享错误:")
        print("="*60)
        traceback.print_exc()
        print("="*60 + "\n")

        return jsonify({
            "status": "error",
            "error_code": "INTERNAL_ERROR",
            "message": f"服务器内部错误: {str(e)}"
        }), 500


# ============================================
# 接口 D: 获取分享
# ============================================
@app.route('/api/share/<share_id>', methods=['GET'])
def api_get_share(share_id):
    """
    获取已保存的分享报告数据

    返回:
        { "status": "success", "data": { "share_id": "...", "created_at": "...", "report": {...} } }
    """
    try:
        manifest = load_share(share_id)
        if not manifest:
            return jsonify({
                "status": "error",
                "error_code": "SHARE_NOT_FOUND",
                "message": "分享不存在或已过期"
            }), 404

        # 将相对路径转为绝对URL
        host_url = request.host_url.rstrip('/')
        report = resolve_urls_to_absolute(manifest['report'], host_url)

        return jsonify({
            "status": "success",
            "data": {
                "share_id": manifest['share_id'],
                "created_at": manifest.get('created_at', ''),
                "report": report
            }
        }), 200

    except Exception as e:
        print("\n" + "="*60)
        print("❌ 获取分享错误:")
        print("="*60)
        traceback.print_exc()
        print("="*60 + "\n")

        return jsonify({
            "status": "error",
            "error_code": "INTERNAL_ERROR",
            "message": f"服务器内部错误: {str(e)}"
        }), 500


# ============================================
# 接口 E: 用户注册
# ============================================
@app.route('/api/auth/register', methods=['POST'])
def api_register():
    """用户注册"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({"status": "error", "message": "请求体不是有效的JSON"}), 400

        result = register_user(
            username=data.get('username', ''),
            password=data.get('password', '')
        )

        if result["status"] == "success":
            return jsonify(result), 200
        else:
            return jsonify(result), 400

    except Exception as e:
        traceback.print_exc()
        return jsonify({"status": "error", "message": f"服务器错误: {str(e)}"}), 500


# ============================================
# 接口 F: 用户登录
# ============================================
@app.route('/api/auth/login', methods=['POST'])
def api_login():
    """用户登录"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({"status": "error", "message": "请求体不是有效的JSON"}), 400

        result = login_user(
            username=data.get('username', ''),
            password=data.get('password', '')
        )

        if result["status"] == "success":
            return jsonify(result), 200
        else:
            return jsonify(result), 400

    except Exception as e:
        traceback.print_exc()
        return jsonify({"status": "error", "message": f"服务器错误: {str(e)}"}), 500


# ============================================
# 接口 G: 获取用户的所有分享
# ============================================
@app.route('/api/user/shares', methods=['GET'])
def api_user_shares():
    """获取登录用户的所有分享列表"""
    try:
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({"status": "error", "message": "未登录"}), 401

        token = auth_header[7:]
        user = get_user_from_token(token)
        if not user:
            return jsonify({"status": "error", "message": "无效的token"}), 401

        shares = list_user_shares(user['user_id'])

        return jsonify({
            "status": "success",
            "data": {
                "shares": shares
            }
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({"status": "error", "message": f"服务器错误: {str(e)}"}), 500


# ============================================
# 健康检查接口
# ============================================
@app.route('/health', methods=['GET'])
def health_check():
    """健康检查接口"""
    return jsonify({
        "status": "healthy",
        "service": "Annual Report API",
        "version": "1.0.0"
    }), 200


# ============================================
# 错误处理
# ============================================
@app.errorhandler(413)
def request_entity_too_large(error):
    """文件过大错误"""
    return jsonify({
        "status": "error",
        "error_code": "FILE_TOO_LARGE",
        "message": "上传文件超过大小限制(50MB)"
    }), 413


@app.errorhandler(404)
def not_found(error):
    """404错误"""
    return jsonify({
        "status": "error",
        "error_code": "NOT_FOUND",
        "message": "接口不存在"
    }), 404


@app.errorhandler(500)
def internal_error(error):
    """500错误"""
    return jsonify({
        "status": "error",
        "error_code": "INTERNAL_ERROR",
        "message": "服务器内部错误"
    }), 500


# ============================================
# 主程序入口
# ============================================
if __name__ == '__main__':
    print("=" * 60)
    print(">> 年度回忆生成器 API 服务启动")
    print("=" * 60)
    print("\n可用接口:")
    print("  - POST /api/process-round      轮次素材预处理")
    print("  - POST /api/generate-report    生成完整报告")
    print("  - GET  /health                 健康检查")
    print("\n服务地址: http://localhost:5000")
    print("=" * 60)
    print()

    # 启动服务(开发模式)
    # use_reloader=False 避免 Flask 重新加载 .env 文件时的编码问题
    app.run(
        host='0.0.0.0',
        port=5000,
        debug=True,
        use_reloader=True,
        use_debugger=True
    )
