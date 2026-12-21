import React from 'react'
import '@fontsource-variable/inter/wght.css'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { initializeTelegram } from './lib/telegram'

initializeTelegram()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
)
