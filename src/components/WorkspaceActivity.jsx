import { useState } from 'react'
import './WorkspaceActivity.css'

function formatTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Just now'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function WorkspaceActivity({ activities, messages, status, error, onSendMessage }) {
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    const text = message.trim()
    if (!text || sending) return
    setSending(true)
    setSendError('')
    try {
      await onSendMessage(text)
      setMessage('')
    } catch (sendMessageError) {
      setSendError(sendMessageError.message || 'The message could not be sent.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="live-workspace" aria-label="Live workspace activity and chat">
      <article className="live-panel activity-panel">
        <div className="live-panel-heading">
          <div>
            <p className="eyebrow">YOUR WORKSPACE</p>
            <h2>Activity feed</h2>
          </div>
          <span className={`connection-status connection-${status}`}>
            <span aria-hidden="true" />
            {status === 'connected' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'}
          </span>
        </div>
        {error && <p className="live-error" role="status">{error}</p>}
        {!activities.length ? (
          <div className="live-empty">
            <span aria-hidden="true">✦</span>
            <strong>Your activity will show up here</strong>
            <p>Create, update, or complete a task to get started.</p>
          </div>
        ) : (
          <ol className="activity-list">
            {activities.slice().reverse().map((activity) => (
              <li className="activity-item" key={activity.id}>
                <span className={`activity-marker activity-${activity.action}`} aria-hidden="true">
                  {activity.action === 'created' ? '+' : activity.action === 'deleted' ? '−' : '↻'}
                </span>
                <div className="activity-copy">
                  <p><strong>{activity.actorName}</strong> {activity.summary}</p>
                  <span className="activity-task">{activity.taskTitle}</span>
                  <time dateTime={activity.createdAt}>{formatTime(activity.createdAt)}</time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </article>

      <article className="live-panel chat-panel">
        <div className="live-panel-heading">
          <div>
            <p className="eyebrow">QUICK NOTES</p>
            <h2>Workspace chat</h2>
          </div>
          <span className="chat-lock" title="Private to your account">Private</span>
        </div>
        <div className="chat-messages" aria-live="polite" aria-label="Chat messages">
          {!messages.length ? (
            <div className="live-empty">
              <span aria-hidden="true">✎</span>
              <strong>Start a conversation</strong>
              <p>Messages are saved and sync across your signed-in sessions.</p>
            </div>
          ) : messages.map((entry) => (
            <div className="chat-message" key={entry.id}>
              <div className="chat-message-meta">
                <strong>{entry.senderName}</strong>
                <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
              </div>
              <p>{entry.text}</p>
            </div>
          ))}
        </div>
        {sendError && <p className="live-error" role="alert">{sendError}</p>}
        <form className="chat-composer" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="workspace-message">Write a message</label>
          <input
            id="workspace-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={1000}
            placeholder="Write a quick note..."
            disabled={status !== 'connected' || sending}
          />
          <button type="submit" disabled={!message.trim() || status !== 'connected' || sending}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
      </article>
    </section>
  )
}

export default WorkspaceActivity
