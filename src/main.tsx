import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { startTheme } from './tema'
import './index.css'

// Aplica o tema antes de montar a interface para evitar troca visível de cores.
startTheme()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
}
