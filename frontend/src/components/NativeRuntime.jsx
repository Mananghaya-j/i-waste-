import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Network } from '@capacitor/network'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import '../styles/nativeRuntime.css'

function reportNativeError(action, error) {
  console.error(`Native ${action} failed.`, error)
}

let appReadyNotification

export default function NativeRuntime() {
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined

    let active = true
    const listeners = []

    const initialize = async () => {
      try {
        const networkListener = await Network.addListener('networkStatusChange', (status) => {
          if (active) setOffline(!status.connected)
        })
        if (active) listeners.push(networkListener)
        else await networkListener.remove()

        const networkStatus = await Network.getStatus()
        if (active) setOffline(!networkStatus.connected)
      } catch (error) {
        reportNativeError('network monitoring', error)
      }

      try {
        const backListener = await App.addListener('backButton', () => {
          if (window.history.length > 1) {
            window.history.back()
          } else {
            App.exitApp().catch((error) => reportNativeError('app exit', error))
          }
        })
        if (active) listeners.push(backListener)
        else await backListener.remove()
      } catch (error) {
        reportNativeError('back-button handling', error)
      }

      try {
        const isAndroid = Capacitor.getPlatform() === 'android'
        await StatusBar.setStyle({ style: isAndroid ? Style.Dark : Style.Light })
        if (isAndroid) {
          await StatusBar.setBackgroundColor({ color: '#032c1d' })
        }
      } catch (error) {
        reportNativeError('status bar configuration', error)
      }

      try {
        if (!appReadyNotification) {
          appReadyNotification = CapacitorUpdater.notifyAppReady()
        }
        await appReadyNotification
      } catch (error) {
        reportNativeError('OTA update readiness', error)
      }

      try {
        await SplashScreen.hide()
      } catch (error) {
        reportNativeError('splash screen dismissal', error)
      }
    }

    initialize().catch((error) => reportNativeError('startup', error))

    return () => {
      active = false
      listeners.forEach((listener) => {
        listener.remove().catch((error) => reportNativeError('listener cleanup', error))
      })
    }
  }, [])

  if (!Capacitor.isNativePlatform() || !offline) return null

  return (
    <div className="native-offline-banner" role="status" aria-live="polite">
      You’re offline. Some i-WASTE services may be unavailable.
    </div>
  )
}
