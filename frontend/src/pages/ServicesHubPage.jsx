import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import ServicePageLayout from '../layouts/ServicePageLayout.jsx'
import { useAuth } from '../hooks/useAuth.js'
import managementLogo from '../assets/managementLogo.jpg'

const SERVICES = [
  {
    id: 'pickup',
    to: '/pickup',
    icon: 'truck',
    title: 'Waste & cooking oil pickup',
    description: 'Book a truck for household waste, bulky special waste, or used cooking oil.',
    tags: ['Household waste', 'Special waste', 'Cooking oil'],
    needs: 'Contact number, address, photo',
  },
  {
    id: 'tree',
    to: '/tree',
    icon: 'tree',
    title: 'Tree cutting & pruning',
    description: 'Ask for a tree on your land to be trimmed or removed, or report a hazardous tree.',
    tags: ['Pruning', 'Cutting', 'Hazard report'],
    needs: 'Location and photo',
  },
  {
    id: 'waterway',
    to: '/waterway',
    icon: 'drop',
    title: 'Canal & waterway cleaning',
    description: 'Report a clogged or dirty public canal, drainage, or waterway so it can be cleared.',
    tags: ['Public canals', 'Drainage', 'Clogging'],
    needs: 'Public location, description, photo',
  },
  {
    id: 'recyclables',
    to: '/recyclables',
    icon: 'recycle',
    title: 'Sell recyclable materials',
    description: 'Sell sorted recyclables, get an indicative estimate, and choose pickup or drop-off.',
    tags: ['Plastic', 'Paper & cardboard', 'Metal & glass'],
    needs: 'Material type, photos, pickup address',
  },
]

const STEPS = [
  { title: 'Choose a service', text: 'Pick the request that matches what you need.' },
  { title: 'Fill in the form', text: 'Add your contact details, location, and a clear photo.' },
  { title: 'Submit your request', text: 'Send the form and save the reference number you receive.' },
]

