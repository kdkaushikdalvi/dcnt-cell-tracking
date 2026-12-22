import { NavLink } from 'react-router-dom'
import { Battery, ChevronLeft, Cpu, Layers, MoreHorizontal, Package, Wifi, X } from 'lucide-react'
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
        <NavLink to="/" end className="nav-item" onClick={onClose} title={collapsed ? 'Sorted Cells' : undefined}>
          <span className="icon-chip icon-chip--blue"><Battery size={20} /></span><span className="nav-text">Sorted Cells</span>
        </NavLink>
        <NavLink to="/modules" className="nav-item" onClick={onClose} title={collapsed ? 'Modules' : undefined}>
          <span className="icon-chip icon-chip--pink"><Layers size={20} /></span><span className="nav-text">Modules</span>
        </NavLink>
        <NavLink to="/bms" className="nav-item" onClick={onClose} title={collapsed ? 'BMS' : undefined}>
          <span className="icon-chip icon-chip--green"><Cpu size={20} /></span><span className="nav-text">BMS</span>
        </NavLink>
        <NavLink to="/iot" className="nav-item" onClick={onClose} title={collapsed ? 'IOT' : undefined}>
          <span className="icon-chip icon-chip--purple"><Wifi size={20} /></span><span className="nav-text">IOT</span>
        </NavLink>
        <NavLink to="/packs" className="nav-item" onClick={onClose} title={collapsed ? 'Battery Pack' : undefined}>
          <span className="icon-chip icon-chip--orange"><Package size={20} /></span><span className="nav-text">Battery Pack</span>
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
