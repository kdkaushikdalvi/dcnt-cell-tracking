import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, Layers, Pencil, Plus, RefreshCw, ScanLine, Search, Trash2, X } from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/Modal'
import CellDetails from '../components/cell-entry/CellDetails'
import CellEntryForm from '../components/cell-entry/CellEntryForm'
import CameraScanner from '../components/cell-entry/CameraScanner'
import { entriesApi, modulesApi, scansApi } from '../services/api'
import { formatDateTime, formatReading } from '../lib/format'
import type { ModuleRecord, ProductionEntry } from '../types'
import { DATABASE_HINT } from '../lib/firebase'

interface ModuleCard {
  code: string
  cells: ProductionEntry[]
  ngCount: number
  /** Latest grading conveyor time among its cells. */
  lastGradedAt?: string
}

/** A cell is NG when the line graded it NG or it never got a grade (it left the line before grading). */
const isNg = (entry: ProductionEntry) => !entry.traceability?.grade || /^ng$/i.test(entry.traceability.grade)

/** The `modules` record a module should have; keeps the first createdAt. */
function toRecord(module: ModuleCard, previous: ModuleRecord | undefined, now: string): ModuleRecord {
  const packs = new Set(module.cells.map((cell) => cell.packCode).filter(Boolean))
  const packCode = packs.size === 1 ? [...packs][0] : undefined
  return {
    id: modulesApi.idFor(module.code),
    code: module.code,
    cellIds: module.cells.map((cell) => cell.id),
    cellCodes: module.cells.map((cell) => cell.cell),
    cellCount: module.cells.length,
    ...(packCode && { packCode }),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  }
}

const sameRecord = (a: ModuleRecord, b: ModuleRecord) =>
  a.code === b.code && a.packCode === b.packCode && a.cellIds.join('|') === b.cellIds.join('|')

