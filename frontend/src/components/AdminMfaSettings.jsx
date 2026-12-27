import { useEffect, useState } from 'react'
import { authenticatedRequest } from '../services/authApi.js'

export default function AdminMfaSettings() {
  const [status, setStatus] = useState(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadStatus() {
    const response = await authenticatedRequest('/auth/mfa/admin/status')
    setStatus(response.data)
  }

  useEffect(() => {
    let active = true
    authenticatedRequest('/auth/mfa/admin/status')
      .then(({ data }) => { if (active) setStatus(data) })
      .catch((requestError) => { if (active) setError(requestError.message || 'Unable to load MFA status.') })
    return () => { active = false }
  }, [])

  async function startEnrollment(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    setRecoveryCodes([])
    try {
      const { data } = await authenticatedRequest('/auth/mfa/admin/enroll', {
        method: 'POST',
        body: { password },
      })
      setQrCode(data.qrCodeDataUrl)
      setCode('')
      setNotice('Scan this QR code with your authenticator app, then enter its current code to confirm.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to start MFA enrollment.')
    } finally {
      setBusy(false)
      setPassword('')
    }
  }

  async function confirmEnrollment(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await authenticatedRequest('/auth/mfa/admin/confirm', {
        method: 'POST',
        body: { code },
      })
      setRecoveryCodes(data.recoveryCodes)
      setQrCode('')
      setCode('')
      await loadStatus()
      setNotice('MFA is enabled. Save these recovery codes now; they will not be shown again.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to confirm MFA enrollment.')
    } finally {
      setBusy(false)
    }
  }

  async function disableMfa(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await authenticatedRequest('/auth/mfa/admin/disable', {
        method: 'POST',
        body: { password, code },
      })
      setStatus(data)
      setRecoveryCodes([])
      setQrCode('')
      setPassword('')
      setCode('')
      setNotice('MFA has been disabled for this administrator account.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to disable MFA.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="profile-card admin-mfa-card" aria-labelledby="admin-mfa-title">
      <div>
        <h2 id="admin-mfa-title">Administrator two-factor authentication</h2>
        <p>Authenticator-app verification is optional and applies only to this administrator account.</p>
      </div>
      {error && <p className="profile-message profile-message--error" role="alert">{error}</p>}
      {notice && <p className="profile-message" role="status">{notice}</p>}
      {!status ? <p role="status">Loading MFA status…</p> : !status.available ? (
        <p>{status.enabled
          ? 'MFA is enabled, but the backend encryption key is unavailable. An administrator must restore the original key before sign-in can continue.'
          : 'Optional MFA is unavailable until the backend administrator configures its encryption key.'}</p>
      ) : status.enabled ? (
        <form className="profile-form" onSubmit={disableMfa}>
          <p>MFA is enabled. Disabling it requires your password and an authenticator or unused recovery code.</p>
          <label htmlFor="admin-mfa-disable-password">Current password</label>
          <input
            id="admin-mfa-disable-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            maxLength={128}
          />
          <label htmlFor="admin-mfa-disable-code">Authenticator or recovery code</label>
          <input
            id="admin-mfa-disable-code"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
            maxLength={64}
          />
          <button className="profile-button" type="submit" disabled={busy}>
            {busy ? 'Disabling…' : 'Disable MFA'}
          </button>
        </form>
      ) : qrCode ? (
        <form className="profile-form" onSubmit={confirmEnrollment}>
          <img className="admin-mfa-qr" src={qrCode} alt="Authenticator setup QR code" />
          <label htmlFor="admin-mfa-confirm-code">Authenticator code</label>
          <input
            id="admin-mfa-confirm-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
            maxLength={6}
          />
          <button className="profile-button" type="submit" disabled={busy}>
            {busy ? 'Verifying…' : 'Confirm and enable MFA'}
          </button>
        </form>
      ) : (
        <form className="profile-form" onSubmit={startEnrollment}>
          {status.enrollmentPending && <p>An enrollment is waiting for confirmation. Start again to display a fresh QR code.</p>}
          <label htmlFor="admin-mfa-password">Current password</label>
          <input
            id="admin-mfa-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            maxLength={128}
          />
          <button className="profile-button" type="submit" disabled={busy}>
            {busy ? 'Starting…' : 'Set up optional MFA'}
          </button>
        </form>
      )}
      {recoveryCodes.length > 0 && <div className="admin-mfa-recovery">
        <h3>Save your recovery codes</h3>
        <p>Each code works once. Store them somewhere secure; this is the only time they are displayed.</p>
        <ul>{recoveryCodes.map((recoveryCode) => <li key={recoveryCode}>{recoveryCode}</li>)}</ul>
      </div>}
    </section>
  )
}
