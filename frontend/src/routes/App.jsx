import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import Home from '../pages/Home.jsx'
import PickupPage from '../pages/PickupPage.jsx'
import TreeRequestForm from '../pages/TreeRequestForm.jsx'
import WaterwayRequestForm from '../pages/WaterwayRequestForm.jsx'
import RecyclablesPage from '../pages/RecyclablesPage.jsx'
import TrackingPage from '../pages/TrackingPage.jsx'
import { AuthProvider } from '../context/AuthContext.jsx'
import { LoginPage, RegisterPage } from '../pages/AuthPages.jsx'
import AdminPortal from '../pages/AdminPortal.jsx'
import RequestTrackingPage from '../pages/RequestTrackingPage.jsx'
import EnvironmentalReportsPage from '../pages/EnvironmentalReportsPage.jsx'
import CommunityPage from '../pages/CommunityPage.jsx'
import ProfilePage from '../pages/ProfilePage.jsx'
import ServicesHubPage from '../pages/ServicesHubPage.jsx'
import PasswordChangePage from '../pages/PasswordChangePage.jsx'
import AboutPage from '../pages/AboutPage.jsx'
import MyRequestsPage from '../pages/MyRequestsPage.jsx'
import GuideTrackingPage from '../pages/GuideTrackingPage.jsx'
import { useAuth } from '../hooks/useAuth.js'

import InstallAppWidget from '../components/InstallAppWidget.jsx'
import NativeRuntime from '../components/NativeRuntime.jsx'
import AppStartupLoader from '../components/AppStartupLoader.jsx'
import '../styles/App.css'
import { isAdminResidentView } from '../utils/adminResidentView.js'

const MODAL_PATHS = new Set(['/login', '/register', '/admin/login', '/profile'])

function roleHome(role) {
  if (role === 'SUPER_ADMIN') return '/super-admin'
  if (role === 'ADMIN') return '/admin'
  if (role === 'GUIDE') return '/guide'
  return '/'
}

function ResidentAccess({ children }) {
  const { user, status: residentStatus } = useAuth()
  if (user?.role === 'GUIDE') return <Navigate to="/guide" replace />
  if (residentStatus === 'loading') return <main className="auth-route-loading" role="status">Restoring your session…</main>
  if ((user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') && !isAdminResidentView()) {
    return <Navigate to={roleHome(user.role)} replace />
  }
  return children
}

function GuideAccess({ children }) {
  const { user, status: guideStatus } = useAuth()
  if (guideStatus === 'loading') return <main className="auth-route-loading" role="status">Restoring your session…</main>
  if (user?.role !== 'GUIDE') {
    return <Navigate to={user ? roleHome(user.role) : '/login'} replace state={{ from: { pathname: '/guide' } }} />
  }
  return children
}

function AdminAccess({ children }) {
  const { user, status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <main className="auth-route-loading" role="status">Restoring your session…</main>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    return <Navigate to={roleHome(user.role)} replace />
  }
  return children
}

function AppRoutes() {
  const location = useLocation()
  const { user } = useAuth()
  if (user?.passwordChangeRequired && location.pathname !== '/password-change') {
    return <Navigate to="/password-change" replace />
  }
  const isModalPath = MODAL_PATHS.has(location.pathname)
  const backgroundLocation = location.state?.backgroundLocation
  const fallbackBackground = { pathname: roleHome(user?.role) }
  const pageLocation = isModalPath ? backgroundLocation || fallbackBackground : location

  return (
    <>
      <Routes location={pageLocation}>
        <Route path="/" element={<ResidentAccess><Home /></ResidentAccess>} />
        <Route path="/tracking" element={<ResidentAccess><TrackingPage /></ResidentAccess>} />
        <Route path="/request-tracking" element={<ResidentAccess><RequestTrackingPage /></ResidentAccess>} />
        <Route path="/my-requests" element={<ResidentAccess><MyRequestsPage /></ResidentAccess>} />
        <Route path="/pickup" element={<ResidentAccess><PickupPage /></ResidentAccess>} />
        <Route path="/services" element={<ResidentAccess><ServicesHubPage /></ResidentAccess>} />
        <Route path="/tree" element={<ResidentAccess><TreeRequestForm /></ResidentAccess>} />
        <Route path="/waterway" element={<ResidentAccess><WaterwayRequestForm /></ResidentAccess>} />
        <Route path="/tree-waterways" element={<Navigate to="/tree" replace />} />
        <Route path="/recyclables" element={<ResidentAccess><RecyclablesPage /></ResidentAccess>} />
        <Route path="/community" element={<ResidentAccess><CommunityPage /></ResidentAccess>} />
        <Route path="/reports" element={<ResidentAccess><EnvironmentalReportsPage /></ResidentAccess>} />
        <Route path="/about" element={<ResidentAccess><AboutPage /></ResidentAccess>} />
        <Route path="/password-change" element={<PasswordChangePage />} />
        <Route path="/admin" element={<AdminAccess><AdminPortal /></AdminAccess>} />
        <Route path="/admin/*" element={<AdminAccess><AdminPortal /></AdminAccess>} />
        <Route path="/super-admin" element={<AdminAccess><AdminPortal /></AdminAccess>} />
        <Route path="/super-admin/*" element={<AdminAccess><AdminPortal /></AdminAccess>} />
        <Route path="/guide" element={<GuideAccess><GuideTrackingPage /></GuideAccess>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {isModalPath && (
        <Routes location={location}>
          <Route path="/login" element={<LoginPage modal />} />
          <Route path="/register" element={<RegisterPage modal />} />
          <Route path="/admin/login" element={<LoginPage modal />} />
          <Route path="/profile" element={<ProfilePage modal />} />
        </Routes>
      )}
    </>
  )
}

function App() {
  const Router = Capacitor.isNativePlatform() ? HashRouter : BrowserRouter
  return (
    <Router>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Router>
  )
}

function AppContent() {
  const { user, status, apiStatus } = useAuth()
  const location = useLocation()
  const adminRoute = location.pathname.startsWith('/admin') || location.pathname.startsWith('/super-admin')
  const guideRoute = location.pathname.startsWith('/guide')
  const modalRoute = MODAL_PATHS.has(location.pathname)
  if (apiStatus === 'unavailable') {
    return (
      <main className="backend-maintenance" role="alert">
        <section className="backend-maintenance__card">
          <span className="backend-maintenance__brand">i-WASTE</span>
          <p className="backend-maintenance__code">503 · SERVICE UNAVAILABLE</p>
          <h1>We’ll be back soon</h1>
          <p>i-WASTE is temporarily unavailable while we reconnect to our services. Please try again in a moment.</p>
          <button type="button" onClick={() => window.location.reload()}>Try again</button>
        </section>
      </main>
    )
  }
  if (status === 'loading') return <AppStartupLoader message="Restoring your saved session…" />
  return (
    <>
      <AppRoutes />
      <NativeRuntime />
      {Capacitor.getPlatform() !== 'android' && !adminRoute && !guideRoute && !modalRoute && status !== 'loading' && !['ADMIN', 'SUPER_ADMIN'].includes(user?.role) && <InstallAppWidget />}
    </>
  )
}

export default App
