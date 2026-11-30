import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { getCommunityContent, joinCommunityEvent } from '../services/api.js'
import '../styles/community.css'

const announcements = new Set(['GREETING', 'ANNOUNCEMENT'])
const eventCategories = new Set(['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'])
const resourceCategories = [
  { key: 'MEMO', label: 'Memos' },
  { key: 'CITY_ORDINANCE', label: 'City ordinances' },
  { key: 'BARANGAY_ORDINANCE', label: 'Barangay ordinances' },
  { key: 'RA_9003', label: 'RA 9003' },
]

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : ''
}

function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function CommunityPage() {
  const { user, status } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [content, setContent] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [joining, setJoining] = useState('')
  const [eventIndex, setEventIndex] = useState(0)
  const [openAnnouncement, setOpenAnnouncement] = useState('')
  const [docFilter, setDocFilter] = useState('ALL')
  const [activeContent, setActiveContent] = useState('')

  useEffect(() => {
    let active = true
    getCommunityContent()
      .then((items) => {
        if (active) setContent(items)
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Community updates are unavailable.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const events = useMemo(() => content.filter((item) => eventCategories.has(item.category)), [content])
  const news = useMemo(() => content.filter((item) => announcements.has(item.category)), [content])
  const documents = useMemo(() => content.filter((item) => resourceCategories.some((c) => c.key === item.category)), [content])
  const visibleDocuments = useMemo(
    () => (docFilter === 'ALL' ? documents : documents.filter((item) => item.category === docFilter)),
    [documents, docFilter],
  )

  const activeIndex = events.length ? Math.min(eventIndex, events.length - 1) : 0
  const currentEvent = events.length ? events[activeIndex] : null

  function stepEvent(direction) {
    if (!events.length) return
    setEventIndex((index) => (index + direction + events.length) % events.length)
  }

  function openResources(key) {
    // Selecting the active category again shows every reference.
    const nextFilter = docFilter === key ? 'ALL' : key
    setDocFilter(nextFilter)
    setActiveContent(nextFilter === 'ALL' ? '' : key)
    scrollToSection('community-resources')
  }

  function openContentSection(key, sectionId) {
    setActiveContent(key)
    scrollToSection(sectionId)
  }

  async function joinEvent(eventId) {
    if (status !== 'authenticated' || user?.role !== 'RESIDENT') {
      navigate('/login', { state: { from: location } })
      return
    }
    setJoining(eventId)
    setError('')
    try {
      await joinCommunityEvent({ eventId })
      setContent((current) => current.map((item) => item.id === eventId
        ? { ...item, joined: true, rsvpCount: item.rsvpCount + 1 }
        : item))
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : 'Unable to join this event.')
    } finally {
      setJoining('')
    }
  }

  return (
    <div className="service-app community-app">
      <SiteNavbar />
      <main className="service-main community-main">
        <section className="service-intro">
          <p className="service-overline">BAGONG SILANGAN · COMMUNITY</p>
          <h1>Community events and updates</h1>
          <p>Find activity schedules, greetings and announcements, and official community references.</p>
        </section>

        {error && <p className="community-message community-message--error" role="alert">{error}</p>}

        {loading ? <p className="community-message" role="status">Loading community updates…</p> : (
          <div className="community-layout">
            <div className="community-content">
              <div className="community-top">
                <section id="community-announcements" className="community-column" aria-labelledby="community-announcements-title">
                  <div className="community-heading">
                    <h2 id="community-announcements-title">Greetings and announcements</h2>
                  </div>
                  <div className="community-scroll" tabIndex={0} aria-label="Greetings and announcements list">
                    {news.map((item) => {
                      const open = openAnnouncement === item.id
                      const posted = formatDate(item.publishedAt ?? item.createdAt ?? item.startsAt)
                      return (
                        <article className="community-announcement" key={item.id}>
                          <button
                            type="button"
                            className="community-announcement-title"
                            aria-expanded={open}
                            onClick={() => setOpenAnnouncement(open ? '' : item.id)}
                          >
                            {item.title}
                          </button>
                          <p className={open ? 'is-open' : ''}>{item.body}</p>
                          {posted && <time>Posted: {posted}</time>}
                        </article>
                      )
                    })}
                    {!news.length && <p className="community-empty">No published greetings or announcements yet.</p>}
                  </div>
                </section>

                <section id="community-events" className="community-column" aria-labelledby="community-events-title">
                  <div className="community-heading">
                    <h2 id="community-events-title">Schedules of activities</h2>
                    {events.length > 1 && (
                      <div className="community-arrows">
                        <button type="button" aria-label="Previous activity" onClick={() => stepEvent(-1)}>‹</button>
                        <button type="button" aria-label="Next activity" onClick={() => stepEvent(1)}>›</button>
                      </div>
                    )}
                  </div>
                  {currentEvent ? (
                    <article className="community-feature" key={currentEvent.id}>
                      <h3>{currentEvent.title}</h3>
                      <p className="community-feature-meta">
                        {currentEvent.startsAt && <time dateTime={currentEvent.startsAt}>{new Date(currentEvent.startsAt).toLocaleString()}</time>}
                        {currentEvent.location && <span>{currentEvent.location}</span>}
                      </p>
                      <p className="community-feature-body">{currentEvent.body}</p>
                      <div className="community-event-actions">
                        <span>
                          {currentEvent.rsvpCount} resident{currentEvent.rsvpCount === 1 ? '' : 's'} joined
                          {events.length > 1 && ` · ${activeIndex + 1} of ${events.length}`}
                        </span>
                        <button
                          type="button"
                          className="service-submit-button"
                          disabled={joining === currentEvent.id || currentEvent.joined}
                          onClick={() => joinEvent(currentEvent.id)}
                        >
                          {joining === currentEvent.id ? 'Joining…' : currentEvent.joined ? 'Joined ✓' : 'Join event'}
                        </button>
                      </div>
                    </article>
                  ) : (
                    <p className="community-empty">No published activities are scheduled right now.</p>
                  )}
                </section>
              </div>

              <section className="community-reference" id="community-resources" aria-labelledby="community-resources-title">
                <div className="community-heading">
                  <h2 id="community-resources-title">Memos and ordinances</h2>
                </div>
                <div className="community-prose">
                  {visibleDocuments.map((item) => (
                    <article key={item.id}>
                      <h3>{item.title}</h3>
                      {(item.startsAt || item.location) && (
                        <p className="community-prose-meta">
                          {item.startsAt && <time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleDateString()}</time>}
                          {item.location && <span>{item.location}</span>}
                        </p>
                      )}
                      <p>{item.body}</p>
                    </article>
                  ))}
                  {!visibleDocuments.length && <p className="community-empty">No published memos or ordinance references yet.</p>}
                </div>
              </section>
            </div>

            <nav className="community-contents" aria-label="Contents">
              <p>Contents</p>
              <ul>
                <li><button type="button" aria-current={activeContent === 'announcements'} onClick={() => openContentSection('announcements', 'community-announcements')}>Greetings and announcements</button></li>
                <li><button type="button" aria-current={activeContent === 'events'} onClick={() => openContentSection('events', 'community-events')}>Schedules of activities</button></li>
                {resourceCategories.map((category) => (
                  <li key={category.key}>
                    <button type="button" aria-current={activeContent === category.key} onClick={() => openResources(category.key)}>
                      {category.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        )}
      </main>
    </div>
  )
}

export default CommunityPage