function ServiceIcon({ name, size = 30 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  if (name === 'truck') return <svg {...props}><path d="M2 6h12v11H2zM14 10h4l4 4v3h-8" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></svg>
  if (name === 'tree') return <svg {...props}><path d="M12 22v-6" /><path d="M12 16c-4 0-7-2.6-7-6 0-2 1.2-3.5 2.8-4.3C8.3 3.6 10 2 12 2s3.7 1.6 4.2 3.7C17.8 6.5 19 8 19 10c0 3.4-3 6-7 6Z" /></svg>
  if (name === 'drop') return <svg {...props}><path d="M12 3s6 6.2 6 10.5A6 6 0 0 1 6 13.5C6 9.2 12 3 12 3Z" /><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" /></svg>
  if (name === 'recycle') return <svg {...props}><path d="M20 12a8 8 0 0 0-14-5.3L4 9M4 4v5h5" /><path d="M4 12a8 8 0 0 0 14 5.3L20 15M20 20v-5h-5" /></svg>
  return <svg {...props}><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
}

const HUB_STYLES = `
.service-app .service-main { width: 100%; max-width: none; padding: 0 0 2.25em; }
.service-app .service-page-content { width: 100%; }
.sv-hero {
  position: relative;
  width: 100%;
  min-height: 340px;
  display: flex;
  align-items: center;
  overflow: hidden;
  background: linear-gradient(135deg, #a9d79a 0%, #7cc072 55%, #5fae62 100%);
  color: #0b3d24;
}
.sv-hero-art { position: absolute; inset: 0; width: 100%; height: 100%; }
.sv-hero-inner {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 3.5em 1.5em;
  box-sizing: border-box;
}
.sv-hero h1 { margin: 0 0 14px; max-width: 520px; font-size: clamp(2rem, 5vw, 3.5rem); line-height: 1.08; font-weight: 800; }
.sv-hero p { margin: 0; max-width: 480px; font-size: clamp(1rem, 2vw, 1.25rem); line-height: 1.4; font-weight: 500; color: #124a2d; }
.sv-hero-cta { display: inline-flex; align-items: center; margin-top: 24px; min-height: 48px; padding: 0 1.75em; border-radius: 999px; background: #111; color: #fff; font-weight: 600; text-decoration: none; }
.sv-hero-cta:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.sv-process { max-width: 1120px; margin: 36px auto 44px; }
.sv-process-heading { margin-bottom: 16px; }
.sv-process-heading h2 { margin: 0; color: #398043; font-size: 0.75rem; font-weight: 700; letter-spacing: .12em; }
.sv-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none; }
.sv-step { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 22px 20px; border: 1px solid #dce8e0; border-radius: 18px; background: #fff; text-align: center; }
.sv-step-num { display: grid; flex: none; place-items: center; width: 48px; height: 48px; border: 5px solid #e0f1e6; border-radius: 50%; background: #0f5a3c; color: #fff; font-size: 1.0625rem; font-weight: 700; }
.sv-step strong, .sv-track-copy h3 { display: block; margin: 0 0 4px; color: #10281c; font-size: 1.0625rem; }
.sv-step-text { color: #4f6157; font-size: 0.875rem; line-height: 1.5; }
.sv-track { display: flex; max-width: 1120px; margin: 0 auto 36px; flex-direction: row; align-items: center; justify-content: space-between; gap: 24px; padding: 22px 24px; border: 1px solid #b7dcc0; border-radius: 18px; background: linear-gradient(135deg, #f1f9ee, #e3f3e8); text-align: left; }
.sv-track-copy { display: flex; align-items: center; gap: 14px; }
.sv-track-icon { display: grid; width: 48px; height: 48px; flex: none; place-items: center; border-radius: 14px; color: #0f5a3c; background: #e0f1e6; }
.sv-track-copy p { margin: 0 0 4px; color: #398043; font-size: .625rem; font-weight: 700; letter-spacing: .1em; }
.sv-track-copy h2 { display: block; margin: 0 0 4px; color: #10281c; font-size: 1.25rem; }
.sv-track-copy div > span { color: #4f6157; font-size: .8125rem; }
.sv-track-form { display: flex; width: min(480px, 50%); gap: 8px; }
.sv-track-form input { min-width: 0; flex: 1; min-height: 46px; padding: 0 14px; border: 1px solid #b7d3bd; border-radius: 12px; color: #10281c; background: #fff; font: inherit; font-size: 1rem; }
.sv-track-form input:focus { border-color: #38884a; outline: 2px solid rgba(56, 136, 74, .25); }
.sv-track-form button { display: inline-flex; flex: none; min-height: 46px; align-items: center; justify-content: center; gap: 8px; padding: 0 20px; border: 0; border-radius: 12px; color: #fff; background: #0f5a3c; font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
.sv-track-form button:hover { background: #0b4930; }
.sv-track-form button:focus-visible { outline: 3px solid #1f9d63; outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.sv-request-list { max-width: 1120px; margin: 0 auto 36px; scroll-margin-top: 96px; }
.sv-request-heading { display: flex; align-items: end; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.sv-request-heading h2 { margin: 0; color: #10281c; font-size: clamp(1.375rem, 3vw, 1.875rem); line-height: 1.2; }
.sv-request-heading > span { color: #4f6157; font-size: 0.875rem; }
.sv-hub-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.sv-card { display: flex; flex-direction: column; gap: 14px; padding: 1.75em; border: 1px solid #dce8e0; border-radius: 20px; background: #fff; color: #10281c; text-decoration: none; transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.sv-card:hover { border-color: #83bd78; box-shadow: 0 10px 24px rgba(15, 90, 60, .12); transform: translateY(-2px); }
.sv-card:focus-visible { outline: 3px solid #1f9d63; outline-offset: 2px; }
.sv-card-icon { display: grid; place-items: center; width: 32px; height: 36px; color: #38a94f; }
.sv-card h2 { margin: 0 0 6px; font-size: 1.375rem; line-height: 1.25; }
.sv-card p { margin: 0; color: #4f6157; font-size: 0.9375rem; line-height: 1.5; }
.sv-tags { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.sv-tags li { padding: 0.3125em 0.75em; border-radius: 999px; background: #e0f1e6; color: #0f5a3c; font-size: 0.8125rem; font-weight: 600; }
.sv-card-foot { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-top: 4px; padding-top: 1.25em; border-top: 1px solid #dce8e0; }
.sv-card-needs { color: #4f6157; font-size: 0.875rem; line-height: 1.4; }
.sv-card-needs b { color: #10281c; }
.sv-card-go { display: inline-flex; flex: none; align-items: center; gap: 8px; min-height: 48px; padding: 0 1.5em; border-radius: 999px; background: #0f5a3c; color: #fff; font-size: 1rem; font-weight: 600; }
@media (max-width: 860px) { .sv-hub-grid { grid-template-columns: 1fr; } }
@media (max-width: 820px) { .sv-hero-art { opacity: .55; } .sv-hero-inner { padding: 2.5em 1em; } }
@media (max-width: 1180px) { .sv-process, .sv-track, .sv-request-list { margin-inline: 16px; } }
@media (max-width: 760px) {
  .sv-steps { grid-template-columns: 1fr; }
  .sv-step { flex-direction: row; align-items: flex-start; text-align: left; }
  .sv-track { flex-direction: column; align-items: stretch; gap: 16px; padding: 18px; }
  .sv-track-form { width: 100%; }
}
@media (max-width: 600px) {
  .sv-track-form { flex-direction: column; }
  .sv-track-form input { flex: none; }
  .sv-request-heading { align-items: flex-start; flex-direction: column; }
  .sv-card-foot { flex-direction: column; align-items: stretch; }
  .sv-card-go { justify-content: center; }
}
`

function HeroArt() {
  const pin = (x, y) => (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0c-9-12-12-16-12-22a12 12 0 1 1 24 0c0 6-3 10-12 22Z" fill="#2f7d46" />
      <circle cy="-22" r="4.5" fill="#bfe5b0" />
    </g>
  )

  return (
    <svg className="sv-hero-art" viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <path d="M520 360C560 250 700 230 800 270s130 80 120 90Z" fill="#6fb667" opacity=".55" />
      <path d="M940 0c-60 70-30 150 40 180s150 20 220-30V0Z" fill="#5aa85d" opacity=".5" />
      <g transform="translate(900 40)">
        <rect width="300" height="320" fill="#74bb6c" opacity=".6" />
        <g fill="#8fcb82" opacity=".9">
          <rect x="14" y="14" width="80" height="70" rx="10" />
          <rect x="110" y="14" width="70" height="110" rx="10" />
          <rect x="196" y="14" width="90" height="60" rx="10" />
          <rect x="14" y="100" width="80" height="90" rx="10" />
          <rect x="196" y="90" width="90" height="100" rx="10" />
          <rect x="14" y="206" width="110" height="100" rx="10" />
          <rect x="140" y="140" width="40" height="166" rx="10" />
          <rect x="196" y="206" width="90" height="100" rx="10" />
        </g>
        <image href={managementLogo} x="211" y="216" width="60" height="60" preserveAspectRatio="xMidYMid meet" style={{ mixBlendMode: 'multiply' }} />
        {pin(60, 70)}{pin(150, 120)}{pin(250, 60)}{pin(225, 175)}{pin(70, 250)}
        <circle cx="150" cy="215" r="6" fill="#f2994a" />
      </g>
      <g transform="translate(560 120)">
        <path d="M0 60h250l-24 170a14 14 0 0 1-14 12H38a14 14 0 0 1-14-12Z" fill="#3a9b57" />
        <path d="M0 60h250l-8 56H8Z" fill="#2f8a4c" />
        <rect x="-10" y="42" width="270" height="22" rx="10" fill="#1f6b3a" />
        <g transform="translate(125 160) scale(1.7)" stroke="#e8f6df" strokeWidth="6" strokeLinecap="round" fill="none">
          {[0, 120, 240].map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <path d="M-22 12 L-9 -10" />
              <polygon points="-5,-17 -5.2,-6.8 -13.8,-11.8" fill="#e8f6df" strokeWidth="2" />
            </g>
          ))}
        </g>
        <g transform="translate(20 -30)">
          <rect width="34" height="48" rx="8" fill="#f4d35e" />
          <rect y="12" width="34" height="8" fill="#e0b93a" />
        </g>
        <g transform="translate(150 -60)">
          <path d="M12 0h14v22c10 8 14 20 14 34v38H0V56c0-14 4-26 12-34Z" fill="#2f7d46" />
          <rect x="10" y="-6" width="18" height="10" rx="3" fill="#1f6b3a" />
        </g>
        <g transform="translate(75 -8) rotate(-12)">
          <rect width="70" height="46" rx="4" fill="#eaf5dc" />
          <path d="M8 12h54M8 22h54M8 32h34" stroke="#8cc57f" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
      <g fill="none" stroke="#3f8f4f" strokeWidth="2" strokeLinecap="round" opacity=".55">
        <path d="M470 330c-10-60 10-110 50-140 20 60 5 120-50 140Z" />
        <path d="M470 330c15-45 30-80 50-140" />
        <path d="M850 340c10-50-5-90-40-115-18 50-10 95 40 115Z" />
        <path d="M850 340c-10-35-22-68-40-115" />
        <path d="M380 340c-5-35 5-65 30-85 12 40 2 75-30 85Z" />
      </g>
    </svg>
  )
}

