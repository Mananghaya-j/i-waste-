import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import ServicePageLayout, { FileUpload, ServiceSuccess } from '../layouts/ServicePageLayout.jsx'
import ReportTypePicker from '../components/ReportTypePicker.jsx'
import ReportsHero from '../components/ReportsHero.jsx'
import { createEnvironmentalReport } from '../services/api.js'

const EMPTY_FORM = {
  anonymous: false,
  fullName: '',
  contactNumber: '',
  email: '',
  type: '',
  location: '',
  description: '',
  photo: null,
}

const REPORTS_STYLES = `
.service-app .service-main { width: 100%; max-width: none; padding: 0 0 3.5em; }
.service-app .service-page-content { width: 100%; }
.reports-content { width: min(1120px, calc(100% - 48px)); margin: 32px auto 0; }
.environmental-report-form { padding: 1.375em; border: 1px solid #d5e6ce; border-radius: 16px; background: rgba(255, 255, 255, .94); box-shadow: 0 7px 22px rgba(39, 93, 45, .08); }
#report-form { scroll-margin-top: 24px; }
@media (max-width: 600px) { .reports-content { width: calc(100% - 24px); margin-top: 22px; } }
`

export default function EnvironmentalReportsPage() {
  const location = useLocation()
  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    anonymous: Boolean(location.state?.anonymousReport),
  }))
  const [request, setRequest] = useState(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function updateField(event) {
    const { name, value, checked, type } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!form.anonymous && !form.contactNumber.trim() && !form.email.trim()) {
      setError('Provide a phone number or email, or choose anonymous submission.')
      return
    }
    if (!form.photo) {
      setError('Add photo evidence before submitting this report.')
      return
    }

    setSubmitting(true)
    try {
      setRequest(await createEnvironmentalReport(form))
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Environmental report could not be submitted.')
    } finally {
      setSubmitting(false)
    }
  }

  function reset() {
    setForm({ ...EMPTY_FORM, anonymous: Boolean(location.state?.anonymousReport) })
    setRequest(null)
    setError('')
  }

  return (
    <ServicePageLayout hub>
      <style>{REPORTS_STYLES}</style>
      <ReportsHero />
      <div className="reports-content">
      {request ? (
        <ServiceSuccess
          request={request}
          title="Environmental report submitted"
          detail="Your report and photo evidence have been saved. An administrator will review and assign an investigator."
          onReset={reset}
        />
      ) : (
        <>
          <ReportTypePicker value={form.type} onChange={(type) => setForm((current) => ({ ...current, type }))} />
          <div id="report-form">
          {form.type ? <form className="service-form-card service-form environmental-report-form" onSubmit={submit} noValidate>
          <section className="service-form-section" aria-labelledby="environmental-type-title">
            <div className="service-section-heading">
              <span>01</span><div><h3 id="environmental-type-title">{form.type === 'MISSED_COLLECTION' ? 'Collection location and date' : 'Dumping location and details'}</h3><p>{form.type === 'MISSED_COLLECTION' ? 'Tell us which street was missed and when collection was expected.' : 'Provide the exact location and describe what happened.'}</p></div>
            </div>
            <div className="service-fields-grid">
              <label className="service-field service-field--full">
                <span>{form.type === 'MISSED_COLLECTION' ? 'Street or location' : 'Incident location'} <i>Required</i></span>
                <textarea name="location" rows={2} maxLength={300} value={form.location} onChange={updateField} required placeholder="Street, landmark, barangay" />
              </label>
              <label className="service-field service-field--full">
                <span>Description <i>Required</i></span>
                <textarea name="description" rows={4} maxLength={1500} value={form.description} onChange={updateField} required placeholder={form.type === 'MISSED_COLLECTION' ? 'Describe when collection was expected and what was missed.' : 'Describe the illegal dumping and when you noticed it.'} />
              </label>
            </div>
          </section>

          <section className="service-form-section" aria-labelledby="environmental-contact-title">
            <div className="service-section-heading">
              <span>02</span><div><h3 id="environmental-contact-title">Contact information</h3><p>Contact details are optional if you submit anonymously.</p></div>
            </div>
            <label className="service-acknowledgement">
              <input type="checkbox" name="anonymous" checked={form.anonymous} onChange={updateField} />
              <span>Submit anonymously</span>
            </label>
            {!form.anonymous && (
              <div className="service-fields-grid">
                <label className="service-field">
                  <span>Name <small>Optional</small></span>
                  <input name="fullName" autoComplete="name" maxLength={120} value={form.fullName} onChange={updateField} />
                </label>
                <label className="service-field">
                  <span>Contact number <small>Phone or email required</small></span>
                  <input name="contactNumber" type="tel" autoComplete="tel" maxLength={24} value={form.contactNumber} onChange={updateField} />
                </label>
                <label className="service-field">
                  <span>Email <small>Phone or email required</small></span>
                  <input name="email" type="email" autoComplete="email" maxLength={254} value={form.email} onChange={updateField} />
                </label>
              </div>
            )}
          </section>

          <section className="service-form-section" aria-labelledby="environmental-photo-title">
            <div className="service-section-heading">
              <span>03</span><div><h3 id="environmental-photo-title">Photo evidence</h3><p>Attach an image that helps document the concern.</p></div>
            </div>
            <FileUpload
              id="environmental-photo"
              label="Photo evidence"
              required
              value={form.photo}
              help="Add one JPG, PNG, or WebP image (up to 5 MB)."
              onChange={(photo) => {
                setForm((current) => ({ ...current, photo }))
                setError('')
              }}
            />
          </section>

          {error && <p className="service-form-error" role="alert">{error}</p>}
          <div className="service-submit-row">
            <p>A reference number is generated after the report is saved.</p>
            <button className="service-submit-button" type="submit" disabled={submitting}>{submitting ? 'Submitting report…' : 'Submit environmental report'}</button>
          </div>
          </form> : null}
          </div>
        </>
      )}
      </div>
    </ServicePageLayout>
  )
}
