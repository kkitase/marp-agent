"""ツール定義のエクスポート（Gemini Function Calling 版）"""

from .web_search import web_search_fn, get_last_search_result, reset_last_search_result
from .output_slide import output_slide_fn, get_generated_markdown, reset_generated_markdown
from .generate_tweet import generate_tweet_url_fn, get_generated_tweet_url, reset_generated_tweet_url

# Gemini に渡すツール関数のリスト
TOOL_FUNCTIONS = [web_search_fn, output_slide_fn, generate_tweet_url_fn]

# ツール名 → 実行関数のマッピング
TOOL_DISPATCH = {
    "web_search_fn": web_search_fn,
    "output_slide_fn": output_slide_fn,
    "generate_tweet_url_fn": generate_tweet_url_fn,
}

__all__ = [
    "TOOL_FUNCTIONS",
    "TOOL_DISPATCH",
    "web_search_fn",
    "get_last_search_result",
    "reset_last_search_result",
    "output_slide_fn",
    "get_generated_markdown",
    "reset_generated_markdown",
    "generate_tweet_url_fn",
    "get_generated_tweet_url",
    "reset_generated_tweet_url",
]
