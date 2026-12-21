import { NavLink } from 'react-router-dom'
import { Boxes, ChevronLeft, ClipboardList, MoreHorizontal, Route, X } from 'lucide-react'
import BrandLogo from '../BrandLogo'
import { getSession, getUserInitials } from '../../lib/session'

interface SidebarProps {
  /** Mobile drawer open. */
  open: boolean
  onClose: () => void
  /** Desktop: collapsed to an icon rail. */
  collapsed: boolean
  onToggleCollapsed: () => void
}

export default function Sidebar({ open, onClose, collapsed, onToggleCollapsed }: SidebarProps) {
  const user = getSession()
  const userName = user?.name || user?.empcode || 'User'
  const classes = ['sidebar', open && 'sidebar-open', collapsed && 'sidebar-collapsed'].filter(Boolean).join(' ')

  return (
    <aside className={classes}>
      <button
        className="sidebar-toggle"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        onClick={onToggleCollapsed}
      >
        <ChevronLeft size={15} />
      </button>

      <div className="brand">
        <span className="brand-mark">
          <BrandLogo />
          <img className="brand-icon" src="/favicon.png" alt="" aria-hidden="true" />
        </span>
        <button className="icon-button mobile-close" aria-label="Close menu" onClick={onClose}><X size={17} /></button>
      </div>

      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav">
        <NavLink to="/" end className="nav-item" onClick={onClose} title={collapsed ? 'Cell Entry' : undefined}>
          <span className="icon-chip icon-chip--blue"><ClipboardList size={20} /></span><span className="nav-text">Cell Entry</span>
        </NavLink>
        <NavLink to="/cell-groups" className="nav-item" onClick={onClose} title={collapsed ? 'Cell Groups' : undefined}>
          <span className="icon-chip icon-chip--orange"><Boxes size={20} /></span><span className="nav-text">Cell Groups</span>
        </NavLink>
        <NavLink to="/config-line" className="nav-item" onClick={onClose} title={collapsed ? 'Config Line' : undefined}>
          <span className="icon-chip icon-chip--teal"><Route size={20} /></span><span className="nav-text">Config Line</span>
        </NavLink>
      </nav>

      <div className="sidebar-bottom">
        <div className="profile" title={collapsed ? userName : undefined}>
          <div className="avatar">{getUserInitials(userName)}</div>
          <div className="profile-copy"><strong>{userName}</strong><small>Personal space</small></div>
          <MoreHorizontal className="profile-more" size={19} />
        </div>
      </div>
    </aside>
  )
}
