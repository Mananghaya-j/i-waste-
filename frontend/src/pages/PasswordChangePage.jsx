import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { authenticatedRequest } from '../services/authApi.js'
import wasteLogo from '../assets/i-WASTE-logo.svg'
import '../styles/auth.css'

function roleHome(role) {
  if (role === 'SUPER_ADMIN') return '/super-admin'
  if (role === 'ADMIN') return '/admin'
  return '/'
}

function PasswordChangePage() {
  const { user, status, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  if (status === 'loading') return <main className="auth-route-loading" role="status">Checking your account…</main>
  if (!user) return <Navigate to="/login" replace />
  if (!user.passwordChangeRequired) return <Navigate to={roleHome(user.role)} replace />

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const currentPassword = form.get('currentPassword')
    const newPassword = form.get('newPassword')
    setError('')
    if (newPassword !== form.get('confirmPassword')) {
      setError('The new passwords do not match.')
      return
    }

    setSaving(true)
    try {
      await authenticatedRequest('/auth/password/change', {
        method: 'POST',
        body: { currentPassword, newPassword },
      })
    } catch (requestError) {
      setError(requestError.message || 'Password could not be changed.')
      setSaving(false)
      return
    }

    try {
      await logout()
    } catch (logoutError) {
      setError(logoutError.message || 'Password changed. Sign in again to continue.')
    }
    navigate('/login', { replace: true, state: { passwordChanged: true } })
  }

  return (
    <>
      <SiteNavbar />
      <main className="auth-page">
        <section className="auth-card password-change-card" aria-labelledby="password-change-title">
          <div className="auth-main">
            <img className="auth-brand-logo" src={wasteLogo} alt="i-WASTE" />
            <p className="auth-eyebrow">ACCOUNT SECURITY</p>
            <h1 id="password-change-title">Set a new password</h1>
            <p className="auth-description">
              A Super Admin provided a temporary password for {user.fullName}. Change it now to continue.
            </p>
            <form className="auth-form" onSubmit={submit}>
              <label className="auth-field">Temporary password
                <input name="currentPassword" type="password" autoComplete="current-password" required />
              </label>
              <label className="auth-field">New password
                <input name="newPassword" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
              </label>
              <label className="auth-field">Confirm new password
                <input name="confirmPassword" type="password" minLength="12" maxLength="128" autoComplete="new-password" required />
              </label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="auth-submit" disabled={saving}>{saving ? 'Updating…' : 'Change password'}</button>
            </form>
          </div>
        </section>
      </main>
    </>
  )
}

export default PasswordChangePage
