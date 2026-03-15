"""セッション管理（Gemini ChatSession ベース）"""

import os
from google import genai
from google.genai import types

from config import get_model_id, SYSTEM_PROMPT
from tools import TOOL_FUNCTIONS

# Gemini クライアント初期化
_client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY", ""))

# セッションごとの ChatSession インスタンスを管理（会話履歴保持用）
_chat_sessions: dict[str, genai.chats.Chat] = {}


def get_client() -> genai.Client:
    """Gemini クライアントを取得"""
    return _client


def get_or_create_chat(session_id: str | None, model_type: str = "flash") -> genai.chats.Chat:
    """セッションIDに対応する ChatSession を取得または作成"""
    model_id = get_model_id(model_type)
    cache_key = f"{session_id}:{model_type}" if session_id else None

    # セッションIDがない場合は新規チャットを作成（履歴なし）
    if not cache_key:
        return _client.chats.create(
            model=model_id,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                tools=TOOL_FUNCTIONS,
                automatic_function_calling=types.AutomaticFunctionCallingConfig(
                    disable=True,  # 手動で Function Calling を制御
                ),
            ),
        )

    # 既存のセッションがあればその ChatSession を返す
    if cache_key in _chat_sessions:
        return _chat_sessions[cache_key]

    # 新規セッションの場合は ChatSession を作成して保存
    chat = _client.chats.create(
        model=model_id,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            tools=TOOL_FUNCTIONS,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                disable=True,  # 手動で Function Calling を制御
            ),
        ),
    )
    _chat_sessions[cache_key] = chat
    return chat
