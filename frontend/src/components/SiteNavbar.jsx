import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { authenticatedDownload } from '../services/authApi.js'
import { useAuth } from '../hooks/useAuth.js'
import { enterAdminView } from '../utils/adminResidentView.js'
import ModalDialog from './ModalDialog.jsx'
import brandLogo from '../assets/i-WASTE-logo.svg'
import brandLogoWhite from '../assets/i-WASTE-logo-white.svg'
import '../styles/authNav.css'
import '../styles/header.css'

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Tracking', to: '/tracking' },
  { label: 'Services', to: '/services' },
  { label: 'Complaints', to: '/reports' },
  { label: 'Community', to: '/community' },
  { label: 'About', to: '/about' },
]

function HeaderTools() {
  return (
    <div className="header-tools">

    </div>
  )
}

function AuthActions({ backgroundLocation, logoutError }) {
  const { user, status } = useAuth()
  const userId = user?.id
  const profilePhotoAvailable = user?.profilePhotoAvailable
  const profilePhotoVersion = user?.profilePhotoVersion
  const [photo, setPhoto] = useState(null)
  const [photoError, setPhotoError] = useState(null)

  useEffect(() => {
    if (status !== 'authenticated' || !userId || !profilePhotoAvailable) return undefined
    let active = true
    let createdUrl = ''
    authenticatedDownload('/auth/profile/photo')
      .then((file) => {
        if (!active) return
        createdUrl = URL.createObjectURL(file)
        setPhoto({ userId, url: createdUrl })
      })
      .catch((error) => {
        if (active) setPhotoError({ userId, message: error.message || 'Profile picture could not be loaded.' })
      })
    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [profilePhotoAvailable, profilePhotoVersion, status, userId])

  if (status === 'loading') return <span className="auth-nav-loading" aria-label="Restoring session" />

  return (
    <div className="auth-nav">
      {status === 'authenticated' ? (
        <Link
          className="auth-nav-profile"
          to="/profile"
          state={{ backgroundLocation }}
          title={`${user.fullName} · Profile`}
          aria-label={`Open ${user.fullName}'s profile`}
        >
          <span className="auth-nav-avatar" aria-hidden="true">
            {photo?.userId === user.id
              ? <img src={photo.url} alt="" />
              : user.fullName?.trim().charAt(0).toUpperCase()}
          </span>
          <span>Profile</span>
          <svg className="auth-nav-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </Link>
      ) : (
        <Link className="auth-nav-register" to="/login" state={{ backgroundLocation }}>Sign in or Join</Link>
      )}
      {logoutError && <span className="auth-nav-error" role="status">{logoutError}</span>}
      {photoError && photoError.userId === user?.id && <span className="auth-nav-error" role="status">{photoError.message}</span>}
    </div>
  )
}

export default function SiteNavbar({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { pathname } = location
  const backgroundLocation = location.state?.backgroundLocation || location
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [complaintPromptOpen, setComplaintPromptOpen] = useState(false)
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24)

  useEffect(() => {
    function updateScrollState() {
      setScrolled(window.scrollY > 24)
    }

    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])

  return (
    <header className={`site-header${scrolled ? ' site-header--scrolled' : ''}`}>
      <div className="header-brand">
        <Link className="brand-lockup" to="/" aria-label="i-WASTE home">
          <img className="brand-image" src={scrolled ? brandLogoWhite : brandLogo} alt="i-WASTE — Integrated Waste Access System, Tracking and Education" />
        </Link>
      </div>
      <button
        className="main-nav-toggle"
        type="button"
        aria-expanded={navigationOpen}
        aria-controls="main-navigation"
        onClick={() => setNavigationOpen((open) => !open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {navigationOpen
            ? <path d="m6 6 12 12M18 6 6 18" />
            : <path d="M4 6h16M4 12h16M4 18h16" />}
        </svg>
        <span>{navigationOpen ? 'Close menu' : 'Menu'}</span>
      </button>
      <nav id="main-navigation" className={`main-nav${navigationOpen ? ' is-open' : ''}`} aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => {
              const onServicePage = item.label === 'Services' && ['/services', '/pickup', '/tree', '/waterway', '/tree-waterways', '/recyclables'].includes(pathname)
              return `nav-link${isActive || onServicePage ? ' nav-link--active' : ''}`
            }}
            onClick={(event) => {
              setNavigationOpen(false)
              if (item.to === '/reports' && !user) {
                event.preventDefault()
                setComplaintPromptOpen(true)
              }
            }}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="site-header-actions">
        {children || <HeaderTools />}
        {['ADMIN', 'SUPER_ADMIN'].includes(user?.role) && (
          <Link
            className="site-admin-view-switch"
            to={user.role === 'SUPER_ADMIN' ? '/super-admin' : '/admin'}
            onClick={enterAdminView}
            aria-label="Return to admin panel"
            title="Return to admin panel"
          >
            Admin panel
          </Link>
        )}
        <AuthActions backgroundLocation={backgroundLocation} logoutError={location.state?.logoutError} />
      </div>
      {complaintPromptOpen && (
        <ModalDialog
          className="app-modal--service-warning"
          titleId="complaint-access-title"
          descriptionId="complaint-access-description"
          onClose={() => setComplaintPromptOpen(false)}
        >
          <div className="service-warning-content">
            <p className="service-overline">COMPLAINTS</p>
            <h2 id="complaint-access-title">How would you like to continue?</h2>
            <p id="complaint-access-description">
              Sign in to submit a complaint, or continue as a guest and send it anonymously.
            </p>
            <div className="service-warning-actions">
              <button
                type="button"
                className="service-secondary-button"
                onClick={() => {
                  setComplaintPromptOpen(false)
                  navigate('/reports', { state: { anonymousReport: true } })
                }}
              >
                Continue as guest
              </button>
              <button
                type="button"
                className="service-submit-button"
                onClick={() => {
                  setComplaintPromptOpen(false)
                  navigate('/login', {
                    state: { backgroundLocation: location, from: { pathname: '/reports' } },
                  })
                }}
              >
                Sign in
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </header>
  )
}
