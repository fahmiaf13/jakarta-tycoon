import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// StrictMode is off on purpose: its double mount would boot the WebGL city twice in development.
createRoot(document.getElementById('root')!).render(<App />)
