import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './routes/App.jsx'
import './styles/responsive.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
if ('serviceWorker' in navigator && (window.isSecureContext || isLocalhost)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((error) => console.error('Service worker registration failed.', error))
  }, { once: true })
}


