import SiteNavbar from '../components/SiteNavbar.jsx'
import '../styles/about.css'

const audiences = [
  {
    title: 'For residents',
    description: 'Submit waste, recyclables, tree, waterway, or environmental requests and follow service progress with a reference number.',
  },
  {
    title: 'For administrators',
    description: 'Review service requests, coordinate staff and trucks, manage routes, publish community updates, and review operational reports.',
  },
  {
    title: 'For the community',
    description: 'Access collection tracking, public information, announcements, and community activities from a responsive web and mobile-ready experience.',
  },
]

export default function AboutPage() {
  return (
    <>
      <SiteNavbar />
      <main className="about-page">
        <section className="about-hero">
          <p className="about-eyebrow">ABOUT I-WASTE · DEMO OVERVIEW</p>
          <h1>Waste services, connected.</h1>
          <p>
            i-WASTE (Integrated Waste Access System, Tracking and Education) brings resident
            service requests, collection tracking, community updates, and administrator tools
            together in one platform.
          </p>
          <span className="about-temporary">Temporary About page for product demonstration</span>
        </section>
        <section className="about-audiences" aria-label="Who i-WASTE supports">
          {audiences.map(({ title, description }) => (
            <article className="about-card" key={title}>
              <h2>{title}</h2>
              <p>{description}</p>
            </article>
          ))}
        </section>
        <p className="about-demo-note">
          Demonstration data and example truck locations are fictional. Collection progress on
          the public map uses recorded checkpoints and is not live GPS tracking.
        </p>
      </main>
    </>
  )
}
