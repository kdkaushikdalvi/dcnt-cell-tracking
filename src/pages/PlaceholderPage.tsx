import type { ReactNode } from 'react'
import AppLayout from '../components/layout/AppLayout'

interface PlaceholderPageProps {
  title: string
  icon: ReactNode
  /** icon-chip tone, e.g. "green". */
  tone: string
  message: string
}

/** A sidebar section that has no content yet. */
export default function PlaceholderPage({ title, icon, tone, message }: PlaceholderPageProps) {
  return (
    <AppLayout title={title}>
      <section className="entry-content">
        <div className="entries-heading">
          <div className="page-heading"><h1>{title}</h1></div>
        </div>
        <div className="entries-card">
          <div className="entries-state">
            <div className={`empty-state-icon icon-chip icon-chip--${tone}`}>{icon}</div>
            <strong>{title} is coming soon</strong>
            <span>{message}</span>
          </div>
        </div>
      </section>
    </AppLayout>
  )
}
