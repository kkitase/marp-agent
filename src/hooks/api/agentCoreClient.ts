/**
 * Cloud Run API クライアント（エージェント実行）
 * Cognito → Firebase Auth に移行済み
 */

import { getIdToken, getApiBaseUrl } from '../../firebaseConfig';
import { readSSEStream } from '../streaming/sseParser';
import type { ModelType } from '../../components/Chat/types';

export interface AgentCoreCallbacks {
  onText: (text: string) => void;
  onStatus: (status: string) => void;
  onMarkdown: (markdown: string) => void;
  onTweetUrl?: (url: string) => void;
  onToolUse: (toolName: string, query?: string) => void;
  onError: (error: Error) => void;
  onComplete: () => void;
}

export type { ModelType } from '../../components/Chat/types';

/**
 * Cloud Run API のURL・認証情報を取得
 */
export async function getAgentCoreConfig() {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}/invoke`;

  // モックモード時は認証スキップ
  const useMock = import.meta.env.VITE_USE_MOCK === 'true';
  if (useMock) {
    return { url, accessToken: 'mock-token' };
  }

  // Firebase Auth ID トークンを取得
  const accessToken = await getIdToken();
  if (!accessToken) {
    throw new Error('認証が必要です。ログインしてください。');
  }

  return { url, accessToken };
}

/**
 * イベントをコールバックに振り分け
 */
function handleEvent(
  event: { type?: string; content?: string; data?: string; error?: string; message?: string; query?: string },
  callbacks: AgentCoreCallbacks
) {
  const textValue = event.content || event.data;

  switch (event.type) {
    case 'text':
      if (textValue) callbacks.onText(textValue);
      break;
    case 'status':
      if (textValue) callbacks.onStatus(textValue);
      break;
    case 'markdown':
      if (textValue) callbacks.onMarkdown(textValue);
      break;
    case 'tweet_url':
      if (textValue && callbacks.onTweetUrl) callbacks.onTweetUrl(textValue);
      break;
    case 'tool_use':
      if (textValue) callbacks.onToolUse(textValue, event.query);
      break;
    case 'error':
      if (event.error || event.message || textValue) {
        callbacks.onError(new Error(event.error || event.message || textValue));
      }
      break;
    default:
      if (event.error) {
        callbacks.onError(new Error(event.error));
      } else if (textValue) {
        callbacks.onText(textValue);
      }
  }
}

/**
 * エージェントを実行（ストリーミング対応）
 */
export async function invokeAgent(
  prompt: string,
  currentMarkdown: string,
  callbacks: AgentCoreCallbacks,
  sessionId?: string,
  modelType: ModelType = 'sonnet'
): Promise<void> {
  try {
    const { url, accessToken } = await getAgentCoreConfig();

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'Authorization': `Bearer ${accessToken}`,
        ...(sessionId && { 'X-Session-Id': sessionId }),
      },
      body: JSON.stringify({
        prompt,
        markdown: currentMarkdown,
        model_type: modelType,
      }),
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Response body is not readable');
    }

    await readSSEStream(
      reader,
      (event) => handleEvent(event as Parameters<typeof handleEvent>[0], callbacks),
      () => callbacks.onComplete(),
    );
  } catch (error) {
    callbacks.onError(error instanceof Error ? error : new Error(String(error)));
  }
}
