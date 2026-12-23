import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Check, Pencil, Plus, RefreshCw, Route, Trash2, X } from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/Modal'
import { routesApi } from '../services/api'
import { getSession } from '../lib/session'
import { formatDateTime } from '../lib/format'
import type { RouteLine, RouteStep } from '../types'
import { DATABASE_HINT } from '../lib/firebase'

/** Stations a new line starts with: the cabinet assembly flow. */
const DEFAULT_STEPS = [
  'Compression',
  'Module formation',
  'Module placement inside cabinet',
  'Sealant apply on cabinet',
  'Assess fit on cabinet',
]

const newStep = (name = ''): RouteStep => ({ id: crypto.randomUUID(), name })

interface EditorState {
  /** Line being edited; null when adding a new one. */
  line: RouteLine | null
  name: string
  steps: RouteStep[]
}

export default function RouteConfigPage() {
  const [lines, setLines] = useState<RouteLine[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<RouteLine | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setLines(await routesApi.list())
    } catch {
      setLoadError(`Could not load route lines. ${DATABASE_HINT}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  function openNew() {
    setFormError('')
    setEditor({ line: null, name: '', steps: DEFAULT_STEPS.map((name) => newStep(name)) })
  }

  function openEdit(line: RouteLine) {
    setFormError('')
    setEditor({ line, name: line.name, steps: line.steps.map((step) => ({ ...step })) })
  }

  const closeEditor = useCallback(() => {
    if (saving) return
    setEditor(null)
  }, [saving])

  function updateSteps(change: (steps: RouteStep[]) => RouteStep[]) {
    setEditor((current) => (current ? { ...current, steps: change(current.steps) } : current))
    setFormError('')
  }

  function moveStep(index: number, offset: -1 | 1) {
    updateSteps((steps) => {
      const next = [...steps]
      const [step] = next.splice(index, 1)
      next.splice(index + offset, 0, step)
      return next
    })
  }

  async function saveLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const name = editor.name.trim().replace(/\s+/g, ' ')
    const steps = editor.steps
      .map((step) => ({ ...step, name: step.name.trim().replace(/\s+/g, ' ') }))
      .filter((step) => step.name)
    if (!name) return setFormError('Enter a line name.')
    if (lines.some((line) => line.id !== editor.line?.id && line.name.toLowerCase() === name.toLowerCase())) {
      return setFormError('That line name is already used.')
    }
    if (!steps.length) return setFormError('Add at least one step.')

    setSaving(true)
    setFormError('')
    try {
      if (editor.line) {
        const updated = await routesApi.update(editor.line.id, { name, steps })
        setLines((current) => current.map((line) => (line.id === updated.id ? updated : line)))
        setNotice(`Saved “${updated.name}”`)
      } else {
        const user = getSession()
        const created = await routesApi.create({ name, steps, createdBy: user?.empcode ?? '' })
        setLines((current) => [...current, created])
        setNotice(`Added “${created.name}”`)
      }
      setEditor(null)
    } catch {
      setFormError('Could not save the line. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const closeDelete = useCallback(() => {
    if (deleting) return
    setPendingDelete(null)
    setDeleteError('')
  }, [deleting])

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    setDeleteError('')
    try {
      await routesApi.remove(pendingDelete.id)
      setLines((current) => current.filter((line) => line.id !== pendingDelete.id))
      setNotice(`Deleted “${pendingDelete.name}”`)
      setPendingDelete(null)
    } catch {
      setDeleteError('Could not delete the line. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppLayout title="Config Line">
      <section className="entry-content">
        <div className="entries-heading">
          <div className="page-heading">
            <h1>Config Line</h1>
          </div>
          <button className="entry-submit add-entry-button" onClick={openNew}>
            <Plus size={17} /> Add line
          </button>
        </div>

        <div className="entries-card">
          <div className="entries-toolbar">
            <div className="entries-count">
              <strong>{lines.length}</strong> {lines.length === 1 ? 'line' : 'lines'}
            </div>
            {notice && <span className="entry-status" role="status"><Check size={15} className="icon icon--green" /> {notice}</span>}
            <div className="entries-tools">
              <button className="icon-button" aria-label="Refresh lines" onClick={() => void load()}><RefreshCw size={17} className="icon icon--teal" /></button>
            </div>
          </div>

          {loading ? (
            <div className="entries-state"><span className="loader" /> Loading lines…</div>
          ) : loadError ? (
            <div className="entries-state entry-error">{loadError}</div>
          ) : lines.length === 0 ? (
            <div className="entries-state">
              <div className="empty-state-icon icon-chip icon-chip--teal"><Route size={24} /></div>
              <strong>No route lines yet</strong>
              <span>Click “Add line” to set up the stations a cabinet moves through.</span>
            </div>
          ) : (
            <div className="route-list">
              {lines.map((line) => (
                <section key={line.id} className="route-line" aria-label={line.name}>
                  <header className="route-line-header">
                    <span className="icon-chip icon-chip--teal"><Route size={17} /></span>
                    <div className="group-title">
                      <h2>{line.name}</h2>
                      <p>
                        {line.steps.length} {line.steps.length === 1 ? 'step' : 'steps'} ·{' '}
                        {line.updatedAt ? `Updated ${formatDateTime(line.updatedAt)}` : `Created ${formatDateTime(line.createdAt)}`}
                        {!line.updatedAt && line.createdBy && ` by ${line.createdBy}`}
                      </p>
                    </div>
                    <div className="row-actions">
                      <button className="icon-button row-action row-action--edit" aria-label={`Edit ${line.name}`} title="Edit" onClick={() => openEdit(line)}>
                        <Pencil size={16} />
                      </button>
                      <button className="icon-button row-action row-action--delete" aria-label={`Delete ${line.name}`} title="Delete" onClick={() => setPendingDelete(line)}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </header>

                  <ol className="route-flow">
                    {line.steps.map((step, index) => (
                      <li key={step.id} className="route-station">
                        <span className="route-station-num">{index + 1}</span>
                        <span className="route-station-name">{step.name}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </div>

        {editor && (
          <Modal title={editor.line ? 'Edit route line' : 'Add route line'} eyebrow="CONFIG LINE" onClose={closeEditor}>
            <form className="route-form" onSubmit={(event) => void saveLine(event)} noValidate>
              <label className="entry-field">
                <span>Line name<span className="required-mark">*</span></span>
                <input
                  autoFocus
                  maxLength={60}
                  value={editor.name}
                  placeholder="e.g. Cabinet assembly line"
                  onChange={(event) => { setEditor({ ...editor, name: event.target.value }); setFormError('') }}
                />
              </label>

              <div className="entry-field">
                <span>Steps, in order</span>
                <ol className="route-step-list">
                  {editor.steps.map((step, index) => (
                    <li key={step.id} className="route-step-row">
                      <span className="route-station-num">{index + 1}</span>
                      <input
                        value={step.name}
                        maxLength={80}
                        placeholder="Step name"
                        aria-label={`Step ${index + 1} name`}
                        onChange={(event) => updateSteps((steps) => steps.map((item) => (item.id === step.id ? { ...item, name: event.target.value } : item)))}
                      />
                      <button type="button" className="icon-button" aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => moveStep(index, -1)}>
                        <ArrowUp size={15} />
                      </button>
                      <button type="button" className="icon-button" aria-label={`Move step ${index + 1} down`} disabled={index === editor.steps.length - 1} onClick={() => moveStep(index, 1)}>
                        <ArrowDown size={15} />
                      </button>
                      <button type="button" className="icon-button row-action row-action--delete" aria-label={`Remove step ${index + 1}`} onClick={() => updateSteps((steps) => steps.filter((item) => item.id !== step.id))}>
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ol>
                <button type="button" className="entry-cancel route-add-step" onClick={() => updateSteps((steps) => [...steps, newStep()])}>
                  <Plus size={15} /> Add step
                </button>
              </div>

              <div className="entry-form-footer">
                {formError ? <p className="entry-status entry-error" role="alert">{formError}</p> : <span />}
                <div className="entry-form-actions">
                  <button className="entry-cancel" type="button" onClick={closeEditor} disabled={saving}>Cancel</button>
                  <button className="entry-submit" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save line'}</button>
                </div>
              </div>
            </form>
          </Modal>
        )}

        {pendingDelete && (
          <Modal title="Delete this line?" onClose={closeDelete}>
            <div className="delete-dialog">
              <p>
                Route line <strong>{pendingDelete.name}</strong> and its {pendingDelete.steps.length}{' '}
                {pendingDelete.steps.length === 1 ? 'step' : 'steps'} will be deleted.
              </p>
              {deleteError && <p className="entry-status entry-error" role="alert">{deleteError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={closeDelete} disabled={deleting}>Cancel</button>
                <button className="entry-submit danger-button" type="button" onClick={() => void confirmDelete()} disabled={deleting}>
                  <Trash2 size={16} /> {deleting ? 'Deleting…' : 'Delete line'}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </AppLayout>
  )
}
