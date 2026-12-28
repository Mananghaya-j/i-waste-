import { useEffect, useId, useState } from 'react'
import ModalDialog from './ModalDialog.jsx'
import { authenticatedRequest } from '../services/authApi.js'
import { paginatedData } from '../utils/apiResponse.js'

const FEEDBACK_PAGE_SIZE = 20

function feedbackDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString()
}

function feedbackTypeLabel(type) {
  return type === 'PRAISE' ? 'Praise' : 'Suggestion'
}

export default function AdminCommunityFeedback({ open, onOpen, onClose, refreshKey }) {
  const titleId = useId()
  const descriptionId = `${titleId}-description`
  const [latest, setLatest] = useState(null)
  const [latestLoading, setLatestLoading] = useState(true)
  const [latestError, setLatestError] = useState('')
  const [feedback, setFeedback] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [viewAll, setViewAll] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [replyDrafts, setReplyDrafts] = useState({})
  const [replyError, setReplyError] = useState('')
  const [replyNotice, setReplyNotice] = useState('')
  const [savingReply, setSavingReply] = useState(false)
  const selectedFeedback = feedback.find((item) => item.id === selectedId) || feedback[0] || null
  const reply = selectedFeedback
    ? replyDrafts[selectedFeedback.id] ?? selectedFeedback.adminReply ?? ''
    : ''

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLatestLoading(true)
        return authenticatedRequest('/community-feedback?page=1&limit=1')
      })
      .then((response) => {
        if (!active || !response) return
        const records = paginatedData(response, 'community feedback').data
        setLatest(records[0] || null)
        setLatestError('')
      })
      .catch((requestError) => {
        if (active) setLatestError(requestError.message || 'The latest feedback could not be loaded.')
      })
      .finally(() => {
        if (active) setLatestLoading(false)
      })
    return () => { active = false }
  }, [refreshKey])

  useEffect(() => {
    if (!open) return undefined
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        return authenticatedRequest(`/community-feedback?page=${page}&limit=${FEEDBACK_PAGE_SIZE}`)
      })
      .then((response) => {
        if (!active || !response) return
        const result = paginatedData(response, 'community feedback')
        setFeedback(result.data)
        setPagination(result.pagination || { page, pages: 1, total: result.data.length })
        setSelectedId(result.data[0]?.id || '')
        setError('')
        if (page === 1) setLatest(result.data[0] || null)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Feedback could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [open, page])

  function closeModal() {
    setViewAll(false)
    setPage(1)
    onClose()
  }

  function openModal() {
    setPage(1)
    setViewAll(false)
    setFeedback([])
    setSelectedId('')
    setError('')
    setReplyError('')
    setReplyNotice('')
    setPagination({ page: 1, pages: 1, total: 0 })
    onOpen()
  }

  function changePage(nextPage) {
    setLoading(true)
    setFeedback([])
    setSelectedId('')
    setError('')
    setReplyError('')
    setReplyNotice('')
    setPage(nextPage)
  }

  async function saveReply(event) {
    event.preventDefault()
    if (!selectedFeedback || savingReply) return
    setSavingReply(true)
    setReplyError('')
    setReplyNotice('')
    try {
      const response = await authenticatedRequest(`/community-feedback/${selectedFeedback.id}/reply`, {
        method: 'PATCH',
        body: { reply: reply.trim() },
      })
      const saved = response.data
      if (!saved?.id) throw new Error('The server returned an invalid feedback reply.')
      setFeedback((current) => current.map((item) => item.id === saved.id ? saved : item))
      setLatest((current) => current?.id === saved.id ? saved : current)
      setReplyDrafts((current) => ({ ...current, [saved.id]: saved.adminReply || '' }))
      setReplyNotice('Reply saved.')
    } catch (requestError) {
      setReplyError(requestError.message || 'The reply could not be saved.')
    } finally {
      setSavingReply(false)
    }
  }

  function selectFeedback(item) {
    setSelectedId(item.id)
    setReplyError('')
    setReplyNotice('')
  }

  return (
    <>
      <section className="admin-dashboard-panel admin-dashboard-feedback" aria-labelledby={`${titleId}-card`}>
        <div className="admin-panel-heading">
          <h3 id={`${titleId}-card`}>Resident feedback</h3>
          <button type="button" className="admin-link-button" onClick={openModal}>View feedback →</button>
        </div>
        {latestLoading ? (
          <p className="admin-panel-empty" role="status">Loading feedback…</p>
        ) : latest ? (
          <>
            {latestError && <p className="admin-message admin-message--error" role="alert">{latestError}</p>}
            <button type="button" className="admin-feedback-preview" onClick={openModal} aria-haspopup="dialog">
              <span className="admin-feedback-preview__meta">
                <strong>{feedbackTypeLabel(latest.type)}</strong>
                <time dateTime={latest.createdAt}>{feedbackDate(latest.createdAt)}</time>
              </span>
              <span className="admin-feedback-preview__message">{latest.message}</span>
              <span className="admin-feedback-preview__author">
                {latest.user?.fullName || 'Resident'} · {latest.adminReply ? 'Reply sent' : 'Awaiting reply'}
              </span>
            </button>
          </>
        ) : (
          <p className={`admin-panel-empty${latestError ? ' is-error' : ''}`} role={latestError ? 'alert' : 'status'}>
            {latestError || 'No suggestions or praise have been submitted yet.'}
          </p>
        )}
      </section>

      {open && (
        <ModalDialog
          titleId={titleId}
          descriptionId={descriptionId}
          onClose={closeModal}
          className="app-modal--admin-feedback"
        >
          <div className="admin-feedback-dialog">
            <header className="admin-feedback-dialog__heading">
              <div>
                <p className="admin-request-dialog__overline">COMMUNITY</p>
                <h2 id={titleId}>Suggestions and praise</h2>
                <p id={descriptionId}>Review resident feedback and save an administrator reply.</p>
              </div>
              {pagination.total > 1 && (
                <button type="button" className="admin-link-button" onClick={() => setViewAll((current) => !current)}>
                  {viewAll ? 'Show latest' : `View all (${pagination.total})`}
                </button>
              )}
            </header>
            {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
            {loading ? (
              <p className="admin-panel-empty" role="status">Loading feedback…</p>
            ) : !feedback.length ? (
              <p className="admin-panel-empty">No suggestions or praise have been submitted yet.</p>
            ) : (
              <div className={`admin-feedback-dialog__body${viewAll ? ' is-viewing-all' : ''}`}>
                {viewAll && (
                  <div className="admin-feedback-list" aria-label="All resident feedback">
                    {feedback.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`admin-feedback-list__item${selectedFeedback?.id === item.id ? ' is-selected' : ''}`}
                        aria-pressed={selectedFeedback?.id === item.id}
                        onClick={() => selectFeedback(item)}
                      >
                        <span><strong>{feedbackTypeLabel(item.type)}</strong><small>{feedbackDate(item.createdAt)}</small></span>
                        <span>{item.message}</span>
                        <small>{item.user?.fullName || 'Resident'} · {item.adminReply ? 'Reply sent' : 'Awaiting reply'}</small>
                      </button>
                    ))}
                  </div>
                )}
                {selectedFeedback && (
                  <article className="admin-feedback-detail">
                    <div className="admin-feedback-detail__meta">
                      <span className={`admin-feedback-type admin-feedback-type--${selectedFeedback.type.toLowerCase()}`}>
                        {feedbackTypeLabel(selectedFeedback.type)}
                      </span>
                      <span>{selectedFeedback.user?.fullName || 'Resident'}{selectedFeedback.user?.email ? ` · ${selectedFeedback.user.email}` : ''}</span>
                      <time dateTime={selectedFeedback.createdAt}>{feedbackDate(selectedFeedback.createdAt)}</time>
                    </div>
                    <p className="admin-feedback-detail__message">{selectedFeedback.message}</p>
                    {selectedFeedback.adminReply && (
                      <p className="admin-feedback-detail__existing-reply">
                        <strong>Current reply{selectedFeedback.repliedBy?.fullName ? ` · ${selectedFeedback.repliedBy.fullName}` : ''}</strong>
                        <span>{selectedFeedback.adminReply}</span>
                      </p>
                    )}
                    <form className="admin-feedback-reply" onSubmit={saveReply}>
                      <label htmlFor={`${titleId}-reply`}>{selectedFeedback.adminReply ? 'Update reply' : 'Reply to this feedback'}</label>
                      <textarea
                        id={`${titleId}-reply`}
                        value={reply}
                        onChange={(event) => setReplyDrafts((current) => ({
                          ...current,
                          [selectedFeedback.id]: event.target.value,
                        }))}
                        maxLength={2000}
                        minLength={3}
                        rows={4}
                        required
                      />
                      {replyError && <p className="admin-message admin-message--error" role="alert">{replyError}</p>}
                      {replyNotice && <p className="admin-panel-note" role="status">{replyNotice}</p>}
                      <button type="submit" className="admin-button" disabled={savingReply || reply.trim().length < 3}>
                        {savingReply ? 'Saving reply…' : selectedFeedback.adminReply ? 'Update reply' : 'Save reply'}
                      </button>
                    </form>
                  </article>
                )}
              </div>
            )}
            {viewAll && pagination.pages > 1 && (
              <nav className="admin-feedback-pagination" aria-label="Feedback pages">
                <button type="button" className="admin-button admin-button--quiet" disabled={page <= 1 || loading} onClick={() => changePage(page - 1)}>Newer</button>
                <span>Page {pagination.page} of {pagination.pages}</span>
                <button type="button" className="admin-button admin-button--quiet" disabled={page >= pagination.pages || loading} onClick={() => changePage(page + 1)}>Older</button>
              </nav>
            )}
          </div>
        </ModalDialog>
      )}
    </>
  )
}
