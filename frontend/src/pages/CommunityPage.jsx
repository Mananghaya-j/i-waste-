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
const communityTabs = [
  { key: 'feed', label: 'Greetings and announcements' },
  { key: 'events', label: 'More activity schedules' },
  { key: 'laws', label: 'Laws and ordinances' },
]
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

function CommunityPage() {
  const { user, status } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [content, setContent] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [joining, setJoining] = useState('')
  const [activeContent, setActiveContent] = useState('feed')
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
  const feedItems = useMemo(() => [
    ...news.map((item) => ({ ...item, feedType: 'update' })),
    ...events.map((item) => ({ ...item, feedType: 'event' })),
  ].sort((a, b) => getFeedTimestamp(b) - getFeedTimestamp(a)), [events, news])
  const visibleFeedItems = useMemo(
    () => feedItems.filter((item) => item.feedType === (activeContent === 'events' ? 'event' : 'update')),
    [activeContent, feedItems],
  )
  const upcomingItems = getUpcomingWeekItems(events)

  function handleContentTabKeyDown(event) {
    const tabs = Array.from(event.currentTarget.closest('[role="tablist"]').querySelectorAll('[role="tab"]'))
    const currentIndex = tabs.indexOf(event.currentTarget)
    let nextIndex
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = tabs.length - 1
    else return
    event.preventDefault()
    tabs[nextIndex].focus()
    tabs[nextIndex].click()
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
              <ul role="tablist" aria-label="Community content categories" aria-orientation="vertical">
                {communityTabs.map((tab) => (
                  <li key={tab.key} role="presentation">
                    <button
                      id={`community-tab-${tab.key}`}
                      type="button"
                      role="tab"
                      aria-selected={activeContent === tab.key}
                      aria-controls="community-tabpanel"
                      tabIndex={activeContent === tab.key ? 0 : -1}
                      onClick={() => setActiveContent(tab.key)}
                      onKeyDown={handleContentTabKeyDown}
                    >
                      {tab.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <div
              className="community-content"
              id="community-tabpanel"
              role="tabpanel"
              aria-labelledby={`community-tab-${activeContent}`}
              tabIndex={0}
            >
              {activeContent === 'laws' ? (
                <section className="community-feed" aria-labelledby="community-laws-title">
                  <div className="community-feed-heading">
                    <div><p>Community references</p><h2 id="community-laws-title">Laws and ordinances</h2></div>
                    <span>{documents.length} item{documents.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className={`community-post-list${documents.length ? '' : ' community-post-list--empty'}`}>
                    {documents.map((item) => (
                      <article className="community-post" key={item.id}>
                        <header className="community-post-header">
                          <span className="community-post-category">
                            {resourceCategories.find((category) => category.key === item.category)?.label}
                          </span>
                        </header>
                        <div className="community-post-body">
                          <h3>{item.title}</h3>
                          <p>{item.body}</p>
                          {item.category === 'RA_9003' && <a href="https://www.officialgazette.gov.ph/2001/01/26/republic-act-no-9003-s-2001/" target="_blank" rel="noreferrer">Read Republic Act No. 9003 on the Official Gazette</a>}
                        </div>
                      </article>
                    ))}
                    {!documents.length && <p className="community-feed-empty">No laws or ordinances have been published yet.</p>}
                  </div>
                </section>
              ) : (
                <section className="community-feed" aria-labelledby="community-feed-title">
                  <div className="community-feed-heading">
                    <div>
                      <p>Community wall</p>
                      <h2 id="community-feed-title">{activeContent === 'events' ? 'Activity schedules' : 'Latest updates'}</h2>
                    </div>
                    <span>{visibleFeedItems.length} post{visibleFeedItems.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className={`community-post-list${visibleFeedItems.length ? '' : ' community-post-list--empty'}`}>
                    {visibleFeedItems.map((item) => {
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
                    {!visibleFeedItems.length && <p className="community-feed-empty">
                      {activeContent === 'events'
                        ? 'There are no community events or activity schedules yet.'
                        : 'There are no greetings or announcements yet.'}
                    </p>}
                  </div>
                </section>
              )}
            </div>

            <aside className="community-sidebar" aria-label="Community feedback and upcoming events">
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
            </aside>
          </div>
        )}
      </main>
    </div>
  )
}

export default CommunityPage
