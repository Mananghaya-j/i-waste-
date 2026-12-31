import SiteNavbar from '../components/SiteNavbar.jsx'
import seal from '../assets/barangayLogo.png'
import swmLogo from '../assets/managementLogo.jpg'
import art from '../assets/about-art.svg'
import '../styles/about.css'

const COMMITTEE = [
  ['Chair', 'Punong Barangay', 'Hon. Wilfredo L. Cara'],
  ['Co-Chair', '', 'Kgd. Gerry Toledo'],
  ['Staff Head', '', 'Mr. Ferdinand Garcia'],
]

const COUNCIL = ['Fed Marcelo', 'Edith Ocampo', 'Franz Quijano', 'Winsell B. Cordora', 'Jun Quizon', 'Pat Suarez', 'Gerry Toledo']

const STAFF = [
  ['SK Chairperson', 'Pia Odo'],
  ['Secretary', 'Beberly C. Galang'],
  ['Treasurer', 'Richard Orines'],
  ['Executive Officer (Brgy. EO)', 'Eduardo Cuaresma'],
  ['Admin', 'Lheng Nalangan'],
]

const HOTLINES = [
  ['MPCO Office (Barangay)', [['0908-490-1819', '+639084901819']]],
  ['OCV Office (Barangay)', [['0936-749-2602', '+639367492602']]],
  ['Bureau of Fire Protection', [['0994-545-0417', '+639945450417']]],
  ['BDRRM (Barangay)', [['0951-515-7591', '+639515157591'], ['8-856-5647', '+63288565647']]],
]

function PersonIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="15" r="9" />
      <path d="M7 43c0-10 7-16 17-16s17 6 17 16" />
    </svg>
  )
}

function SectionIcon({ name }) {
  const paths = {
    leaf: <path d="M6 20C6 10 14 4 25 4c0 12-6 20-16 20m1-1 12-12" />,
    people: <><circle cx="10" cy="9" r="4" /><circle cx="22" cy="8" r="5" /><path d="M2 23c0-5 3-8 8-8 2 0 4 1 5 2m-5 6c0-6 4-10 12-10s10 4 10 10" /></>,
    phone: <path d="M8 4h5l3 8-4 3a22 22 0 0 0 9 9l3-4 8 3v5c0 2-2 4-4 4C14 31 1 18 1 7c0-2 2-3 4-3h3Z" />,
    recycle: <path d="m12 4 4-2 4 7h-5l-3-5Zm11 7h8l-1 5h-8l1-5Zm-5 12 4 7-4 2-4-7 4-2ZM7 13l4 2-4 7 3 2-8 1 2-8 1 4 2-6Zm16 5 3 2 5-1-3 6-5-3 2-1-2-3Zm-4-9 2 4-4 2-2-4 4-2Z" />,
  }

  return (
    <span className={`about-section-icon about-section-icon--${name}`} aria-hidden="true">
      <svg viewBox="0 0 32 32">{paths[name]}</svg>
    </span>
  )
}

function SectionHeading({ icon, children }) {
  return (
    <h2 className="about-section-heading">
      <SectionIcon name={icon} />
      <span>{children}</span>
    </h2>
  )
}

export default function AboutPage() {
  return (
    <div className="about-page">
      <SiteNavbar />
      <header className="about-hero">
        <div className="about-seals" aria-label="Barangay and waste management logos">
          <img src={seal} alt="Barangay Bagong Silangan seal" />
          <img src={swmLogo} alt="Solid Waste Management logo" />
        </div>
        <h1>About i-WASTE</h1>
        <p>Barangay Bagong Silangan, District II, Quezon City</p>
        <img className="about-hero-art" src={art} alt="" />
      </header>

      <main className="about-content">
        <section className="about-intro" aria-labelledby="about-app-title">
          <div className="about-recycle-art" aria-hidden="true">
            <svg viewBox="0 0 160 120">
              <path d="M14 105c15-28 25-42 45-52m-30 65c17-17 35-24 57-27m-5 14c8-26 20-43 43-59" />
              <path d="M25 67c-17-1-23-15-20-30 17 1 26 12 20 30Zm22-21C35 30 43 15 57 7c9 15 5 30-10 39Zm34 44c-3-17 8-29 24-31 2 17-7 29-24 31Z" />
              <path className="about-bin" d="M44 47h70l-7 62H51l-7-62Zm-5-9h80v8H39zm25-8 6-9h21l6 9" />
              <path className="about-recycle-mark" d="m73 65 5-8 5 8h-5m13 7 7 1-4 8-4-4m-12 5-4 5-5-8h6" />
            </svg>
          </div>
          <div className="about-intro-copy">
            <h2 id="about-app-title">About the App</h2>
            <p>
              i-WASTE is an application that helps residents of Barangay Bagong Silangan track garbage trucks,
              request services, report concerns, and sell recyclables, while helping barangay administrators
              manage waste collection and reduce landfill waste.
            </p>
          </div>
        </section>

        <section aria-labelledby="about-committee-title">
          <SectionHeading icon="leaf">
            <span id="about-committee-title">Ecological &amp; Solid Waste Management Committee (BESWMC)</span>
          </SectionHeading>
          <div className="about-committee-grid">
            {COMMITTEE.map(([role, position, name]) => (
              <article key={role} className="about-person-card">
                <span className="about-avatar"><PersonIcon /></span>
                <div>
                  <small>{role}{position && ` · ${position}`}</small>
                  <strong>{name}</strong>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="about-officials-title">
          <SectionHeading icon="people">
            <span id="about-officials-title">Barangay Officials</span>
          </SectionHeading>
          <article className="about-captain">
            <span className="about-captain-avatar"><PersonIcon /></span>
            <div className="about-captain-copy">
              <small>Punong Barangay</small>
              <strong>Wilfredo L. Cara</strong>
            </div>
            <span className="about-captain-leaves" aria-hidden="true">❧</span>
          </article>
          <div className="about-officials-grid">
            {COUNCIL.map((name) => (
              <article key={name} className="about-official-card">
                <span className="about-avatar about-avatar--small"><PersonIcon /></span>
                <div><small>Kagawad</small><strong>{name}</strong></div>
              </article>
            ))}
            {STAFF.map(([role, name]) => (
              <article key={role} className="about-official-card">
                <span className="about-avatar about-avatar--small"><PersonIcon /></span>
                <div><small>{role}</small><strong>{name}</strong></div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="about-hotlines-title">
          <SectionHeading icon="phone">
            <span id="about-hotlines-title">Emergency Hotlines</span>
          </SectionHeading>
          <div className="about-emergency-grid">
            <a className="about-emergency-banner" href="tel:911">
              <span className="about-phone-icon"><SectionIcon name="phone" /></span>
              <strong>911</strong>
              <span>National Emergency Hotline</span>
            </a>
            <a className="about-emergency-banner about-emergency-banner--qc" href="tel:122">
              <span className="about-phone-icon"><SectionIcon name="phone" /></span>
              <strong>122</strong>
              <span>Quezon City Emergency Hotline</span>
            </a>
          </div>
          <div className="about-hotline-grid">
            {HOTLINES.map(([office, numbers]) => (
              <article key={office} className="about-hotline-card">
                <SectionIcon name="phone" />
                <div>
                  <small>{office}</small>
                  {numbers.map(([label, dial]) => (
                    <a key={dial} href={`tel:${dial}`}>{label}</a>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
