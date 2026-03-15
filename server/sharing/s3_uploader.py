"""スライド共有（Cloud Storage アップロード・OGP生成）"""

import os
import re
import html as html_escape
import uuid
from datetime import datetime, timedelta

from google.cloud import storage as gcs

from exports import generate_standalone_html, generate_thumbnail

# Cloud Storage クライアント（遅延初期化）
_gcs_client = None


def _get_gcs_client():
    """Cloud Storage クライアントを取得（遅延初期化）"""
    global _gcs_client
    if _gcs_client is None:
        _gcs_client = gcs.Client()
    return _gcs_client


def _extract_slide_title(markdown: str) -> str | None:
    """マークダウンからスライドタイトルを抽出"""
    match = re.search(r'^#\s+(.+)$', markdown, re.MULTILINE)
    if match:
        return match.group(1).strip()
    return None


def _inject_ogp_tags(html: str, title: str, image_url: str, page_url: str) -> str:
    """HTMLにOGPメタタグを挿入（既存のOGP/Twitterタグは削除して置換）"""
    safe_title = html_escape.escape(title)

    # Marp CLIが生成する既存のOGP/Twitterタグを削除（重複防止）
    html = re.sub(r'<meta\s+property="og:[^"]*"[^>]*>\s*', '', html)
    html = re.sub(r'<meta\s+name="twitter:[^"]*"[^>]*>\s*', '', html)

    ogp_tags = f'''
    <meta property="og:title" content="{safe_title}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="{page_url}">
    <meta property="og:image" content="{image_url}">
    <meta property="og:description" content="パワポ作るマンで作成したスライド">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="{safe_title}">
    <meta name="twitter:image" content="{image_url}">
    '''
    return html.replace('</head>', f'{ogp_tags}</head>')


def share_slide(markdown: str, theme: str = 'border') -> dict:
    """スライドをHTML化して Cloud Storage に保存し、公開URLを返す（OGP対応）"""
    bucket_name = os.environ.get('GCS_SHARED_SLIDES_BUCKET')
    public_base_url = os.environ.get('PUBLIC_BASE_URL')

    if not bucket_name:
        raise RuntimeError("共有機能が設定されていません（GCS_SHARED_SLIDES_BUCKET 未設定）")

    if not public_base_url:
        # デフォルトは Cloud Storage の公開 URL
        public_base_url = f"https://storage.googleapis.com/{bucket_name}"

    # スライドID生成（UUID v4）
    slide_id = str(uuid.uuid4())
    client = _get_gcs_client()
    bucket = client.bucket(bucket_name)

    # サムネイル生成・アップロード
    thumbnail_url = None
    try:
        thumbnail_bytes = generate_thumbnail(markdown, theme)
        thumbnail_blob = bucket.blob(f"slides/{slide_id}/thumbnail.png")
        thumbnail_blob.upload_from_string(
            thumbnail_bytes,
            content_type='image/png',
        )
        # 公開アクセス設定
        thumbnail_blob.make_public()
        thumbnail_url = thumbnail_blob.public_url
        print(f"[INFO] Thumbnail uploaded: {thumbnail_url}")
    except Exception as e:
        # サムネイル生成に失敗してもHTML共有は続行
        print(f"[WARN] Thumbnail generation failed: {e}")

    # 共有URL
    share_url = f"{public_base_url}/slides/{slide_id}/index.html"

    # HTML生成
    html_content = generate_standalone_html(markdown, theme)

    # OGPタグ挿入（サムネイルがある場合のみ）
    if thumbnail_url:
        title = _extract_slide_title(markdown) or "スライド"
        html_content = _inject_ogp_tags(html_content, title, thumbnail_url, share_url)

    # Cloud Storage にHTMLアップロード
    html_blob = bucket.blob(f"slides/{slide_id}/index.html")
    html_blob.upload_from_string(
        html_content.encode('utf-8'),
        content_type='text/html; charset=utf-8',
    )
    html_blob.make_public()

    # 有効期限（7日後）
    expires_at = int((datetime.utcnow() + timedelta(days=7)).timestamp())

    print(f"[INFO] Slide shared: {share_url} (expires: {expires_at})")

    return {
        'slideId': slide_id,
        'url': share_url,
        'expiresAt': expires_at,
    }
