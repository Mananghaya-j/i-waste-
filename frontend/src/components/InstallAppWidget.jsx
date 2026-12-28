import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import '../styles/installAppWidget.css'

function getPublicAppUrl() {
  const configuredUrl = import.meta.env.PROD ? '' : import.meta.env.VITE_PUBLIC_URL?.trim()
  const url = new URL(configuredUrl || window.location.origin)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Set VITE_PUBLIC_URL to a valid public HTTP or HTTPS URL.')
  }
  return new URL('/', url).href
}

function getDownloadUrl() {
  const configuredUrl = import.meta.env.VITE_APP_DOWNLOAD_URL?.trim() ||
    (import.meta.env.PROD ? 'https://i-waste.org/downloads/i-WASTE.apk' : '')
  if (!configuredUrl) return { url: '', error: '' }
  try {
    const publicOrigin = import.meta.env.PROD
      ? window.location.origin
      : import.meta.env.VITE_PUBLIC_URL || window.location.origin
    const url = new URL(configuredUrl, publicOrigin)
    const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && url.hostname === window.location.hostname
    if (url.protocol !== 'https:' && !(isLocalhost && url.protocol === 'http:')) {
      return { url: '', error: 'APK download links must use HTTPS. HTTP is allowed only on localhost for testing.' }
    }
    if (!url.pathname.toLowerCase().endsWith('.apk') || url.username || url.password) {
      return { url: '', error: 'VITE_APP_DOWNLOAD_URL must be a direct .apk URL without embedded credentials.' }
    }
    return { url: url.href, error: '' }
  } catch {
    return { url: '', error: 'VITE_APP_DOWNLOAD_URL must be a valid direct .apk URL.' }
  }
}

export default function InstallAppWidget() {
  const [open, setOpen] = useState(false)
  const [installPrompt, setInstallPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  )
  const [qrCode, setQrCode] = useState('')
  const [apkQrCode, setApkQrCode] = useState('')
  const [error, setError] = useState('')
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const { url: downloadUrl, error: downloadError } = getDownloadUrl()
  const publicUrl = useMemo(() => {
    try {
      return { url: getPublicAppUrl(), error: '' }
    } catch (urlError) {
      return { url: '', error: urlError instanceof Error ? urlError.message : 'Could not generate the QR code.' }
    }
  }, [])
  const downloadQrUrl = import.meta.env.PROD
    ? 'https://i-waste.org/downloads/i-WASTE.apk'
    : downloadUrl || new URL('/downloads/i-WASTE.apk', publicUrl.url || window.location.origin).href

  useEffect(() => {
    function handleInstallPrompt(event) {
      event.preventDefault()
      setInstallPrompt(event)
    }

    function handleInstalled() {
      setIsInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  useEffect(() => {
    if (!open || publicUrl.error) return
    let active = true
    QRCode.toDataURL(publicUrl.url, { width: 220, margin: 1, errorCorrectionLevel: 'M' })
      .then((dataUrl) => {
        if (active) setQrCode(dataUrl)
      })
      .catch((qrError) => {
        if (active) setError(qrError instanceof Error ? qrError.message : 'Could not generate the QR code.')
      })
    return () => { active = false }
  }, [open, publicUrl])

  useEffect(() => {
    if (!open || !downloadUrl) return
    let active = true
    QRCode.toDataURL(downloadQrUrl, { width: 220, margin: 1, errorCorrectionLevel: 'M' })
      .then((dataUrl) => {
        if (active) setApkQrCode(dataUrl)
      })
      .catch((qrError) => {
        if (active) setError(qrError instanceof Error ? qrError.message : 'Could not generate the APK QR code.')
      })
    return () => { active = false }
  }, [open, downloadUrl, downloadQrUrl])

  async function installApp() {
    if (!installPrompt) return
    setError('')
    try {
      await installPrompt.prompt()
      await installPrompt.userChoice
      setInstallPrompt(null)
    } catch (installError) {
      setError(installError instanceof Error ? installError.message : 'The app could not be installed.')
    }
  }

  return (
    <aside className="pwa-widget" aria-label="Install i-WASTE">
      {open && (
        <section id="pwa-install-panel" className="pwa-panel" aria-labelledby="pwa-title">
          <div className="pwa-panel-heading">
            <div>
              <p>TAKE IT WITH YOU</p>
              <h2 id="pwa-title">Install i-WASTE</h2>
            </div>
            <button type="button" className="pwa-close" aria-label="Close install panel" onClick={() => setOpen(false)}>×</button>
          </div>

          {isInstalled ? (
            <p className="pwa-installed" role="status">i-WASTE is installed on this device.</p>
          ) : installPrompt ? (
            <button type="button" className="pwa-install-button" onClick={installApp}>Install app</button>
          ) : (
            <div className="pwa-instructions">
              <strong>{isIos ? 'Add to your Home Screen' : 'Install from your browser menu'}</strong>
              <p>
                {isIos
                  ? 'In Safari, tap Share, then choose “Add to Home Screen”.'
                  : 'Open your browser menu and choose “Install app” or “Add to Home screen” when available.'}
              </p>
            </div>
          )}

          <div className="pwa-qr-list">
            <div className="pwa-qr">
              <strong>Scan to open i-WASTE</strong>
              {qrCode
                ? <img src={qrCode} alt="QR code to open the i-WASTE website" width="180" height="180" />
                : !error && <span className="pwa-qr-loading" role="status">Preparing QR code…</span>}
              <small>{publicUrl.url || window.location.origin}</small>
            </div>
            {downloadUrl && (
              <div className="pwa-qr pwa-qr--apk">
                <strong>Scan to download the Android APK</strong>
                {apkQrCode
                  ? <img src={apkQrCode} alt="QR code to download the i-WASTE Android APK" width="180" height="180" />
                  : <span className="pwa-qr-loading" role="status">Preparing APK QR code…</span>}
                <small>Opens the direct APK download</small>
              </div>
            )}
          </div>

          {downloadUrl && (
            <a
              className="pwa-download-link"
              href={downloadUrl}
              download={new URL(downloadUrl).origin === window.location.origin ? 'i-WASTE.apk' : undefined}
            >
              Download Android APK
            </a>
          )}
          {!downloadUrl && !downloadError && (
            <p className="pwa-download-unavailable">Android APK download isn’t configured yet.</p>
          )}
          {(error || publicUrl.error || downloadError) && <p className="pwa-error" role="alert">{error || publicUrl.error || downloadError}</p>}
        </section>
      )}
      <button
        type="button"
        className="pwa-toggle"
        aria-expanded={open}
        aria-controls="pwa-install-panel"
        aria-label={open ? 'Close install options' : 'Install i-WASTE app'}
        onClick={() => {
          setError('')
          setOpen((current) => !current)
        }}
      >
        <span aria-hidden="true">↓</span>{open ? 'Close' : 'Install app'}
      </button>
    </aside>
  )
}
