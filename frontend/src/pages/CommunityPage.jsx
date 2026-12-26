import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { getCommunityContent, joinCommunityEvent, submitCommunityFeedback } from '../services/api.js'
import managementLogo from '../assets/managementLogo.jpg'
import { getUpcomingWeekItems } from '../utils/communityUpcoming.js'
import '../styles/community.css'

const announcements = new Set(['GREETING', 'ANNOUNCEMENT'])
const eventCategories = new Set(['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'])
const resourceCategories = [
  { key: 'MEMO', label: 'Memos' },
  { key: 'CITY_ORDINANCE', label: 'City ordinances' },
  { key: 'BARANGAY_ORDINANCE', label: 'Barangay ordinances' },
  { key: 'RA_9003', label: 'RA 9003' },
]
function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function getFeedTimestamp(item) {
  const timestamp = new Date(item.publishedAt ?? item.startsAt ?? 0).getTime()
  return Number.isNaN(timestamp) ? 0 : timestamp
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
  const [docFilter, setDocFilter] = useState('ALL')
  const [activeContent, setActiveContent] = useState('')
  const [feedbackType, setFeedbackType] = useState('SUGGESTION')
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [feedbackError, setFeedbackError] = useState('')
  const [feedbackSuccess, setFeedbackSuccess] = useState('')
  const [submittingFeedback, setSubmittingFeedback] = useState(false)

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
  const feedItems = useMemo(() => [
    ...news.map((item) => ({ ...item, feedType: 'update' })),
    ...events.map((item) => ({ ...item, feedType: 'event' })),
  ].sort((a, b) => getFeedTimestamp(b) - getFeedTimestamp(a)), [events, news])
  const upcomingItems = getUpcomingWeekItems(events)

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

  async function submitFeedback(event) {
    event.preventDefault()
    if (!user) {
      navigate('/login', { state: { from: location } })
      return
    }
    setFeedbackError('')
    setFeedbackSuccess('')
    setSubmittingFeedback(true)
    try {
      await submitCommunityFeedback({ type: feedbackType, message: feedbackMessage })
      setFeedbackMessage('')
      setFeedbackSuccess('Thank you. Your feedback has been submitted.')
    } catch (submitError) {
      setFeedbackError(submitError instanceof Error ? submitError.message : 'Your feedback could not be submitted.')
    } finally {
      setSubmittingFeedback(false)
    }
  }

  return (
    <div className="service-app community-app">
      <SiteNavbar />
      <main className="service-main community-main">
        <section className="service-intro">
          <p className="service-overline">BAGONG SILANGAN · COMMUNITY</p>
          <h1>Community events and updates</h1>
        </section>

        {error && <p className="community-message community-message--error" role="alert">{error}</p>}

        {loading ? <p className="community-message" role="status">Loading community updates…</p> : (
          <div className="community-layout">
            <nav className="community-contents" aria-label="Community contents">
              <p>Contents</p>
              <ul>
                <li><button type="button" aria-current={activeContent === 'feed'} onClick={() => openContentSection('feed', 'community-feed')}>Greetings and announcements</button></li>
                <li><button type="button" aria-current={activeContent === 'events'} onClick={() => openContentSection('events', 'community-feed')}>More activity schedules</button></li>
                <li><button type="button" aria-current={activeContent === 'feedback'} onClick={() => openContentSection('feedback', 'community-feedback')}>Share feedback</button></li>
                {resourceCategories.map((category) => (
                  <li key={category.key}>
                    <button type="button" aria-current={activeContent === category.key} onClick={() => openResources(category.key)}>
                      {category.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="community-content">
              <section className="community-feed" id="community-feed" aria-labelledby={feedItems.length ? 'community-feed-title' : undefined}>
                {feedItems.length > 0 ? <div className="community-feed-heading">
                  <div>
                    <p>Community wall</p>
                    <h2 id="community-feed-title">Latest updates</h2>
                  </div>
                  <span>{feedItems.length} post{feedItems.length === 1 ? '' : 's'}</span>
                </div> : null}
                <div className={`community-post-list${feedItems.length ? '' : ' community-post-list--empty'}`}>
                  {feedItems.map((item) => {
                    const isEvent = item.feedType === 'event'
                    const postDate = item.publishedAt ?? item.startsAt
                    let categoryLabel = 'Announcement'
                    if (isEvent) categoryLabel = item.category === 'ACTIVITY_SCHEDULE' ? 'Activity schedule' : 'Community event'
                    else if (item.category === 'GREETING') categoryLabel = 'Greeting'
                    return (
                      <article
                        className={`community-post${isEvent ? ' community-post--event' : ''}`}
                        key={item.id}
                      >
                        <header className="community-post-header">
                          <span className="community-post-avatar">
                            <img src={managementLogo} alt="" />
                          </span>
                          <div className="community-post-author">
                            <strong>Barangay Bagong Silangan Official</strong>
                            <span>
                              Verified community page
                              {postDate && <> · <time dateTime={postDate}>{formatDateTime(postDate)}</time></>}
                            </span>
                          </div>
                          <span className={`community-post-category${isEvent ? ' community-post-category--event' : ''}`}>
                            {categoryLabel}
                          </span>
                        </header>
                        <div className="community-post-body">
                          <h3>{item.title}</h3>
                          <p>{item.body}</p>
                        </div>
                        {item.imageUrl && (
                          <img
                            className="community-post-image"
                            src={item.imageUrl}
                            alt={item.title}
                            loading="lazy"
                          />
                        )}
                        {isEvent && (
                          <>
                            {(item.startsAt || item.location) && (
                              <div className="community-post-event-details">
                                {item.startsAt && (
                                  <span>
                                    <strong>When</strong>
                                    <time dateTime={item.startsAt}>{formatDateTime(item.startsAt)}</time>
                                  </span>
                                )}
                                {item.location && <span><strong>Where</strong>{item.location}</span>}
                              </div>
                            )}
                            <footer className="community-post-actions">
                              <span>{item.rsvpCount ?? 0} resident{item.rsvpCount === 1 ? '' : 's'} joined</span>
                              <button
                                type="button"
                                className="service-submit-button"
                                disabled={joining === item.id || item.joined}
                                onClick={() => joinEvent(item.id)}
                              >
                                {joining === item.id ? 'Joining…' : item.joined ? 'Joined ✓' : 'Join event'}
                              </button>
                            </footer>
                          </>
                        )}
                      </article>
                    )
                  })}
                  {!feedItems.length && <p className="community-feed-empty">There are no community updates yet.</p>}
                </div>
              </section>
            </div>

            <aside className="community-sidebar" aria-label="Community feedback, upcoming events and resources">
              <section className="community-feedback-card" id="community-feedback" aria-labelledby="community-feedback-title">
                <div>
                  <p>Have a thought?</p>
                  <h2 id="community-feedback-title">Share a suggestion or praise</h2>
                  <span>Your feedback helps the community improve.</span>
                </div>
                {user ? (
                  <form className="community-feedback-form" onSubmit={submitFeedback}>
                    <label>
                      Feedback type
                      <select value={feedbackType} onChange={(event) => setFeedbackType(event.target.value)}>
                        <option value="SUGGESTION">Suggestion</option>
                        <option value="PRAISE">Praise</option>
                      </select>
                    </label>
                    <label>
                      Message
                      <textarea
                        value={feedbackMessage}
                        onChange={(event) => setFeedbackMessage(event.target.value)}
                        minLength={3}
                        maxLength={2000}
                        rows={4}
                        placeholder="Write your suggestion or praise…"
                        required
                      />
                      <span className="community-feedback-count">{feedbackMessage.length}/2000</span>
                    </label>
                    {feedbackError && <p className="community-feedback-status community-feedback-status--error" role="alert">{feedbackError}</p>}
                    {feedbackSuccess && <p className="community-feedback-status" role="status">{feedbackSuccess}</p>}
                    <button className="service-submit-button" type="submit" disabled={submittingFeedback || feedbackMessage.trim().length < 3}>
                      {submittingFeedback ? 'Submitting…' : 'Submit feedback'}
                    </button>
                  </form>
                ) : (
                  <button
                    className="service-submit-button"
                    type="button"
                    onClick={() => navigate('/login', { state: { from: location } })}
                  >
                    Sign in to share feedback
                  </button>
                )}
              </section>

              <section className="community-side-card" aria-labelledby="community-upcoming-title">
                <div className="community-side-heading">
                  <div>
                    <p>Coming up</p>
                    <h2 id="community-upcoming-title">Next 7 days</h2>
                  </div>
                  <span>{upcomingItems.length} item{upcomingItems.length === 1 ? '' : 's'}</span>
                </div>
                <div className="community-upcoming-list">
                  {upcomingItems.map((item) => {
                    const isHoliday = item.kind === 'holiday'
                    const details = isHoliday
                      ? item.type
                      : [item.startsAt && new Date(item.startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), item.location]
                        .filter(Boolean)
                        .join(' · ')
                    return (
                      <article
                        className={`community-upcoming-item${isHoliday ? ' community-upcoming-item--holiday' : ''}`}
                        key={item.id || `${item.kind}-${item.date.toISOString()}-${item.name}`}
                      >
                        <time className="community-upcoming-date" dateTime={item.date.toISOString()}>
                          <span>{item.date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                          <strong>{item.date.getDate()}</strong>
                          <span>{item.date.toLocaleDateString(undefined, { month: 'short' })}</span>
                        </time>
                        <div>
                          <span className="community-upcoming-type">{isHoliday ? 'Holiday' : 'Event'}</span>
                          <h3>{item.title || item.name}</h3>
                          <p>{details || 'Community activity'}</p>
                        </div>
                      </article>
                    )
                  })}
                  {!upcomingItems.length && <p className="community-sidebar-empty">No events or holidays in the next 7 days.</p>}
                </div>
              </section>

              <section className="community-side-card community-resource-card" id="community-resources" aria-labelledby="community-resources-title">
                <div className="community-side-heading">
                  <h2 id="community-resources-title">Memos and ordinances</h2>
                  <span aria-hidden="true">▤</span>
                </div>
                <div className="community-resource-list">
                  {visibleDocuments.map((item) => (
                    <article key={item.id}>
                      <span>{resourceCategories.find((category) => category.key === item.category)?.label}</span>
                      <h3>{item.title}</h3>
                      <p>{item.body}</p>
                    </article>
                  ))}
                  {!visibleDocuments.length && <p className="community-sidebar-empty">No published references yet.</p>}
                </div>
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  )
}

export default CommunityPage