export default function ModulesPage() {
  const [entries, setEntries] = useState<ProductionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [scanEnabled, setScanEnabled] = useState(false)
  const [scannedCells, setScannedCells] = useState<string[]>([])
  const [moduleCode, setModuleCode] = useState('')
  const [awaitingModuleCode, setAwaitingModuleCode] = useState(false)
  // A scanned code that has no cell entry yet, being added through the form.
  const [addingCell, setAddingCell] = useState<string | null>(null)
  const [creatingModule, setCreatingModule] = useState(false)
  const [scanCursor, setScanCursor] = useState(0)
  const [viewingCell, setViewingCell] = useState<ProductionEntry | null>(null)
  const [editingModule, setEditingModule] = useState<ModuleCard | null>(null)
  const [moduleCodeDraft, setModuleCodeDraft] = useState('')
  const [savingModuleCode, setSavingModuleCode] = useState(false)
  const [moduleCodeError, setModuleCodeError] = useState('')
  const [editCodeScannerOpen, setEditCodeScannerOpen] = useState(false)
  // One module (its trash button) or every module (Delete all).
  const [pendingRemove, setPendingRemove] = useState<ModuleCard[] | null>(null)
  // True while a module delete runs. Deleting a module only unlinks its cells; the cells are kept.
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')
  // Stored `modules` records by id; null until read (or if reading failed, which pauses syncing).
  const savedModules = useRef<Map<string, ModuleRecord> | null>(null)
  // Syncs run one after another so a record is never created twice.
  const syncQueue = useRef<Promise<void>>(Promise.resolve())

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [loadedEntries, records] = await Promise.all([
        entriesApi.list(),
        modulesApi.list().catch(() => null),
      ])
      // Wait for any running sync so it does not write against the fresh records.
      await syncQueue.current
      savedModules.current = records && new Map(records.map((record) => [record.id, record]))
      if (!records) setNotice('Could not read module records; they will not be updated.')
      setEntries(loadedEntries)
    } catch {
      setLoadError(`Could not load modules. ${DATABASE_HINT}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!scanEnabled) return
    const timer = window.setInterval(async () => {
      try {
        const scans = await scansApi.after(scanCursor)
        if (!scans.length) return
        setScanCursor(Math.max(...scans.map((scan) => scan.createdAt)))
        const values = scans.map((scan) => scan.value.trim()).filter(Boolean)
        if (awaitingModuleCode && values.length) {
          setModuleCode(values[0])
          setAwaitingModuleCode(false)
          values.shift()
        }
        if (values.length) setScannedCells((current) => [...new Set([...current, ...values])])
      } catch { setNotice('Could not read scanner. Check that the server is running.') }
    }, 500)
    return () => window.clearInterval(timer)
  }, [scanEnabled, scanCursor, awaitingModuleCode])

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

  // Keep one `modules` record per module, matching the cells' module codes: created, renamed,
  // deleted and imported modules all update their records here.
  useEffect(() => {
    if (loading) return
    syncQueue.current = syncQueue.current.then(async () => {
      const saved = savedModules.current
      if (!saved) return
      const now = new Date().toISOString()
      const wanted = new Map(modules.map((module) => {
        const id = modulesApi.idFor(module.code)
        return [id, toRecord(module, saved.get(id), now)]
      }))
      try {
        for (const [id, record] of wanted) {
          const previous = saved.get(id)
          if (previous && sameRecord(previous, record)) continue
          saved.set(id, await modulesApi.save(record, Boolean(previous)))
        }
        for (const id of [...saved.keys()]) {
          if (wanted.has(id)) continue
          await modulesApi.remove(id)
          saved.delete(id)
        }
      } catch {
        setNotice('Could not update module records. Refresh to retry.')
      }
    })
  }, [modules, loading])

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

  async function createModuleFromScans() {
    const cells = entries.filter((entry) => scannedCells.includes(entry.cell) && !entry.moduleCode)
    if (!cells.length) { setNotice('Scanned cells are not available for a new module.'); return }
    setCreatingModule(true)
    const code = moduleCode.trim() || 'MOD-' + Date.now()
    try {
      const changed: ProductionEntry[] = []
      for (const cell of cells) changed.push(await entriesApi.update(cell.id, { cell: cell.cell, chemistry: cell.chemistry, cellType: cell.cellType, make: cell.make, testingPersonEmployeeCode: cell.testingPersonEmployeeCode, helper: cell.helper, moduleCode: code }))
      setEntries((current) => current.map((entry) => changed.find((item) => item.id === entry.id) ?? entry))
      setScannedCells([])
      setModuleCode('')
      setScanEnabled(false)
      setNotice('Module ' + code + ' created with ' + changed.length + ' cells')
    } catch { setNotice('Could not create the module. Please try again.') }
    finally { setCreatingModule(false) }
  }

  async function saveModuleCode() {
    if (!editingModule) return
    const nextCode = moduleCodeDraft.trim()
    if (!nextCode) { setModuleCodeError('Enter a module code.'); return }
    if (modules.some((module) => module.code.toLowerCase() === nextCode.toLowerCase() && module.code !== editingModule.code)) {
      setModuleCodeError('That module code is already in use.')
      return
    }
    setSavingModuleCode(true)
    setModuleCodeError('')
    try {
      const changed: ProductionEntry[] = []
      for (const cell of editingModule.cells) {
        changed.push(await entriesApi.update(cell.id, { cell: cell.cell, chemistry: cell.chemistry, cellType: cell.cellType, make: cell.make, testingPersonEmployeeCode: cell.testingPersonEmployeeCode, helper: cell.helper, moduleCode: nextCode }))
      }
      setEntries((current) => current.map((entry) => changed.find((item) => item.id === entry.id) ?? entry))
      setEditingModule(null)
      setNotice(`Module code changed to ${nextCode}`)
    } catch { setModuleCodeError('Could not update the module code. Please retry.') }
    finally { setSavingModuleCode(false) }
  }

  // Scanned codes that already exist as a cell entry, and those that don't yet.
  const entryByCell = useMemo(() => new Map(entries.map((entry) => [entry.cell.trim(), entry])), [entries])
  const matchedScans = scannedCells.flatMap((cell) => entryByCell.get(cell) ?? [])
  const unmatchedScans = scannedCells.filter((cell) => !entryByCell.has(cell))

  const closeCell = useCallback(() => setViewingCell(null), [])
  const closeAddCell = useCallback(() => setAddingCell(null), [])

  const closeRemove = useCallback(() => {
    if (removing) return
    setPendingRemove(null)
    setRemoveError('')
  }, [removing])

  async function confirmRemove() {
    if (!pendingRemove) return
    setRemoving(true)
    setRemoveError('')
    // Skip cells already unlinked, so retrying after a partial failure only touches what is left.
    const stillLinked = new Set(entries.filter((entry) => entry.moduleCode).map((entry) => entry.id))
    const cells = pendingRemove.flatMap((module) => module.cells).filter((cell) => stillLinked.has(cell.id))
    const what = pendingRemove.length === 1 ? `Module ${pendingRemove[0].code}` : `All ${pendingRemove.length} modules`
    try {
      // One request per cell (json-server has no bulk update); sequential keeps db.json writes orderly.
      for (const cell of cells) {
        const updated = await entriesApi.clearModule(cell.id)
        setEntries((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
      }
      setNotice(`${what} deleted; the cells stay in Sorted Cells`)
      setPendingRemove(null)
    } catch {
      setRemoveError('Could not delete everything. Some cells may still be linked; please try again.')
    } finally {
      setRemoving(false)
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
            <button className="entry-cancel" onClick={() => { setScanCursor(Date.now()); setScannedCells([]); setModuleCode(''); setAwaitingModuleCode(false); setScanEnabled((enabled) => !enabled) }}><ScanLine size={18} /> {scanEnabled ? 'Disable scanning' : 'Enable scanning'}</button>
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
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search modules or cells..." aria-label="Search modules" />
              </label>
              <button className="icon-button" aria-label="Refresh modules" onClick={() => void load()}><RefreshCw size={17} className="icon icon--teal" /></button>
            </div>
          </div>

          {scanEnabled && <div className="scanner-session">
            <button className="entry-submit scanner-create-module" onClick={() => void createModuleFromScans()} disabled={!scannedCells.length || creatingModule}><Plus size={18} /> {creatingModule ? 'Creating...' : 'Create Module'}</button>
            <strong>Scanner enabled</strong><span>Open the iPhone scanner and scan cells one by one. Scanned cells turn green here. {scannedCells.length} scanned.</span><Link to="/wireless-scanner" target="_blank" rel="noreferrer">Open phone scanner</Link>
            <label className="scanner-module-code"><span>Module code</span><input value={moduleCode} onChange={(event) => setModuleCode(event.target.value)} placeholder="Scan or enter module code" /><button type="button" className="entry-cancel" onClick={() => setAwaitingModuleCode(true)} disabled={awaitingModuleCode}><ScanLine size={15} /> {awaitingModuleCode ? 'Scan module code now…' : 'Scan module code'}</button></label>
            {matchedScans.length > 0 && (
              <div className="entries-table-wrap scanner-table">
                <table className="entries-table">
                  <thead><tr><th>Cell code</th><th>Voltage</th><th>IR</th><th>Date</th><th className="cell-actions">Action</th></tr></thead>
                  <tbody>{matchedScans.map((entry) => (
                    <tr key={entry.id} className="entry-row" tabIndex={0} aria-label={`View details for cell ${entry.cell}`} onClick={() => setViewingCell(entry)} onKeyDown={(event) => { if (event.key === 'Enter') setViewingCell(entry) }}>
                      <td className="cell-strong">{entry.cell}</td>
                      <td className={(entry.voltage ?? entry.traceability?.ocv) == null ? 'cell-empty' : 'cell-reading'}>{formatReading(entry.voltage ?? entry.traceability?.ocv, 'V')}</td>
                      <td className={(entry.ir ?? entry.traceability?.ir) == null ? 'cell-empty' : 'cell-reading'}>{formatReading(entry.ir ?? entry.traceability?.ir, 'mΩ')}</td>
                      <td>{formatDateTime(entry.dateTime)}</td>
                      <td className="cell-actions"><div className="row-actions">
                        <button className="icon-button row-action row-action--delete" aria-label={`Remove ${entry.cell} from the scan list`} title="Remove from scan list" onClick={(event) => { event.stopPropagation(); setScannedCells((current) => current.filter((cell) => cell !== entry.cell.trim())) }}><X size={16} /></button>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {unmatchedScans.map((cell) => <div className="scanner-cell-row unknown" key={cell}><span>{cell}<small>Not in cell entries</small></span><button type="button" onClick={() => setAddingCell(cell)}><Plus size={15} /> Add new cell entry</button></div>)}
          </div>}
          {loading ? (
            <div className="entries-state"><span className="loader" /> Loading modules…</div>
          ) : loadError ? (
            <div className="entries-state entry-error">{loadError}</div>
          ) : modules.length === 0 ? (
            <div className="entries-state">
              <div className="empty-state-icon icon-chip icon-chip--pink"><Layers size={24} /></div>
              <strong>No modules yet</strong>
              <span>Enable scanning, scan cells with your iPhone, then choose Create Module.</span>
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
                        <h2><span>{module.code}</span><button type="button" className="icon-button row-action row-action--edit" aria-label={`Edit module code ${module.code}`} title="Edit module code" onClick={() => { setEditingModule(module); setModuleCodeDraft(module.code); setModuleCodeError('') }}><Pencil size={15} /></button></h2>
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
                                <th>Cell code</th>
                                <th>Voltage</th>
                                <th>IR</th>
                                <th>Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {module.cells.map((cell, index) => (
                                <tr key={cell.id} className="entry-row" tabIndex={0} aria-label={`View details for cell ${cell.cell}`} onClick={() => setViewingCell(cell)} onKeyDown={(event) => { if (event.key === 'Enter') setViewingCell(cell) }}>
                                  <td className="cell-num">{index + 1}</td>
                                  <td className="cell-strong">{cell.cell}</td>
                                  <td className={(cell.voltage ?? cell.traceability?.ocv) == null ? 'cell-empty' : 'cell-reading'}>{formatReading(cell.voltage ?? cell.traceability?.ocv, 'V')}</td>
                                  <td className={(cell.ir ?? cell.traceability?.ir) == null ? 'cell-empty' : 'cell-reading'}>{formatReading(cell.ir ?? cell.traceability?.ir, 'mΩ')}</td>
                                  <td>{formatDateTime(cell.dateTime)}</td>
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

        {addingCell !== null && (
          <Modal title="Add cell entry" eyebrow="SCANNED CELL" onClose={closeAddCell}>
            <CellEntryForm
              initialCell={addingCell}
              onCancel={closeAddCell}
              onSaved={(entry) => {
                setEntries((current) => [entry, ...current])
                setAddingCell(null)
                setNotice('Cell ' + entry.cell + ' added')
              }}
            />
          </Modal>
        )}
        {viewingCell && (
          <Modal title="Cell details" eyebrow={viewingCell.moduleCode ?? 'MODULE'} onClose={closeCell}>
            <CellDetails entry={viewingCell} />
          </Modal>
        )}

        {editingModule && (
          <Modal title="Edit module code" eyebrow="MODULE" onClose={() => { if (!savingModuleCode) setEditingModule(null) }}>
            <form className="entry-edit-form" onSubmit={(event) => { event.preventDefault(); void saveModuleCode() }}>
              <label className="entry-field"><span>Module code</span><input autoFocus required value={moduleCodeDraft} onChange={(event) => setModuleCodeDraft(event.target.value)} /></label>
              <p className="scanner-edit-help">This changes the module code for all {editingModule.cells.length} cells in this module.</p>
              {moduleCodeError && <p className="entry-status entry-error" role="alert">{moduleCodeError}</p>}
              <div className="entry-form-actions"><button className="entry-cancel" type="button" onClick={() => setEditingModule(null)} disabled={savingModuleCode}>Cancel</button><button className="entry-cancel" type="button" onClick={() => setEditCodeScannerOpen(true)} disabled={savingModuleCode}><ScanLine size={16} /> Scan code</button><button className="entry-submit" type="submit" disabled={savingModuleCode}>{savingModuleCode ? 'Saving…' : 'Save code'}</button></div>
            </form>
            {editCodeScannerOpen && <CameraScanner eyebrow="MODULE CODE" help="Scan the replacement module code." onDetected={(value) => { setModuleCodeDraft(value); setEditCodeScannerOpen(false) }} onClose={() => setEditCodeScannerOpen(false)} />}
          </Modal>
        )}

        {pendingRemove && (
          <Modal title={pendingRemove.length === 1 ? 'Delete this module?' : 'Delete all modules?'} onClose={closeRemove}>
            <div className="delete-dialog">
              <p>
                {(() => {
                  const cellCount = pendingRemove.reduce((sum, module) => sum + module.cells.length, 0)
                  const cellText = <strong>{cellCount} {cellCount === 1 ? 'cell' : 'cells'}</strong>
                  return pendingRemove.length === 1
                    ? <>This deletes module <strong>{pendingRemove[0].code}</strong>. Its {cellText} are kept in Sorted Cells with all their results.</>
                    : <>This deletes <strong>all {pendingRemove.length} modules</strong>. Their {cellText} are kept in Sorted Cells with all their results.</>
                })()}
              </p>
              {removeError && <p className="entry-status entry-error" role="alert">{removeError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={closeRemove} disabled={removing}>Cancel</button>
                <button className="entry-submit danger-button" type="button" onClick={() => void confirmRemove()} disabled={removing}>
                  <Trash2 size={16} /> {removing ? 'Deleting…' : pendingRemove.length === 1 ? 'Delete module' : 'Delete all'}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </AppLayout>
  )
}
