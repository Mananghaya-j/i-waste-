import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import './styles/index.css'
import App from './routes/App.jsx'
import './styles/responsive.css'

const isNativeApp = Capacitor.isNativePlatform()
document.documentElement.classList.toggle('native-app', isNativeApp)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
if (!isNativeApp && 'serviceWorker' in navigator && (window.isSecureContext || isLocalhost)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((error) => console.error('Service worker registration failed.', error))
  }, { once: true })
}


