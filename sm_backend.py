"""
分享管理模块

负责：
- 生成唯一分享ID
- 保存/加载报告到 data/shares/ 目录
- URL路径归一化（绝对URL ↔ 相对路径）
- 按用户查询分享列表
"""

import json
import secrets
import string
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlparse

SHARES_FOLDER = Path('./data/shares')
SHARES_FOLDER.mkdir(parents=True, exist_ok=True)


def generate_share_id(length=8):
    """生成8位字母数字随机ID"""
    alphabet = string.ascii_letters + string.digits
    while True:
        share_id = ''.join(secrets.choice(alphabet) for _ in range(length))
        # 确保不碰撞
        if not (SHARES_FOLDER / f"{share_id}.json").exists():
            return share_id


def normalize_urls_to_relative(report_data, host_url):
    """
    将报告中的绝对媒体URL转换为相对路径
    例如: http://localhost:5000/uploads/xxx/file.mp3 → /uploads/xxx/file.mp3
    """
    if not host_url:
        return report_data

    host_url = host_url.rstrip('/')

    def strip_host(url):
        if not url or not isinstance(url, str):
            return url
        if url.startswith(host_url):
            return url[len(host_url):]
        # 尝试解析URL，只保留路径部分
        parsed = urlparse(url)
        if parsed.scheme in ('http', 'https') and parsed.path.startswith('/uploads/'):
            return parsed.path
        return url

    report = json.loads(json.dumps(report_data)) if isinstance(report_data, dict) else report_data

    for episode in report.get('episodes', []):
        episode['audio_url'] = strip_host(episode.get('audio_url', ''))
        for img in episode.get('images', []):
            img['image_url'] = strip_host(img.get('image_url', ''))

    return report


def resolve_urls_to_absolute(report_data, host_url):
    """
    将报告中的相对路径转换为绝对URL
    例如: /uploads/xxx/file.mp3 → http://192.168.1.100:5000/uploads/xxx/file.mp3
    """
    host_url = host_url.rstrip('/')

    report = json.loads(json.dumps(report_data))

    for episode in report.get('episodes', []):
        audio_url = episode.get('audio_url', '')
        if audio_url and audio_url.startswith('/'):
            episode['audio_url'] = host_url + audio_url

        for img in episode.get('images', []):
            image_url = img.get('image_url', '')
            if image_url and image_url.startswith('/'):
                img['image_url'] = host_url + image_url

    return report


def save_share(session_id, report_data, user_id=None, host_url=None):
    """
    保存报告为分享文件

    参数:
        session_id: 会话ID
        report_data: AnnualReportData 字典
        user_id: 可选的用户ID
        host_url: 当前请求的host URL，用于URL归一化

    返回:
        { "share_id": "...", "share_url": "/share/..." }
    """
    share_id = generate_share_id()

    # 归一化URL为相对路径
    normalized_report = normalize_urls_to_relative(report_data, host_url)

    manifest = {
        "share_id": share_id,
        "session_id": session_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "user_id": user_id,
        "report": normalized_report
    }

    share_path = SHARES_FOLDER / f"{share_id}.json"
    with open(share_path, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    return {
        "share_id": share_id,
        "share_url": f"/share/{share_id}"
    }


def load_share(share_id):
    """
    加载分享数据

    返回:
        分享manifest字典，如果不存在返回None
    """
    share_path = SHARES_FOLDER / f"{share_id}.json"
    if not share_path.exists():
        return None

    with open(share_path, 'r', encoding='utf-8') as f:
        return json.load(f)


def list_user_shares(user_id):
    """
    获取某个用户的所有分享

    返回:
        [{ "share_id", "report_title", "created_at", "share_url" }, ...]
    """
    shares = []

    for share_file in SHARES_FOLDER.glob('*.json'):
        try:
            with open(share_file, 'r', encoding='utf-8') as f:
                data = json.load(f)

            if data.get('user_id') == user_id:
                report = data.get('report', {})
                shares.append({
                    "share_id": data['share_id'],
                    "report_title": report.get('report_title', '未命名'),
                    "created_at": data.get('created_at', ''),
                    "share_url": f"/share/{data['share_id']}"
                })
        except (json.JSONDecodeError, KeyError):
            continue

    # 按创建时间倒序
    shares.sort(key=lambda x: x['created_at'], reverse=True)
    return shares
