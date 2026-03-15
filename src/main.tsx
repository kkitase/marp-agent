import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeFirebase } from './firebaseConfig'
import './index.css'
import App from './App.tsx'

// モックモード時は Firebase 設定をスキップ（ローカル開発用）
const useMock = import.meta.env.VITE_USE_MOCK === 'true'

if (!useMock) {
  initializeFirebase()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
