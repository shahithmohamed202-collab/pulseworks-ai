import { useState } from 'react'
import Icon from './Icon.jsx'
import './Navbar.css'

function Navbar({
  search,
  onSearchChange,
  onMenuClick,
  onHomeClick,
  user,
  onLogout,
  notifications = [],
  unreadCount = 0,
  onNotificationsOpen,
}) {
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <header className="navbar">
      <button type="button" className="mobile-menu-button" onClick={onMenuClick} aria-label="Toggle navigation">
        <Icon name="menu" />
      </button>
      <a className="navbar-brand" href="#dashboard" aria-label="PulseWorks AI dashboard" onClick={onHomeClick}>
        <span className="navbar-logo" aria-hidden="true"><span /></span>
        <span>pulseworks<span className="brand-ai">.ai</span></span>
      </a>
      <div className="navbar-search">
        <Icon name="search" size={18} />
        <input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search tasks..."
          aria-label="Search tasks"
        />
        <kbd>⌘ K</kbd>
      </div>
      <div className="navbar-actions">
        <div className="notification-wrap">
          <button
            type="button"
            className="icon-button notification-button"
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            onClick={() => {
              const opening = !notificationsOpen
              setNotificationsOpen(opening)
              if (opening) onNotificationsOpen?.()
            }}
          >
            <Icon name="bell" size={19} />
            {unreadCount > 0 && <span className="notification-dot" />}
          </button>
          {notificationsOpen && (
            <div className="notification-popover">
              <strong>{unreadCount ? `${unreadCount} new update${unreadCount === 1 ? '' : 's'}` : 'Recent activity'}</strong>
              {notifications.length ? (
                <ul className="notification-list">
                  {notifications.slice(-5).reverse().map((notification) => (
                    <li key={notification.id}>
                      <span><b>{notification.actorName}</b> {notification.summary}</span>
                      <small>{notification.taskTitle}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>You’re all caught up. New task updates will appear here.</p>
              )}
            </div>
          )}
        </div>
        <span className="navbar-separator" />
        <div className="profile-wrap">
          <button
            type="button"
            className="profile-button"
            aria-label={`${user.name}, ${user.role} account profile`}
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((open) => !open)}
          >
            <span className="avatar">{initials}</span>
            <span className="profile-copy"><strong>{user.name}</strong><small>{user.role}</small></span>
            <span className="profile-chevron" aria-hidden="true">⌄</span>
          </button>
          {profileOpen && (
            <div className="profile-popover" role="status">
              <span className="avatar">{initials}</span>
              <span className="profile-details">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <small className="profile-role">{user.role}</small>
                <button type="button" className="profile-logout" onClick={onLogout}>Sign out</button>
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

export default Navbar
