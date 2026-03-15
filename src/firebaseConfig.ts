/**
 * Firebase 設定ファイル
 * 環境変数から Firebase 設定を読み込み、認証情報を提供
 */

import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from "firebase/auth";

// Firebase 設定（環境変数から読み込み）
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Firebase アプリ初期化
let app: FirebaseApp | null = null;
let auth: Auth | null = null;

/**
 * Firebase を初期化（モックモードでは何もしない）
 */
export function initializeFirebase(): void {
  if (!firebaseConfig.apiKey) {
    console.warn("[Firebase] 設定が見つかりません。モックモードで動作します。");
    return;
  }
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
}

/**
 * Firebase Auth インスタンスを取得
 */
export function getFirebaseAuth(): Auth | null {
  return auth;
}

/**
 * 現在のユーザーの ID トークンを取得（Cloud Run API 認証用）
 */
export async function getIdToken(): Promise<string | null> {
  if (!auth?.currentUser) return null;
  return auth.currentUser.getIdToken();
}

/**
 * 認証状態の変更を監視
 */
export function onAuthChange(
  callback: (user: User | null) => void,
): () => void {
  if (!auth) {
    // モックモード：即座にnullを返す
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

// 認証系関数をエクスポート
export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  firebaseSignOut as signOut,
};

// Cloud Run API のベース URL
export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
}
