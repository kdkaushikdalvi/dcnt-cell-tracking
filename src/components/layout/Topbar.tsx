import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, Clock, Eraser, IdCard, LogOut, Menu } from 'lucide-react'
import { clearSession, getSession, getUserInitials } from '../../lib/session'
import { signOut } from 'firebase/auth'
import { auth } from '../../lib/firebase'

function formatLoginTime(value?: string) {
  if (!value) return 'This session'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'This session'
  return date.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

interface TopbarProps {
  title: string
  onOpenMenu: () => void
}

export default function Topbar({ title, onOpenMenu }: TopbarProps) {
  const navigate = useNavigate()
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [cacheMessage, setCacheMessage] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)
  const user = getSession()
  // Close the profile menu on outside click/tap, Escape, or when focus leaves it.
  useEffect(() => {
    if (!profileMenuOpen) return
    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setProfileMenuOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setProfileMenuOpen(false)
    }
    function handleFocusIn(event: FocusEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setProfileMenuOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('focusin', handleFocusIn)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('focusin', handleFocusIn)
    }
  }, [profileMenuOpen])
  const userName = user?.name || user?.empcode || 'User'

  async function logout() {
    if (auth) await signOut(auth)
    clearSession()
    navigate('/login', { replace: true })
  }

  async function cleanCache() {
    try {
      if ('caches' in window) {
        const cacheNames = await window.caches.keys()
        await Promise.all(cacheNames.map((cacheName) => window.caches.delete(cacheName)))
      }
      setCacheMessage('Cache cleared')
    } catch {
      setCacheMessage('Could not clear cache')
    }
    window.setTimeout(() => setCacheMessage(''), 3000)
  }

  return (
    <header className="topbar">
      <button className="icon-button menu-button" aria-label="Open menu" onClick={onOpenMenu}><Menu size={19} /></button>
      <div className="breadcrumbs"><span>My workspace</span><span className="crumb-slash">/</span><strong>{title}</strong></div>
      <div className="topbar-right">
        <div className="profile-menu-wrap" ref={menuRef}>
          <button className="profile-menu-trigger" aria-label="Open profile menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}>
            <span className="profile-initials" aria-hidden="true">{getUserInitials(userName)}</span><ChevronDown size={14} />
          </button>
          {profileMenuOpen && (
            <div className="profile-dropdown profile-dropdown-rich">
              <div className="profile-card">
                <span className="profile-card-avatar" aria-hidden="true">
                  {getUserInitials(userName)}
                  <span className="profile-status-dot" />
                </span>
                <div className="profile-card-text">
                  <strong>{userName}</strong>
                  <span className="profile-status-label">Active now</span>
                </div>
              </div>
              <dl className="profile-details">
                <div className="profile-detail">
                  <span className="profile-detail-icon profile-detail-icon--blue" aria-hidden="true"><IdCard size={16} /></span>
                  <dt>Employee code</dt>
                  <dd className="profile-detail-code">{user?.empcode ?? '—'}</dd>
                </div>
                <div className="profile-detail">
                  <span className="profile-detail-icon profile-detail-icon--purple" aria-hidden="true"><Clock size={16} /></span>
                  <dt>Logged in</dt>
                  <dd>{formatLoginTime(user?.loginAt)}</dd>
                </div>
              </dl>
              <div className="profile-menu-actions">
                <button className="profile-dropdown-item" onClick={() => void cleanCache()}>
                  <span className="profile-action-icon" aria-hidden="true"><Eraser size={15} /></span>
                  <span className="profile-action-label">Clean cache</span>
                  <ChevronRight size={15} className="profile-action-arrow" aria-hidden="true" />
                </button>
                {cacheMessage && <div className="profile-cache-message" role="status">{cacheMessage}</div>}
                <button className="profile-dropdown-item profile-logout" onClick={() => void logout()}>
                  <span className="profile-action-icon" aria-hidden="true"><LogOut size={15} /></span>
                  <span className="profile-action-label">Log out</span>
                  <ChevronRight size={15} className="profile-action-arrow" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