export default function ServicesHubPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const [reference, setReference] = useState('')

  function openTracking(event) {
    event.preventDefault()
    const value = reference.trim()
    if (value) navigate(`/request-tracking?reference=${encodeURIComponent(value)}`)
  }

  return (
    <ServicePageLayout hub>
      <style>{HUB_STYLES}</style>
      <section className="sv-hero" aria-labelledby="sv-hero-title">
        <HeroArt />
        <div className="sv-hero-inner">
          <h1 id="sv-hero-title">Waste management, made simple.</h1>
          <p>Request pickups, report issues, and sell recyclables, all in one place for Barangay Bagong Silangan.</p>
          <a className="sv-hero-cta" href="#sv-services">Get started</a>
        </div>
      </section>

      <section className="sv-process" aria-labelledby="sv-process-title">
        <div className="sv-process-heading"><h2 id="sv-process-title">HOW IT WORKS</h2></div>
        <ol className="sv-steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="sv-step">
              <span className="sv-step-num" aria-hidden="true">{index + 1}</span>
              <div><strong>{step.title}</strong><span className="sv-step-text">{step.text}</span></div>
            </li>
          ))}
        </ol>
      </section>

      <section className="sv-track" aria-labelledby="sv-track-title">
        <div className="sv-track-copy">
          <span className="sv-track-icon" aria-hidden="true"><ServiceIcon name="form" size={24} /></span>
          <div><p>ALREADY SUBMITTED?</p><h2 id="sv-track-title">Track your request</h2><span>Enter your reference number to check its status.</span></div>
        </div>
        <form className="sv-track-form" onSubmit={openTracking}>
          <label className="sr-only" htmlFor="service-tracking-reference">Request reference number</label>
          <input id="service-tracking-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="e.g. IW-PU-000001" minLength={8} maxLength={32} autoComplete="off" required />
          <button type="submit">Check status <ServiceIcon name="arrow" size={16} /></button>
        </form>
      </section>

      <section id="sv-services" className="sv-request-list" aria-labelledby="sv-services-title">
        <div className="sv-request-heading">
          <div><h2 id="sv-services-title">What do you need help with?</h2></div>
          <span>Choose a service to get started</span>
        </div>
        <div className="sv-hub-grid">
          {SERVICES.map((service) => (
            <Link
              key={service.id}
              to={service.to}
              className="sv-card"
              aria-label={`${service.title}. ${service.description}`}
              onClick={(event) => {
                if (user) return
                event.preventDefault()
                navigate('/login', {
                  state: {
                    backgroundLocation: location,
                    from: { pathname: service.to },
                  },
                })
              }}
            >
              <span className="sv-card-icon"><ServiceIcon name={service.icon} /></span>
              <div>
                <h2>{service.title}</h2>
                <p>{service.description}</p>
              </div>
              <ul className="sv-tags" aria-label="Includes">
                {service.tags.map((tag) => <li key={tag}>{tag}</li>)}
              </ul>
              <div className="sv-card-foot">
                <span className="sv-card-needs">Needs: {service.needs}</span>
                <span className="sv-card-go">Start request <ServiceIcon name="arrow" size={16} /></span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </ServicePageLayout>
  )
}
