import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Layers, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/Modal'
import ImportEntriesModal from '../components/cell-entry/ImportEntriesModal'
import { entriesApi } from '../services/api'
import { formatDateTime } from '../lib/format'
import type { ProductionEntry } from '../types'

interface ModuleCard {
  code: string
  cells: ProductionEntry[]
  ngCount: number
  /** Latest grading conveyor time among its cells. */
  lastGradedAt?: string
}

/** A cell is NG when the line graded it NG or it never got a grade (it left the line before grading). */
const isNg = (entry: ProductionEntry) => !entry.traceability?.grade || /^ng$/i.test(entry.traceability.grade)

export default function ModulesPage() {
  const [entries, setEntries] = useState<ProductionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [importOpen, setImportOpen] = useState(false)
  // One module (its trash button) or every module (Delete all).
  const [pendingRemove, setPendingRemove] = useState<ModuleCard[] | null>(null)
  // Which action is running: unlink keeps the cells, delete removes them for good.
  const [removing, setRemoving] = useState<'unlink' | 'delete' | null>(null)
  const [removeError, setRemoveError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setEntries(await entriesApi.list())
    } catch {
      setLoadError('Could not load modules. Is the local database running? (npm run server)')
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

  // Modules are the cells' module codes; newest module (latest grading) first.
  const modules = useMemo(() => {
    const byCode = new Map<string, ProductionEntry[]>()
    for (const entry of entries) {
      if (!entry.moduleCode) continue
      byCode.set(entry.moduleCode, [...(byCode.get(entry.moduleCode) ?? []), entry])
    }
    return [...byCode].map(([code, cells]): ModuleCard => {
      const sorted = [...cells].sort((a, b) => (a.traceability?.thicknessAt ?? '').localeCompare(b.traceability?.thicknessAt ?? ''))
      const graded = cells.map((cell) => cell.traceability?.gradeAt).filter((at): at is string => Boolean(at)).sort()
      return { code, cells: sorted, ngCount: cells.filter(isNg).length, lastGradedAt: graded[graded.length - 1] }
    }).sort((a, b) => (b.lastGradedAt ?? '').localeCompare(a.lastGradedAt ?? '') || a.code.localeCompare(b.code))
  }, [entries])

  const visibleModules = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return modules
    return modules.filter((module) => module.code.toLowerCase().includes(term)
      || module.cells.some((cell) => cell.cell.toLowerCase().includes(term)))
  }, [modules, query])

  const totalCells = modules.reduce((sum, module) => sum + module.cells.length, 0)

  function toggleCollapsed(code: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  function handleImported(created: ProductionEntry[], updated: ProductionEntry[], failedCells: string[]) {
    const byId = new Map(updated.map((entry) => [entry.id, entry]))
    setEntries((current) => [...[...created].reverse(), ...current.map((entry) => byId.get(entry.id) ?? entry)])
    const parts = [
      created.length && `${created.length} ${created.length === 1 ? 'cell' : 'cells'} added`,
      updated.length && `${updated.length} updated`,
      failedCells.length && `${failedCells.length} could not be saved: import the file again`,
    ].filter(Boolean)
    setNotice(parts.join(' · ') || 'Nothing imported')
    setQuery('')
    setImportOpen(false)
  }

  const closeImport = useCallback(() => setImportOpen(false), [])

  const closeRemove = useCallback(() => {
    if (removing) return
    setPendingRemove(null)
    setRemoveError('')
  }, [removing])

  async function confirmRemove(action: 'unlink' | 'delete') {
    if (!pendingRemove) return
    setRemoving(action)
    setRemoveError('')
    // Skip cells already gone, so retrying after a partial failure does not trip over them.
    const remaining = new Set(entries.map((entry) => entry.id))
    const cells = pendingRemove.flatMap((module) => module.cells).filter((cell) => remaining.has(cell.id))
    const what = pendingRemove.length === 1 ? `Module ${pendingRemove[0].code}` : `All ${pendingRemove.length} modules`
    try {
      // One request per cell (json-server has no bulk update/delete); sequential keeps db.json writes orderly.
      for (const cell of cells) {
        if (action === 'delete') {
          await entriesApi.remove(cell.id)
          setEntries((current) => current.filter((entry) => entry.id !== cell.id))
        } else {
          const updated = await entriesApi.clearModule(cell.id)
          setEntries((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
        }
      }
      setNotice(action === 'delete'
        ? `${what} and ${cells.length} ${cells.length === 1 ? 'cell' : 'cells'} deleted`
        : `${what} removed; the cells stay in Cell Entry`)
      setPendingRemove(null)
    } catch {
      setRemoveError(action === 'delete'
        ? 'Could not delete everything. Some cells may remain; please try again.'
        : 'Could not remove everything. Some cells may still be linked; please try again.')
    } finally {
      setRemoving(null)
    }
  }

  return (
    <AppLayout title="Modules">
      <section className="entry-content">
        <div className="entries-heading">
          <div className="page-heading">
            <h1>Modules</h1>
          </div>
          <div className="entries-heading-actions">
            <button className="entry-cancel delete-all-button" onClick={() => setPendingRemove(modules)} disabled={!modules.length} title={modules.length ? 'Delete every module' : 'There are no modules to delete'}><Trash2 size={18} /> Delete all</button>
            <button className="entry-submit add-entry-button" onClick={() => setImportOpen(true)}><Upload size={18} /> Import data</button>
          </div>
        </div>

        <div className="entries-card groups-card">
          <div className="entries-toolbar">
            <div className="entries-count">
              <strong>{modules.length}</strong> {modules.length === 1 ? 'module' : 'modules'} · {totalCells} {totalCells === 1 ? 'cell' : 'cells'}
            </div>
            {notice && <span className="entry-status" role="status"><Check size={15} className="icon icon--green" /> {notice}</span>}
            <div className="entries-tools">
              <label className="entries-search">
                <Search size={16} className="icon icon--blue" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search modules or cells…" aria-label="Search modules" />
              </label>
              <button className="icon-button" aria-label="Refresh modules" onClick={() => void load()}><RefreshCw size={17} className="icon icon--teal" /></button>
            </div>
          </div>

          {loading ? (
            <div className="entries-state"><span className="loader" /> Loading modules…</div>
          ) : loadError ? (
            <div className="entries-state entry-error">{loadError}</div>
          ) : modules.length === 0 ? (
            <div className="entries-state">
              <div className="empty-state-icon icon-chip icon-chip--pink"><Layers size={24} /></div>
              <strong>No modules yet</strong>
              <span>Click “Import module report” and choose the line’s module traceability report (.xls).</span>
            </div>
          ) : visibleModules.length === 0 ? (
            <div className="entries-state">No modules match “{query}”.</div>
          ) : (
            <div className="group-list">
              {visibleModules.map((module) => {
                const isCollapsed = !expanded.has(module.code)
                const bodyId = `module-body-${module.code}`
                return (
                  <section key={module.code} className={`group-section ${isCollapsed ? 'is-collapsed' : ''}`} aria-label={`Module ${module.code}`}>
                    <header className="group-section-header">
                      <button
                        type="button"
                        className="group-collapse"
                        aria-expanded={!isCollapsed}
                        aria-controls={bodyId}
                        aria-label={isCollapsed ? `Show cells in ${module.code}` : `Hide cells in ${module.code}`}
                        onClick={() => toggleCollapsed(module.code)}
                      >
                        <ChevronDown size={18} />
                      </button>
                      <span className="icon-chip icon-chip--pink"><Layers size={17} /></span>

                      <div className="group-title">
                        <h2>{module.code}</h2>
                        <p>
                          <span className={`grade-pill ${module.ngCount ? 'grade-pill--ng' : 'grade-pill--ok'}`}>{module.ngCount ? `${module.ngCount} NG` : 'All OK'}</span>
                          {module.lastGradedAt && ` Last graded ${formatDateTime(module.lastGradedAt)}`}
                        </p>
                      </div>

                      <dl className="group-stats">
                        <div><dt>Cells</dt><dd>{module.cells.length}</dd></div>
                      </dl>

                      <div className="row-actions">
                        <button className="icon-button row-action row-action--delete" aria-label={`Delete module ${module.code}`} title="Delete module" onClick={() => setPendingRemove([module])}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </header>

                    <div className="group-section-body" id={bodyId}>
                      <div className="group-section-inner">
                        <div className="entries-table-wrap">
                          <table className="entries-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Cell</th>
                              </tr>
                            </thead>
                            <tbody>
                              {module.cells.map((cell, index) => (
                                <tr key={cell.id}>
                                  <td className="cell-num">{index + 1}</td>
                                  <td className="cell-strong">{cell.cell}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </div>

        {importOpen && (
          <ImportEntriesModal existingEntries={entries} variant="modules" onImported={handleImported} onClose={closeImport} />
        )}

        {pendingRemove && (
          <Modal title={pendingRemove.length === 1 ? 'Delete this module?' : 'Delete all modules?'} onClose={closeRemove}>
            <div className="delete-dialog">
              <p>
                {(() => {
                  const cellCount = pendingRemove.reduce((sum, module) => sum + module.cells.length, 0)
                  const cellText = <strong>{cellCount} {cellCount === 1 ? 'cell' : 'cells'}</strong>
                  return pendingRemove.length === 1
                    ? <><strong>Delete module</strong> permanently removes module <strong>{pendingRemove[0].code}</strong> and its {cellText}, with all their results. This cannot be undone.</>
                    : <><strong>Delete all</strong> permanently removes <strong>all {pendingRemove.length} modules</strong> and their {cellText}, with all their results. Cells not in a module are kept. This cannot be undone.</>
                })()}
              </p>
              <p>
                To keep the cells in Cell Entry and only drop the {pendingRemove.length === 1 ? 'module' : 'modules'}, choose <strong>Keep cells</strong>.
              </p>
              {removeError && <p className="entry-status entry-error" role="alert">{removeError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={closeRemove} disabled={removing != null}>Cancel</button>
                <button className="entry-cancel" type="button" onClick={() => void confirmRemove('unlink')} disabled={removing != null}>
                  {removing === 'unlink' ? 'Removing…' : 'Keep cells'}
                </button>
                <button className="entry-submit danger-button" type="button" onClick={() => void confirmRemove('delete')} disabled={removing != null}>
                  <Trash2 size={16} /> {removing === 'delete' ? 'Deleting…' : pendingRemove.length === 1 ? 'Delete module' : 'Delete all'}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </AppLayout>
  )
}
