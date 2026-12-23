import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Package, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/Modal'
import ImportEntriesModal from '../components/cell-entry/ImportEntriesModal'
import CellDetails from '../components/cell-entry/CellDetails'
import { entriesApi } from '../services/api'
import { formatDateTime } from '../lib/format'
import type { ProductionEntry } from '../types'
import { DATABASE_HINT } from '../lib/firebase'

interface PackModule {
  code: string
  cells: ProductionEntry[]
  ngCount: number
}

interface PackCard {
  code: string
  modules: PackModule[]
  cells: ProductionEntry[]
  ngCount: number
  /** Latest grading conveyor time among its cells. */
  lastGradedAt?: string
}

/** A cell is NG when the line graded it NG or it never got a grade (it left the line before grading). */
const isNg = (entry: ProductionEntry) => !entry.traceability?.grade || /^ng$/i.test(entry.traceability.grade)

const byThicknessTime = (a: ProductionEntry, b: ProductionEntry) =>
  (a.traceability?.thicknessAt ?? '').localeCompare(b.traceability?.thicknessAt ?? '')

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export default function PacksPage() {
  const [entries, setEntries] = useState<ProductionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [importOpen, setImportOpen] = useState(false)
  const [viewingCell, setViewingCell] = useState<ProductionEntry | null>(null)
  // One pack (its trash button) or every pack (Delete all).
  const [pendingRemove, setPendingRemove] = useState<PackCard[] | null>(null)
  // Which action is running: unlink keeps the cells and modules, delete removes the cells for good.
  const [removing, setRemoving] = useState<'unlink' | 'delete' | null>(null)
  const [removeError, setRemoveError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setEntries(await entriesApi.list())
    } catch {
      setLoadError(`Could not load packs. ${DATABASE_HINT}`)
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

  // Packs are the cells' pack codes, split into their modules; newest pack (latest grading) first.
  const packs = useMemo(() => {
    const byCode = new Map<string, ProductionEntry[]>()
    for (const entry of entries) {
      if (!entry.packCode) continue
      byCode.set(entry.packCode, [...(byCode.get(entry.packCode) ?? []), entry])
    }
    return [...byCode].map(([code, cells]): PackCard => {
      const byModule = new Map<string, ProductionEntry[]>()
      for (const cell of cells) {
        const key = cell.moduleCode ?? ''
        byModule.set(key, [...(byModule.get(key) ?? []), cell])
      }
      const modules = [...byModule].map(([moduleCode, moduleCells]): PackModule => ({
        code: moduleCode,
        cells: [...moduleCells].sort(byThicknessTime),
        ngCount: moduleCells.filter(isNg).length,
      })).sort((a, b) => a.code.localeCompare(b.code))
      const graded = cells.map((cell) => cell.traceability?.gradeAt).filter((at): at is string => Boolean(at)).sort()
      return {
        code,
        modules,
        cells: modules.flatMap((module) => module.cells),
        ngCount: cells.filter(isNg).length,
        lastGradedAt: graded[graded.length - 1],
      }
    }).sort((a, b) => (b.lastGradedAt ?? '').localeCompare(a.lastGradedAt ?? '') || a.code.localeCompare(b.code))
  }, [entries])

  const visiblePacks = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return packs
    return packs.filter((pack) => pack.code.toLowerCase().includes(term)
      || pack.modules.some((module) => module.code.toLowerCase().includes(term))
      || pack.cells.some((cell) => cell.cell.toLowerCase().includes(term)))
  }, [packs, query])

  const totalModules = packs.reduce((sum, pack) => sum + pack.modules.length, 0)
  const totalCells = packs.reduce((sum, pack) => sum + pack.cells.length, 0)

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
      created.length && `${plural(created.length, 'cell', 'cells')} added`,
      updated.length && `${updated.length} updated`,
      failedCells.length && `${failedCells.length} could not be saved: import the file again`,
    ].filter(Boolean)
    setNotice(parts.join(' · ') || 'Nothing imported')
    setQuery('')
    setImportOpen(false)
  }

  const closeImport = useCallback(() => setImportOpen(false), [])
  const closeCell = useCallback(() => setViewingCell(null), [])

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
    const cells = pendingRemove.flatMap((pack) => pack.cells).filter((cell) => remaining.has(cell.id))
    const what = pendingRemove.length === 1 ? `Pack ${pendingRemove[0].code}` : `All ${pendingRemove.length} packs`
    try {
      // One request per cell (json-server has no bulk update/delete); sequential keeps db.json writes orderly.
      for (const cell of cells) {
        if (action === 'delete') {
          await entriesApi.remove(cell.id)
          setEntries((current) => current.filter((entry) => entry.id !== cell.id))
        } else {
          const updated = await entriesApi.clearPack(cell.id)
          setEntries((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
        }
      }
      setNotice(action === 'delete'
        ? `${what} and ${plural(cells.length, 'cell', 'cells')} deleted`
        : `${what} removed; the cells and modules are kept`)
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
    <AppLayout title="Battery Pack">
      <section className="entry-content">
        <div className="entries-heading">
          <div className="page-heading">
            <h1>Battery Pack</h1>
          </div>
          <div className="entries-heading-actions">
            <button className="entry-cancel delete-all-button" onClick={() => setPendingRemove(packs)} disabled={!packs.length} title={packs.length ? 'Delete every pack' : 'There are no packs to delete'}><Trash2 size={18} /> Delete all</button>
            <button className="entry-submit add-entry-button" onClick={() => setImportOpen(true)}><Upload size={18} /> Import data</button>
          </div>
        </div>

        <div className="entries-card groups-card">
          <div className="entries-toolbar">
            <div className="entries-count">
              <strong>{packs.length}</strong> {packs.length === 1 ? 'pack' : 'packs'} · {plural(totalModules, 'module', 'modules')} · {plural(totalCells, 'cell', 'cells')}
            </div>
            {notice && <span className="entry-status" role="status"><Check size={15} className="icon icon--green" /> {notice}</span>}
            <div className="entries-tools">
              <label className="entries-search">
                <Search size={16} className="icon icon--blue" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search packs..." aria-label="Search packs, modules, and cells" />
              </label>
              <button className="icon-button" aria-label="Refresh packs" onClick={() => void load()}><RefreshCw size={17} className="icon icon--teal" /></button>
            </div>
          </div>

          {loading ? (
            <div className="entries-state"><span className="loader" /> Loading packs…</div>
          ) : loadError ? (
            <div className="entries-state entry-error">{loadError}</div>
          ) : packs.length === 0 ? (
            <div className="entries-state">
              <div className="empty-state-icon icon-chip icon-chip--orange"><Package size={24} /></div>
              <strong>No packs yet</strong>
              <span>Click “Import data” and choose the line’s pack traceability report (with a Pack Code column).</span>
            </div>
          ) : visiblePacks.length === 0 ? (
            <div className="entries-state">No packs match “{query}”.</div>
          ) : (
            <div className="group-list">
              {visiblePacks.map((pack) => {
                const isCollapsed = !expanded.has(pack.code)
                const bodyId = `pack-body-${pack.code}`
                return (
                  <section key={pack.code} className={`group-section ${isCollapsed ? 'is-collapsed' : ''}`} aria-label={`Pack ${pack.code}`}>
                    <header className="group-section-header">
                      <button
                        type="button"
                        className="group-collapse"
                        aria-expanded={!isCollapsed}
                        aria-controls={bodyId}
                        aria-label={isCollapsed ? `Show modules in ${pack.code}` : `Hide modules in ${pack.code}`}
                        onClick={() => toggleCollapsed(pack.code)}
                      >
                        <ChevronDown size={18} />
                      </button>
                      <span className="icon-chip icon-chip--orange"><Package size={17} /></span>

                      <div className="group-title">
                        <h2>{pack.code}</h2>
                        <p>
                          <span className={`grade-pill ${pack.ngCount ? 'grade-pill--ng' : 'grade-pill--ok'}`}>{pack.ngCount ? `${pack.ngCount} NG` : 'All OK'}</span>
                          {pack.lastGradedAt && ` Last graded ${formatDateTime(pack.lastGradedAt)}`}
                        </p>
                      </div>

                      <dl className="group-stats">
                        <div><dt>Modules</dt><dd>{pack.modules.length}</dd></div>
                        <div><dt>Cells</dt><dd>{pack.cells.length}</dd></div>
                      </dl>

                      <div className="row-actions">
                        <button className="icon-button row-action row-action--delete" aria-label={`Delete pack ${pack.code}`} title="Delete pack" onClick={() => setPendingRemove([pack])}>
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
                                <th>Module</th>
                                <th>#</th>
                                <th>Cell</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pack.modules.map((module) => module.cells.map((cell, index) => (
                                <tr key={cell.id} className="entry-row" tabIndex={0} aria-label={`View details for cell ${cell.cell}`} onClick={() => setViewingCell(cell)} onKeyDown={(event) => { if (event.key === 'Enter') setViewingCell(cell) }}>
                                  {index === 0 && (
                                    <td className="cell-strong cell-group-label" rowSpan={module.cells.length} onClick={(event) => event.stopPropagation()}>
                                      {module.code || '—'}
                                      <div>
                                        <span className={`grade-pill ${module.ngCount ? 'grade-pill--ng' : 'grade-pill--ok'}`}>{module.ngCount ? `${module.ngCount} NG` : 'All OK'}</span>
                                      </div>
                                    </td>
                                  )}
                                  <td className="cell-num">{index + 1}</td>
                                  <td>{cell.cell}</td>
                                </tr>
                              )))}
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

        {viewingCell && (
          <Modal title="Cell details" eyebrow={viewingCell.packCode ?? 'BATTERY PACK'} onClose={closeCell}>
            <CellDetails entry={viewingCell} />
          </Modal>
        )}

        {importOpen && (
          <ImportEntriesModal existingEntries={entries} variant="packs" onImported={handleImported} onClose={closeImport} />
        )}

        {pendingRemove && (
          <Modal title={pendingRemove.length === 1 ? 'Delete this pack?' : 'Delete all packs?'} onClose={closeRemove}>
            <div className="delete-dialog">
              <p>
                {(() => {
                  const cellCount = pendingRemove.reduce((sum, pack) => sum + pack.cells.length, 0)
                  const cellText = <strong>{plural(cellCount, 'cell', 'cells')}</strong>
                  return pendingRemove.length === 1
                    ? <><strong>Delete pack</strong> permanently removes pack <strong>{pendingRemove[0].code}</strong> and its {cellText}, with all their results. This cannot be undone.</>
                    : <><strong>Delete all</strong> permanently removes <strong>all {pendingRemove.length} packs</strong> and their {cellText}, with all their results. Cells not in a pack are kept. This cannot be undone.</>
                })()}
              </p>
              <p>
                To keep the cells and their modules and only drop the {pendingRemove.length === 1 ? 'pack' : 'packs'}, choose <strong>Keep cells</strong>.
              </p>
              {removeError && <p className="entry-status entry-error" role="alert">{removeError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={closeRemove} disabled={removing != null}>Cancel</button>
                <button className="entry-cancel" type="button" onClick={() => void confirmRemove('unlink')} disabled={removing != null}>
                  {removing === 'unlink' ? 'Removing…' : 'Keep cells'}
                </button>
                <button className="entry-submit danger-button" type="button" onClick={() => void confirmRemove('delete')} disabled={removing != null}>
                  <Trash2 size={16} /> {removing === 'delete' ? 'Deleting…' : pendingRemove.length === 1 ? 'Delete pack' : 'Delete all'}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </AppLayout>
  )
}
