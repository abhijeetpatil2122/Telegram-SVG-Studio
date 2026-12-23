import React from 'react'
import '@fontsource-variable/inter/wght.css'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { initializeTelegram } from './lib/telegram'

initializeTelegram()

/** Never show a blank screen: any render crash gets a reload button. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error('StickerForge render failed', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="error-boundary">
        <div>
          <h1>StickerForge</h1>
          <p>Something went wrong loading the app.</p>
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>
      </main>
    )
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>,
)
