"""パワポ作るマン - FastAPI SSE サーバー（Gemini API 版）"""

import base64
import json
import os

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
import firebase_admin
from firebase_admin import auth as firebase_auth

from tools import (
    TOOL_FUNCTIONS,
    TOOL_DISPATCH,
    get_generated_markdown,
    reset_generated_markdown,
    get_generated_tweet_url,
    reset_generated_tweet_url,
)
from tools.web_search import get_last_search_result, reset_last_search_result
from exports import generate_pdf, generate_pptx
from sharing import share_slide
from session import get_or_create_chat

# Firebase Admin 初期化（サービスアカウント自動検出）
if not firebase_admin._apps:
    firebase_admin.initialize_app()

app = FastAPI(title="パワポ作るマン API")

# CORS 設定（フロントエンドからのアクセスを許可）
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def verify_firebase_token(request: Request) -> str | None:
    """Firebase Auth トークンを検証してユーザー UID を返す"""
    # 開発モード時はスキップ
    if os.environ.get("SKIP_AUTH") == "true":
        return "dev-user"

    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="認証が必要です")

    token = auth_header.split("Bearer ")[1]
    try:
        decoded_token = firebase_auth.verify_id_token(token)
        return decoded_token["uid"]
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"認証エラー: {str(e)}")


def _sse_event(data: dict) -> str:
    """SSE イベントフォーマットに変換"""
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


async def _process_agent_stream(chat, user_message: str):
    """Gemini エージェントのストリーミング処理（Function Calling ループ対応）"""
    from google.genai import types

    # 最初のメッセージを送信
    response = chat.send_message(user_message)

    # Function Calling ループ（モデルがツール呼び出しを要求する限り繰り返す）
    while True:
        # テキスト部分を送信
        for part in response.candidates[0].content.parts:
            if hasattr(part, 'text') and part.text:
                yield _sse_event({"type": "text", "data": part.text})

        # Function Call の有無を確認
        function_calls = response.function_calls
        if not function_calls:
            break  # ツール呼び出しがなければ終了

        # 各ツールを実行
        function_responses = []
        for fc in function_calls:
            tool_name = fc.name
            tool_args = dict(fc.args) if fc.args else {}

            # ツール使用イベントを送信
            if tool_name == "web_search_fn":
                yield _sse_event({"type": "tool_use", "data": "web_search", "query": tool_args.get("query", "")})
            else:
                display_name = tool_name.replace("_fn", "")
                yield _sse_event({"type": "tool_use", "data": display_name})

            # ツール実行
            tool_fn = TOOL_DISPATCH.get(tool_name)
            if tool_fn:
                try:
                    result = tool_fn(**tool_args)
                except Exception as e:
                    result = f"ツール実行エラー: {str(e)}"
            else:
                result = f"不明なツール: {tool_name}"

            function_responses.append(
                types.Part.from_function_response(
                    name=tool_name,
                    response={"result": result},
                )
            )

        # ツール実行結果をモデルに返す
        response = chat.send_message(function_responses)


@app.post("/invoke")
async def invoke(request: Request):
    """エージェント実行エンドポイント（SSE ストリーミング）"""
    # 認証チェック
    await verify_firebase_token(request)

    body = await request.json()
    user_message = body.get("prompt", "")
    action = body.get("action", "chat")
    current_markdown = body.get("markdown", "")
    model_type = body.get("model_type", "flash")
    session_id = request.headers.get("X-Session-Id")
    theme = body.get("theme", "border")

    async def event_stream():
        # グローバル状態をリセット
        reset_generated_markdown()
        reset_generated_tweet_url()
        reset_last_search_result()

        # PDF出力
        if action == "export_pdf" and current_markdown:
            try:
                pdf_bytes = generate_pdf(current_markdown, theme)
                pdf_base64 = base64.b64encode(pdf_bytes).decode("utf-8")
                yield _sse_event({"type": "pdf", "data": pdf_base64})
            except Exception as e:
                yield _sse_event({"type": "error", "message": str(e)})
            yield "data: [DONE]\n\n"
            return

        # PPTX出力
        if action == "export_pptx" and current_markdown:
            try:
                pptx_bytes = generate_pptx(current_markdown, theme)
                pptx_base64 = base64.b64encode(pptx_bytes).decode("utf-8")
                yield _sse_event({"type": "pptx", "data": pptx_base64})
            except Exception as e:
                yield _sse_event({"type": "error", "message": str(e)})
            yield "data: [DONE]\n\n"
            return

        # スライド共有
        if action == "share_slide" and current_markdown:
            try:
                result = share_slide(current_markdown, theme)
                yield _sse_event({
                    "type": "share_result",
                    "url": result['url'],
                    "expiresAt": result['expiresAt'],
                })
            except Exception as e:
                yield _sse_event({"type": "error", "message": str(e)})
            yield "data: [DONE]\n\n"
            return

        # チャットセッションを取得
        chat = get_or_create_chat(session_id, model_type)

        # 既存セッションの場合、Markdown を含めない
        if current_markdown and not chat.get_history():
            user_message_full = f"現在のスライド:\n```markdown\n{current_markdown}\n```\n\nユーザーの指示: {user_message}"
        else:
            user_message_full = user_message

        web_search_executed = False

        try:
            async for event in _process_agent_stream(chat, user_message_full):
                # web_search の実行を検知
                event_data = json.loads(event.split("data: ")[1].split("\n")[0])
                if event_data.get("type") == "tool_use" and event_data.get("data") == "web_search":
                    web_search_executed = True
                yield event

        except Exception as e:
            print(f"[ERROR] Stream failed (model_type={model_type}): {e}")
            yield _sse_event({"type": "error", "message": str(e)})

        # マークダウン出力
        generated_markdown = get_generated_markdown()
        if generated_markdown:
            yield _sse_event({"type": "markdown", "data": generated_markdown})

        # Web検索後にスライドが生成されなかった場合のフォールバック
        last_search_result = get_last_search_result()
        if web_search_executed and not generated_markdown and last_search_result:
            truncated_result = last_search_result[:500]
            if len(last_search_result) > 500:
                truncated_result += "..."
            fallback_message = f"Web検索結果:\n\n{truncated_result}\n\n---\nスライドを作成しますか？"
            yield _sse_event({"type": "text", "data": fallback_message})

        # ツイートURL出力
        generated_tweet_url = get_generated_tweet_url()
        if generated_tweet_url:
            yield _sse_event({"type": "tweet_url", "data": generated_tweet_url})

        yield _sse_event({"type": "done"})
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/health")
async def health():
    """ヘルスチェック"""
    return {"status": "ok"}
