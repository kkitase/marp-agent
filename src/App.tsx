import { useState, useRef, useEffect } from 'react';
import {
  getFirebaseAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthChange,
} from './firebaseConfig';
import type { User } from 'firebase/auth';
import { Chat } from './components/Chat';
import { SlidePreview } from './components/SlidePreview';
import { ShareConfirmModal } from './components/ShareConfirmModal';
import { ShareResultModal } from './components/ShareResultModal';
import { exportPdf, exportPdfMock, exportPptx, exportPptxMock, shareSlide, shareSlideMock } from './hooks/useAgentCore';
import type { ShareResult } from './hooks/useAgentCore';

// モック使用フラグ（ローカル開発用：認証スキップ＆モックAPI）
const useMock = import.meta.env.VITE_USE_MOCK === 'true';

type Tab = 'chat' | 'preview';

/**
 * Firebase Auth ログインフォーム
 */
function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Auth が初期化されていません');
      setLoading(false);
      return;
    }

    try {
      if (isSignUp) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '認証エラーが発生しました';
      // Firebase エラーコードをユーザー向けメッセージに変換
      if (errorMessage.includes('wrong-password') || errorMessage.includes('invalid-credential')) {
        setError('メールアドレスまたはパスワードが正しくありません');
      } else if (errorMessage.includes('email-already-in-use')) {
        setError('このメールアドレスは既に登録されています');
      } else if (errorMessage.includes('weak-password')) {
        setError('パスワードは6文字以上にしてください');
      } else if (errorMessage.includes('invalid-email')) {
        setError('メールアドレスの形式が正しくありません');
      } else if (errorMessage.includes('too-many-requests')) {
        setError('ログイン試行回数が多すぎます。しばらく待ってからお試しください');
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-xl shadow-lg w-full max-w-md">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-gray-800">
            パワポ作るマン　by みのるん
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            誰でもアカウントを作って利用できます！<br/>
            （1日50名超えるとエラー）
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
              メールアドレス
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              パスワード
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              minLength={6}
            />
          </div>

          {error && (
            <p className="text-red-600 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {loading ? '処理中...' : isSignUp ? 'アカウント作成' : 'ログイン'}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            onClick={() => { setIsSignUp(!isSignUp); setError(null); }}
            className="text-sm text-blue-600 hover:underline"
          >
            {isSignUp ? '既にアカウントをお持ちの方' : 'アカウントを新規作成'}
          </button>
        </div>

        <div className="mt-6 text-center">
          <p className="text-xs text-gray-400 leading-relaxed">
            登録されたメールアドレスは認証目的でのみ使用します。
          </p>
          <p className="text-xs text-gray-400 mt-2">
            <a
              href="https://github.com/minorun365/marp-agent"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-gray-600 transition-colors"
            >
              GitHub
            </a>
            {' / '}
            <a
              href="https://x.com/minorun365"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-gray-600 transition-colors"
            >
              X
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!useMock);

  useEffect(() => {
    if (useMock) return;

    const unsubscribe = onAuthChange((firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // モックモード
  if (useMock) {
    return <MainApp signOut={() => console.log('Mock signOut called')} />;
  }

  // 認証チェック中
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <p className="text-gray-500">読み込み中...</p>
      </div>
    );
  }

  // 未ログイン
  if (!user) {
    return <AuthScreen />;
  }

  // ログイン済み
  const handleSignOut = async () => {
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
  };

  return <MainApp signOut={handleSignOut} />;
}

function MainApp({ signOut }: { signOut?: () => void }) {
  const [activeTab, setActiveTab] = useState<Tab>('chat');
  const [markdown, setMarkdown] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [editPromptTrigger, setEditPromptTrigger] = useState(0);
  const [sharePromptTrigger, setSharePromptTrigger] = useState(0);
  const [hasShownSharePrompt, setHasShownSharePrompt] = useState(false);
  const chatInputRef = useRef<HTMLInputElement>(null);
  // セッションID（画面更新まで同じIDを使用して会話履歴を保持）
  const [sessionId] = useState(() => crypto.randomUUID());

  // スライド共有関連
  const [isSharing, setIsSharing] = useState(false);
  const [showShareConfirm, setShowShareConfirm] = useState(false);
  const [shareResult, setShareResult] = useState<ShareResult | null>(null);
  const [pendingShareTheme, setPendingShareTheme] = useState<string>('border');

  const handleMarkdownGenerated = (newMarkdown: string) => {
    setMarkdown(newMarkdown);
    // スライド生成後、自動でプレビュータブに切り替え
    setActiveTab('preview');
  };

  const handleRequestEdit = () => {
    setActiveTab('chat');
    // 修正用メッセージをトリガー
    setEditPromptTrigger(prev => prev + 1);
    // タブ切り替え後、入力欄にフォーカス
    setTimeout(() => {
      chatInputRef.current?.focus();
    }, 100);
  };

  const handleExport = async (format: 'pdf' | 'pptx', theme: string) => {
    if (!markdown) return;

    const exportFns = {
      pdf: useMock ? exportPdfMock : exportPdf,
      pptx: useMock ? exportPptxMock : exportPptx,
    };

    setIsDownloading(true);
    try {
      const blob = await exportFns[format](markdown, theme);

      const url = URL.createObjectURL(blob);
      const newWindow = window.open(url, '_blank');

      // ポップアップブロック検出
      if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
        const a = document.createElement('a');
        a.href = url;
        a.download = `slide.${format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        alert('ポップアップがブロックされたため、直接ダウンロードしました。');
      }

      if (useMock) {
        alert('モックモード: マークダウンファイルをダウンロードしました。');
      }

      // チャット画面に遷移（初回のみシェアトリガーを発火）
      setActiveTab('chat');
      if (!hasShownSharePrompt) {
        setSharePromptTrigger(prev => prev + 1);
        setHasShownSharePrompt(true);
      }
    } catch (error) {
      console.error('Download error:', error);
      alert(`${format.toUpperCase()}ダウンロードに失敗しました: ${error instanceof Error ? error.message : '不明なエラー'}`);
    } finally {
      setIsDownloading(false);
    }
  };

  // スライド共有リクエスト（確認モーダルを表示）
  const handleShareRequest = (theme: string) => {
    setPendingShareTheme(theme);
    setShowShareConfirm(true);
  };

  // スライド共有実行
  const handleShareConfirm = async () => {
    if (!markdown) return;

    setIsSharing(true);

    try {
      const shareFn = useMock ? shareSlideMock : shareSlide;
      const result = await shareFn(markdown, pendingShareTheme);
      setShowShareConfirm(false);
      setShareResult(result);
    } catch (error) {
      console.error('Share error:', error);
      setShowShareConfirm(false);
      alert(`スライド共有に失敗しました: ${error instanceof Error ? error.message : '不明なエラー'}`);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* ヘッダー */}
      <header className="bg-kag-gradient text-white px-4 md:px-6 py-3 md:py-4 shadow-md">
        <div className="max-w-3xl mx-auto flex justify-between items-center gap-2">
          <div className="min-w-0">
            <h1 className="text-lg md:text-2xl font-bold truncate">
              パワポ作るマン　<span className="text-base md:text-lg font-normal ml-1">by みのるん</span>
            </h1>
            <p className="text-xs md:text-sm text-white/50 truncate">Cloud Run ＆ Firebase でフルサーバーレス構築！</p>
          </div>
          <button
            onClick={signOut}
            className="bg-white/20 text-white px-2 md:px-3 py-0.5 md:py-1 rounded hover:bg-white/30 transition-colors text-[10px] md:text-[10px] whitespace-nowrap flex-shrink-0"
          >
            ログアウト
          </button>
        </div>
      </header>

      {/* タブ */}
      <div className="bg-white border-b px-6">
        <div className="max-w-3xl mx-auto flex">
          <button
            onClick={() => setActiveTab('chat')}
            className={`px-6 py-3 font-medium transition-colors ${
              activeTab === 'chat'
                ? 'text-kag-gradient border-b-2 border-[#5ba4d9]'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            チャット
          </button>
          <button
            onClick={() => setActiveTab('preview')}
            className={`px-6 py-3 font-medium transition-colors relative ${
              activeTab === 'preview'
                ? 'text-kag-gradient border-b-2 border-[#5ba4d9]'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            プレビュー
            {markdown && activeTab !== 'preview' && (
              <span className="absolute top-2 right-2 w-2 h-2 bg-green-500 rounded-full" />
            )}
          </button>
        </div>
      </div>

      {/* コンテンツ */}
      <main className="flex-1 overflow-hidden">
        <div className={`h-full ${activeTab === 'chat' ? '' : 'hidden'}`}>
          <Chat
            onMarkdownGenerated={handleMarkdownGenerated}
            currentMarkdown={markdown}
            inputRef={chatInputRef}
            editPromptTrigger={editPromptTrigger}
            sharePromptTrigger={sharePromptTrigger}
            sessionId={sessionId}
          />
        </div>
        <div className={`h-full ${activeTab === 'preview' ? '' : 'hidden'}`}>
          <SlidePreview
            markdown={markdown}
            onDownloadPdf={(theme) => handleExport('pdf', theme)}
            onDownloadPptx={(theme) => handleExport('pptx', theme)}
            onShareSlide={handleShareRequest}
            isDownloading={isDownloading}
            onRequestEdit={handleRequestEdit}
          />
        </div>
      </main>

      {/* スライド共有モーダル */}
      <ShareConfirmModal
        isOpen={showShareConfirm}
        onConfirm={handleShareConfirm}
        onCancel={() => setShowShareConfirm(false)}
        isSharing={isSharing}
      />
      <ShareResultModal
        isOpen={!!shareResult}
        url={shareResult?.url || ''}
        expiresAt={shareResult?.expiresAt || 0}
        onClose={() => setShareResult(null)}
      />
    </div>
  );
}

export default App;
