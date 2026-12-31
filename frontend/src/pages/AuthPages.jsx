import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import ModalDialog from '../components/ModalDialog.jsx'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { useAuth } from '../hooks/useAuth.js'
import wasteLogo from '../assets/i-WASTE-logo.svg'
import '../styles/auth.css'

function getReturnPath(location) {
  const path = location.state?.from?.pathname || location.state?.backgroundLocation?.pathname
  return typeof path === 'string' && path.startsWith('/') &&
    !['/login', '/register', '/admin/login'].includes(path)
    ? path
    : '/'
}

function overlayState(location) {
  return { backgroundLocation: location.state?.backgroundLocation || { pathname: '/' } }
}

/* Flat waste-management scene: recycling bin with items and a mini tracking map. */
function AuthArt() {
  const pin = 'M0 -22 C-12 -22 -20 -13 -20 -3 C-20 12 0 30 0 30 C0 30 20 12 20 -3 C20 -13 12 -22 0 -22Z'
  const leafLine = { fill: 'none', stroke: '#fff', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }
  return (
    <svg className="auth-art" viewBox="0 0 440 320" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="auth-map-clip">
          <rect x="7" y="7" width="110" height="142" rx="14" />
        </clipPath>
      </defs>

      {/* layered organic backgrounds */}
      <path d="M0 96 C40 38 130 44 190 74 C250 104 300 64 370 92 C420 112 440 140 440 170 L440 320 L0 320Z" fill="#c2e8b3" opacity=".55" />
      <path d="M0 196 C60 168 120 190 200 180 C290 166 370 190 440 168 L440 320 L0 320Z" fill="#5fb061" opacity=".55" />
      <circle cx="404" cy="214" r="46" fill="#fff" opacity=".1" />
      <circle cx="26" cy="116" r="30" fill="#fff" opacity=".12" />

      {/* line-art plants */}
      <g {...leafLine} opacity=".6">
        <path d="M26 320 C28 278 38 240 58 206" />
        <path d="M31 284 C8 274 6 250 20 240 C36 248 40 266 31 284Z" />
        <path d="M40 250 C62 246 74 228 68 212 C50 214 38 230 40 250Z" />
        <path d="M30 304 C48 300 58 286 54 274 C40 276 30 288 30 304Z" />
        <path d="M412 320 C410 284 400 254 382 228" />
        <path d="M408 286 C430 278 434 256 420 246 C404 254 402 272 408 286Z" />
        <path d="M398 256 C376 252 364 236 370 220 C388 222 400 238 398 256Z" />
      </g>

      {/* items on top of the bin */}
      <rect x="98" y="150" width="34" height="50" rx="8" fill="#f6d55c" />
      <rect x="98" y="164" width="34" height="8" fill="#e2b93f" />
      <g transform="rotate(-14 70 176)">
        <rect x="38" y="156" width="64" height="42" rx="5" fill="#e8f5e4" />
        <path d="M47 168h46M47 176h46M47 184h30" stroke="#8cc79a" strokeWidth="3.5" strokeLinecap="round" />
      </g>
      <ellipse cx="166" cy="192" rx="28" ry="10" fill="#1e6b40" />
      <ellipse cx="166" cy="187" rx="28" ry="10" fill="#d9efd1" />
      <ellipse cx="166" cy="187" rx="18" ry="6" fill="#9fd18f" />
      <rect x="222" y="108" width="14" height="8" rx="3" fill="#1b6b43" />
      <path d="M224 116h10v22c0 8 8 12 8 24v38h-26v-38c0-12 8-16 8-24Z" fill="#2d7a4d" />
      <path d="M222 150v30" stroke="#6fc08a" strokeWidth="3" strokeLinecap="round" opacity=".7" />

      {/* bin */}
      <path d="M76 208h188l-14 120H90Z" fill="#2f8a52" />
      <path d="M76 208h188l-3 26H79Z" fill="#226f45" />
      <rect x="64" y="188" width="212" height="20" rx="10" fill="#1e6b40" />
      <g transform="translate(170 274) scale(1.45) translate(-180 -254)" stroke="#e8f5e4" strokeWidth="6" strokeLinecap="round" fill="#e8f5e4">
        {[0, 120, 240].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 180 254)`}>
            <path d="M184 235 L196 256" fill="none" />
            <polygon points="199,262 189,256 200,250" stroke="none" />
          </g>
        ))}
      </g>

      {/* mini tracking map card */}
      <g transform="translate(298 22) rotate(6)">
        <rect y="7" width="124" height="156" rx="20" fill="#03321e" opacity=".16" />
        <rect width="124" height="156" rx="20" fill="#fff" />
        <g clipPath="url(#auth-map-clip)">
          <rect width="124" height="156" fill="#86c97b" />
          <rect x="14" y="16" width="34" height="40" rx="6" fill="#74bd6c" />
          <rect x="62" y="14" width="44" height="28" rx="6" fill="#74bd6c" />
          <rect x="62" y="76" width="46" height="34" rx="6" fill="#74bd6c" />
          <rect x="12" y="84" width="36" height="30" rx="6" fill="#74bd6c" />
          <path d="M-4 66 L130 60 M54 0 L58 160 M0 130 L130 100" stroke="#d5efc9" strokeWidth="7" fill="none" />
          {[[30, 30], [88, 24], [84, 92]].map(([x, y]) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
              <rect x="-9" y="-13" width="18" height="14" rx="4" fill="#1b6b43" />
              <polygon points="-3,1 3,1 0,6" fill="#1b6b43" />
              <circle cy="-6" r="2.6" fill="#e8f5e4" />
            </g>
          ))}
          <g transform="translate(40 106) scale(.55)" fill="#f2994a">
            <path d={pin} />
            <circle cx="0" cy="-4" r="6.5" fill="#fff" />
          </g>
          <rect x="78" y="112" width="30" height="30" rx="8" fill="#fff" />
          <rect x="84" y="119" width="18" height="3.5" rx="1.75" fill="#1e6b40" />
          <path d="M86 124h14l-1.6 13h-10.8Z" fill="#2f8a52" />
        </g>
      </g>
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg className="auth-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M3 8h9M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function AuthDecoration() {
  return (
    <svg className="auth-aside-decoration" viewBox="0 0 420 120" aria-hidden="true" focusable="false">
      {[
        [24, 60, -28, .8], [96, 36, 18, .65], [171, 66, -12, .85],
        [255, 34, 28, .72], [335, 62, -24, .8], [390, 30, 20, .58],
      ].map(([x, y, rotation, scale], index) => (
        <g key={index} transform={`translate(${x} ${y}) rotate(${rotation}) scale(${scale})`} fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
          <path d="M0 0C7-20 28-24 43-18 39 1 20 10 0 0Z" />
          <path d="M2-1 37-16" />
        </g>
      ))}
    </svg>
  )
}

function AuthShell({
  title,
  description,
  children,
  footer,
  aside,
  eyebrow = 'i-WASTE COMMUNITY PORTAL',
  modal = false,
  onClose,
  compact = false,
}) {
  const content = (
    <section className={`auth-card${compact ? ' auth-card--login' : ''}`} aria-labelledby="auth-title">
      <div className="auth-main">
        <img className="auth-brand-logo" src={wasteLogo} alt="i-WASTE" />
        <p className="auth-eyebrow">{eyebrow}</p>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
      <aside className="auth-aside">
        {!compact && <AuthDecoration />}
        <div className="auth-aside-copy">
          <h2>{aside.title}</h2>
          <p>{aside.text}</p>
          {aside.to && (
            <Link className="auth-aside-link" to={aside.to} state={aside.state}>
              {aside.label} <ArrowIcon />
            </Link>
          )}
        </div>
        {aside.guestPath && (
          <div className="auth-guest-option">
            <p className="auth-guest-prompt">Want to continue without signing in?</p>
            <Link className="auth-aside-link auth-guest-link" to={aside.guestPath}>Continue as guest <ArrowIcon /></Link>
          </div>
        )}
        <AuthArt />
      </aside>
    </section>
  )
  if (modal) {
    return <ModalDialog titleId="auth-title" onClose={onClose} className="app-modal--auth">{content}</ModalDialog>
  }
  return <><SiteNavbar /><main className="auth-page">{content}</main></>
}

function SessionNotice({ status, error }) {
  return (
    <div className="auth-session-slot">
      {status === 'loading' && <p className="auth-session-note" role="status">Checking your saved session…</p>}
      {error && <p className="auth-session-note auth-session-note--error" role="status">{error}</p>}
    </div>
  )
}

export function LoginPage({ modal = false }) {
  return <LoginForm modal={modal} />
}

function roleHome(role) {
  if (role === 'SUPER_ADMIN') return '/super-admin'
  if (role === 'ADMIN') return '/admin'
  if (role === 'GUIDE') return '/guide'
  return '/'
}

function LoginForm({ modal = false }) {
  const { login, user, status, sessionError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const modalLinkState = overlayState(location)
  const guestRequestPath = ['/pickup', '/tree', '/waterway', '/recyclables'].includes(location.state?.from?.pathname)
    ? location.state.from.pathname
    : null

  function closeModal() {
    const destination = location.state?.backgroundLocation || roleHome(user?.role)
    navigate(destination, { replace: true })
  }

  if (status === 'authenticated') return <Navigate to={roleHome(user?.role)} replace />

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const session = await login({
        email: email.trim(),
        password,
        ...(mfaRequired ? { mfaCode: mfaCode.trim() } : {}),
      })
      if (session?.mfaRequired) {
        setMfaRequired(true)
        setMfaCode('')
        return
      }
      navigate(roleHome(session.user.role) === '/' ? getReturnPath(location) : roleHome(session.user.role), { replace: true })
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  const aside = {
    title: 'New to i-WASTE? Join your community.',
    text: 'Request pickups, report issues, and sell recyclables, all in one place for Barangay Bagong Silangan.',
    guestPath: guestRequestPath,
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to your account."
      compact
      modal={modal}
      onClose={closeModal}
      aside={aside}
      footer={<>New to i-WASTE? <Link to="/register" state={modalLinkState}>Create an account</Link></>}
    >
      <SessionNotice status={status} error={sessionError} />
      {location.state?.passwordChanged && <p className="auth-session-note" role="status">Password changed. Sign in with your new password.</p>}
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              setMfaRequired(false)
              setMfaCode('')
            }}
            readOnly={mfaRequired}
            required
            maxLength={254}
          />
        </div>
        <div className="auth-field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setMfaRequired(false)
              setMfaCode('')
            }}
            readOnly={mfaRequired}
            required
            maxLength={128}
          />
        </div>
        {mfaRequired && <div className="auth-field">
          <label htmlFor="login-mfa-code">Authenticator or recovery code</label>
          <input
            id="login-mfa-code"
            name="mfaCode"
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={mfaCode}
            onChange={(event) => setMfaCode(event.target.value)}
            required
            maxLength={64}
            autoFocus
          />
          <small>Enter the current code from your authenticator app or one unused recovery code.</small>
        </div>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" className="auth-submit" disabled={submitting || status === 'loading'}>
          {submitting ? 'Signing in…' : <>{mfaRequired ? 'Verify and sign in' : 'Sign in'} <ArrowIcon /></>}
        </button>
      </form>
    </AuthShell>
  )
}

export function RegisterPage({ modal = false }) {
  const { register, user, status, sessionError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [contactNumber, setContactNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (status === 'authenticated') return <Navigate to={roleHome(user?.role)} replace />

  function closeModal() {
    navigate(location.state?.backgroundLocation || '/', { replace: true })
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const details = { fullName: fullName.trim(), contactNumber: contactNumber.trim(), email: email.trim(), password }
      const result = await register(details)
      if (result.session) {
        navigate(roleHome(result.session.user.role) === '/' ? getReturnPath(location) : roleHome(result.session.user.role), { replace: true })
      } else {
        setNotice(result.verificationRequired
          ? 'Your account was created. Complete email verification before signing in.'
          : 'Your account was created and is waiting for approval.')
      }
    } catch (registerError) {
      setError(registerError instanceof Error ? registerError.message : 'Unable to create your account.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      description="Register as a resident to keep track."
      modal={modal}
      onClose={closeModal}
      aside={{
        title: 'Be part of a cleaner Bagong Silangan.',
        text: 'One account to request pickups, report issues, and follow each request by reference number.',
      }}
      footer={<>Already registered? <Link to="/login" state={overlayState(location)}>Sign in</Link></>}
    >
      <SessionNotice status={status} error={sessionError} />
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            type="text"
            name="fullName"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            required
            minLength={2}
            maxLength={120}
          />
        </div>
        <div className="auth-row">
          <div className="auth-field">
            <label htmlFor="register-contact">Contact number</label>
            <input
              id="register-contact"
              type="tel"
              name="contactNumber"
              autoComplete="tel"
              value={contactNumber}
              onChange={(event) => setContactNumber(event.target.value)}
              required
              minLength={7}
              maxLength={24}
            />
          </div>
          <div className="auth-field">
            <label htmlFor="register-email">Email address</label>
            <input id="register-email" type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} />
          </div>
        </div>
        <div className="auth-row">
          <div className="auth-field">
            <label htmlFor="register-password">Password</label>
            <input
              id="register-password"
              type="password"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={12}
              maxLength={128}
              aria-describedby="password-requirement"
            />
          </div>
          <div className="auth-field">
            <label htmlFor="register-confirm-password">Confirm password</label>
            <input
              id="register-confirm-password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              minLength={12}
              maxLength={128}
            />
          </div>
        </div>
        <small id="password-requirement" className="auth-field-hint">Use at least 12 characters.</small>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-session-note" role="status">{notice}</p>}
        <button type="submit" className="auth-submit" disabled={submitting || status === 'loading'}>
          {submitting ? 'Creating account…' : <>Create account <ArrowIcon /></>}
        </button>
      </form>
    </AuthShell>
  )
}
