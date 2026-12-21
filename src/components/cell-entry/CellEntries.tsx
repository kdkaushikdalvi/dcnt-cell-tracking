import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, ClipboardList, Pencil, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import Modal from '../Modal'
import CellEntryForm from './CellEntryForm'
import ImportEntriesModal from './ImportEntriesModal'
import { entriesApi, groupsApi } from '../../services/api'
import { formatDateTime, formatReading } from '../../lib/format'
import type { CellGroup, ProductionEntry, ProductionEntryDraft } from '../../types'

const COLUMNS = ['Cell Code', 'Voltage', 'IR', 'Date']

const PAGE_SIZES = [10, 25, 50]

/** Page numbers to show, with null for a gap: 1 … 4 5 6 … 12 */
function pageList(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages = new Set([1, total, current - 1, current, current + 1])
  const sorted = [...pages].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const out: (number | null)[] = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null)
    out.push(n)
  })
  return out
}

export default function CellEntries() {
  const [entries, setEntries] = useState<ProductionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<ReactNode>('')
  const [importOpen, setImportOpen] = useState(false)
  // Delete all: wipes every cell entry and cell group once the user confirms.
  const [wipeOpen, setWipeOpen] = useState(false)
  const [wiping, setWiping] = useState(false)
  const [wipeError, setWipeError] = useState('')
  const closeImport = useCallback(() => setImportOpen(false), [])
  const [pendingDelete, setPendingDelete] = useState<ProductionEntry | null>(null)
  const [viewingEntry, setViewingEntry] = useState<ProductionEntry | null>(null)
  const [editingEntry, setEditingEntry] = useState(false)
  // Opened straight into edit from the row action: Cancel closes instead of returning to details.
  const [editFromRow, setEditFromRow] = useState(false)
  const [editDraft, setEditDraft] = useState<ProductionEntryDraft | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  // Make group: pick cells with checkboxes, then name the group.
  const [groups, setGroups] = useState<CellGroup[]>([])

  const loadEntries = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [entryList, groupList] = await Promise.all([entriesApi.list(), groupsApi.list()])
      setEntries(entryList)
      setGroups(groupList)
    } catch {
      setLoadError('Could not load cell entries. Is the local database running? (npm run server)')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadEntries() }, [loadEntries])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => { setNotice(''); setLastAddedId(null) }, 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const closeModal = useCallback(() => setModalOpen(false), [])

  function handleSaved(entry: ProductionEntry) {
    setEntries((current) => [entry, ...current])
    setLastAddedId(entry.id)
    setNotice('Entry added')
    setQuery('')
    setModalOpen(false)
  }

  function handleImported(created: ProductionEntry[], updated: ProductionEntry[]) {
    const byId = new Map(updated.map((entry) => [entry.id, entry]))
    setEntries((current) => [...[...created].reverse(), ...current.map((entry) => byId.get(entry.id) ?? entry)])
    const parts = [
      created.length && `${created.length} ${created.length === 1 ? 'entry' : 'entries'} imported`,
      updated.length && `${updated.length} updated with test results`,
    ].filter(Boolean)
    setNotice(parts.join(' · ') || 'Nothing imported')
    setQuery('')
    setImportOpen(false)
  }

  const closeWipe = useCallback(() => {
    if (wiping) return
    setWipeOpen(false)
    setWipeError('')
  }, [wiping])

  async function deleteAllData() {
    setWiping(true)
    setWipeError('')
    try {
      await Promise.all(groups.map((group) => groupsApi.remove(group.id)))
      setGroups([])
      // One request per entry (json-server has no bulk delete); sequential keeps db.json writes orderly.
      for (const entry of entries) {
        await entriesApi.remove(entry.id)
        setEntries((current) => current.filter((item) => item.id !== entry.id))
      }
      setNotice('All cell entries and groups deleted')
      setWipeOpen(false)
    } catch {
      setWipeError('Could not delete everything. Some data may remain; is the local database running? (npm run server)')
      void loadEntries()
    } finally {
      setWiping(false)
    }
  }

  const closeDeleteDialog = useCallback(() => {
    if (deleting) return
    setPendingDelete(null)
    setDeleteError('')
  }, [deleting])

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    setDeleteError('')
    try {
      await entriesApi.remove(pendingDelete.id)
      setEntries((current) => current.filter((entry) => entry.id !== pendingDelete.id))
      setNotice('Entry deleted')
      setPendingDelete(null)
    } catch {
      setDeleteError('Could not delete the entry. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  function startEditing(entry: ProductionEntry) {
    setEditDraft({
      cell: entry.cell,
      chemistry: entry.chemistry,
      cellType: entry.cellType,
      make: entry.make,
      testingPersonEmployeeCode: entry.testingPersonEmployeeCode,
      helper: entry.helper,
    })
    setEditError('')
    setEditingEntry(true)
  }

  function openView(entry: ProductionEntry) {
    setEditingEntry(false)
    setEditFromRow(false)
    setViewingEntry(entry)
  }

  function openEdit(entry: ProductionEntry) {
    setViewingEntry(entry)
    setEditFromRow(true)
    startEditing(entry)
  }

  function closeDetails() {
    setViewingEntry(null)
    setEditingEntry(false)
    setEditFromRow(false)
    setEditDraft(null)
    setEditError('')
  }

  function cancelEdit() {
    if (editFromRow) return closeDetails()
    setEditingEntry(false)
    setEditError('')
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!viewingEntry || !editDraft) return
    setSavingEdit(true)
    setEditError('')
    try {
      const updated = await entriesApi.update(viewingEntry.id, editDraft)
      setEntries((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      setNotice(`Entry ${updated.cell} updated`)
      if (editFromRow) {
        closeDetails()
      } else {
        setViewingEntry(updated)
        setEditingEntry(false)
      }
    } catch {
      setEditError('Could not save changes. Please try again.')
    } finally {
      setSavingEdit(false)
    }
  }

  // Cells already in a group have moved to Cell Groups and leave this list.
  const visibleEntries = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return entries
    return entries.filter((entry) =>
      [entry.cell, entry.chemistry, entry.cellType, entry.make, entry.testingPersonEmployeeCode, entry.helper]
        .some((value) => value.toLowerCase().includes(term)),
    )
  }, [entries, query])

  const pageCount = Math.max(1, Math.ceil(visibleEntries.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageStart = (currentPage - 1) * pageSize
  const pageEntries = visibleEntries.slice(pageStart, pageStart + pageSize)

  // Back to the first page whenever the result set changes.
  useEffect(() => { setPage(1) }, [query, pageSize])

  return (
    <section className="entry-content">
      <div className="entries-heading">
        <div className="page-heading">
          <h1>Cell Entry</h1>
        </div>
        <div className="entries-heading-actions">
          <button className="entry-cancel delete-all-button" onClick={() => setWipeOpen(true)} disabled={!entries.length && !groups.length} title={entries.length || groups.length ? 'Delete every cell entry and group' : 'There is no data to delete'}><Trash2 size={18} /> Delete all data</button>
          <button className="entry-cancel import-data-button" onClick={() => setImportOpen(true)}><Upload size={18} /> Import data</button>
          <button className="entry-submit add-entry-button" onClick={() => setModalOpen(true)}><Plus size={18} /> Add cell entry</button>
        </div>
      </div>

      <div className="entries-card">
        <div className="entries-toolbar">
          <div className="entries-count"><strong>{visibleEntries.length}</strong> {visibleEntries.length === 1 ? 'cell' : 'cells'}</div>
          {notice && <span className="entry-status" role="status"><Check size={15} className="icon icon--green" /> {notice}</span>}
          <div className="entries-tools">
            <label className="entries-search">
              <Search size={16} className="icon icon--blue" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search cells…" aria-label="Search cell entries" />
            </label>
            <button className="icon-button" aria-label="Refresh list" onClick={() => void loadEntries()}><RefreshCw size={17} className="icon icon--teal" /></button>
          </div>
        </div>

        {loading ? (
          <div className="entries-state"><span className="loader" /> Loading entries…</div>
        ) : loadError ? (
          <div className="entries-state entry-error">{loadError}</div>
        ) : visibleEntries.length === 0 ? (
          <div className="entries-state">
            <div className="empty-state-icon icon-chip icon-chip--blue"><ClipboardList size={24} /></div>
            <strong>{entries.length ? 'No cells to show' : 'No cells yet'}</strong>
            <span>{entries.length ? <>See them in <Link to="/cell-groups">Cell Groups</Link>, or add a new cell.</> : 'Click “Add cell entry” to add the first one.'}</span>
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="entries-state">No cells match “{query}”.</div>
        ) : (
          <div className="entries-table-wrap">
            <table className="entries-table">
              <thead><tr>{COLUMNS.map((label) => <th key={label}>{label}</th>)}<th className="cell-actions">Action</th></tr></thead>
              <tbody>{pageEntries.map((entry) => (
                <tr key={entry.id} className={`entry-row ${entry.id === lastAddedId ? 'row-new' : ''}`} onClick={() => openView(entry)} tabIndex={0} aria-label={`View details for cell ${entry.cell}`}>
                  <td className="cell-strong">{entry.cell}</td>
                  <td className={entry.voltage == null ? 'cell-empty' : 'cell-reading'}>{formatReading(entry.voltage, 'V')}</td>
                  <td className={entry.ir == null ? 'cell-empty' : 'cell-reading'}>{formatReading(entry.ir, 'mO')}</td>
                  <td>{formatDateTime(entry.dateTime)}</td>
                  <td className="cell-actions"><div className="row-actions">
                    <button className="icon-button row-action row-action--edit" aria-label={`Edit entry ${entry.cell}`} title="Edit" onClick={(event) => { event.stopPropagation(); openEdit(entry) }}><Pencil size={16} /></button>
                    <button className="icon-button row-action row-action--delete" aria-label={`Delete entry ${entry.cell}`} title="Delete" onClick={(event) => { event.stopPropagation(); setPendingDelete(entry) }}><Trash2 size={16} /></button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}

        {!loading && !loadError && visibleEntries.length > 0 && (
          <div className="entries-pagination">
            <span className="pagination-info">
              Showing <strong>{pageStart + 1}–{pageStart + pageEntries.length}</strong> of <strong>{visibleEntries.length}</strong>
            </span>
            <label className="pagination-size">
              Rows per page
              <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <nav className="pagination-pages" aria-label="Table pages">
              <button type="button" className="page-button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                <ChevronLeft size={16} />
              </button>
              {pageList(currentPage, pageCount).map((n, i) => n == null
                ? <span key={`gap-${i}`} className="page-gap">…</span>
                : (
                  <button key={n} type="button" className={`page-button ${n === currentPage ? 'page-current' : ''}`} aria-current={n === currentPage ? 'page' : undefined} onClick={() => setPage(n)}>
                    {n}
                  </button>
                ))}
              <button type="button" className="page-button" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                <ChevronRight size={16} />
              </button>
            </nav>
          </div>
        )}
      </div>

      {modalOpen && (
        <Modal title="Add cell entry" onClose={closeModal}>
          <CellEntryForm onSaved={handleSaved} onCancel={closeModal} />
        </Modal>
      )}

      {wipeOpen && (
        <Modal title="Delete all data?" onClose={closeWipe}>
          <form className="delete-dialog" onSubmit={(event) => { event.preventDefault(); void deleteAllData() }}>
            <p>
              This permanently removes <strong>all {entries.length} cell {entries.length === 1 ? 'entry' : 'entries'}</strong> (including cells in groups)
              and <strong>all {groups.length} cell {groups.length === 1 ? 'group' : 'groups'}</strong>. Users and route configuration are kept. This cannot be undone.
            </p>
            {wipeError && <p className="entry-status entry-error" role="alert">{wipeError}</p>}
            <div className="entry-form-actions">
              <button className="entry-cancel" type="button" onClick={closeWipe} disabled={wiping}>Cancel</button>
              <button className="entry-submit danger-button" type="submit" disabled={wiping}>
                <Trash2 size={16} /> {wiping ? 'Deleting…' : 'Delete all data'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {importOpen && (
        <ImportEntriesModal existingEntries={entries} onImported={handleImported} onClose={closeImport} />
      )}

      {pendingDelete && (
        <Modal title="Delete this entry?" onClose={closeDeleteDialog}>
          <div className="delete-dialog">
            <p>
              Cell <strong>{pendingDelete.cell}</strong> ({pendingDelete.chemistry} · {pendingDelete.cellType} · {pendingDelete.make}),
              added {formatDateTime(pendingDelete.dateTime)}, will be permanently removed. This cannot be undone.
            </p>
            {deleteError && <p className="entry-status entry-error" role="alert">{deleteError}</p>}
            <div className="entry-form-actions">
              <button className="entry-cancel" type="button" onClick={closeDeleteDialog} disabled={deleting}>Cancel</button>
              <button className="entry-submit danger-button" type="button" onClick={() => void confirmDelete()} disabled={deleting}>
                <Trash2 size={16} /> {deleting ? 'Deleting…' : 'Delete entry'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {viewingEntry && (
        <Modal title={editingEntry ? 'Edit cell entry' : 'Cell entry details'} eyebrow="CELL ENTRY" onClose={closeDetails}>
          {editingEntry && editDraft ? (
            <form className="entry-edit-form" onSubmit={(event) => void saveEdit(event)}>
              <label className="entry-field"><span>Cell</span><input required value={editDraft.cell} onChange={(event) => setEditDraft({ ...editDraft, cell: event.target.value })} /></label>
              <label className="entry-field"><span>Chemistry</span><select value={editDraft.chemistry} onChange={(event) => setEditDraft({ ...editDraft, chemistry: event.target.value as ProductionEntryDraft['chemistry'] })}><option value="LFP">LFP</option><option value="NMC">NMC</option></select></label>
              <label className="entry-field"><span>Cell Type</span><select value={editDraft.cellType} onChange={(event) => setEditDraft({ ...editDraft, cellType: event.target.value as ProductionEntryDraft['cellType'] })}><option value="100">100</option><option value="150">150</option><option value="230">230</option><option value="314">314</option></select></label>
              <label className="entry-field"><span>Make</span><select value={editDraft.make} onChange={(event) => setEditDraft({ ...editDraft, make: event.target.value as ProductionEntryDraft['make'] })}><option value="EVE">EVE</option><option value="GP">GP</option></select></label>
              <label className="entry-field"><span>Testing Person / Employee Code</span><input required value={editDraft.testingPersonEmployeeCode} onChange={(event) => setEditDraft({ ...editDraft, testingPersonEmployeeCode: event.target.value })} /></label>
              <label className="entry-field"><span>Helper</span><input value={editDraft.helper} onChange={(event) => setEditDraft({ ...editDraft, helper: event.target.value })} /></label>
              {editError && <p className="entry-status entry-error" role="alert">{editError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={cancelEdit} disabled={savingEdit}>Cancel</button>
                <button className="entry-submit" type="submit" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button>
              </div>
            </form>
          ) : (
            <>
              <dl className="entry-details">
                <div><dt>Cell</dt><dd>{viewingEntry.cell}</dd></div>
                <div><dt>Chemistry</dt><dd>{viewingEntry.chemistry}</dd></div>
                <div><dt>Cell Type</dt><dd>{viewingEntry.cellType}</dd></div>
                <div><dt>Make</dt><dd>{viewingEntry.make}</dd></div>
                <div><dt>Testing Person / Employee Code</dt><dd>{viewingEntry.testingPersonEmployeeCode}</dd></div>
                <div><dt>Helper</dt><dd>{viewingEntry.helper || '—'}</dd></div>
                <div><dt>Voltage</dt><dd>{formatReading(viewingEntry.voltage, 'V')}</dd></div>
                <div><dt>IR</dt><dd>{formatReading(viewingEntry.ir, 'mΩ')}</dd></div>
                <div><dt>Date and Time</dt><dd>{formatDateTime(viewingEntry.dateTime)}</dd></div>
              </dl>
              {viewingEntry.testResult && (
                <>
                  <h3 className="entry-details-heading">Charge/discharge test</h3>
                  <dl className="entry-details">
                    <div><dt>Capacity</dt><dd>{formatReading(viewingEntry.testResult.capacityAh, 'Ah')}</dd></div>
                    <div><dt>Energy</dt><dd>{formatReading(viewingEntry.testResult.energyWh, 'Wh')}</dd></div>
                    <div><dt>End voltage</dt><dd>{formatReading(viewingEntry.testResult.endVoltage, 'V')}</dd></div>
                    <div><dt>Cabinet / Channel</dt><dd>{viewingEntry.testResult.cabinet || '—'} / {viewingEntry.testResult.channel || '—'}</dd></div>
                    <div><dt>Test started</dt><dd>{viewingEntry.testResult.startedAt ? formatDateTime(viewingEntry.testResult.startedAt) : '—'}</dd></div>
                    <div><dt>Test ended</dt><dd>{viewingEntry.testResult.endedAt ? formatDateTime(viewingEntry.testResult.endedAt) : '—'}</dd></div>
                    <div><dt>Step</dt><dd>{viewingEntry.testResult.step}</dd></div>
                    <div><dt>Source file</dt><dd>{viewingEntry.testResult.sourceFile}</dd></div>
                  </dl>
                </>
              )}
              {viewingEntry.traceability && (
                <>
                  <h3 className="entry-details-heading">Line traceability</h3>
                  <dl className="entry-details">
                    <div><dt>Grade</dt><dd>{viewingEntry.traceability.grade || '—'}</dd></div>
                    <div><dt>NG reasons</dt><dd>{viewingEntry.traceability.ngReasons || '—'}</dd></div>
                    <div><dt>Thickness</dt><dd>{formatReading(viewingEntry.traceability.thickness, 'mm')} ({viewingEntry.traceability.thicknessResult || '—'})</dd></div>
                    <div><dt>Testing pressure</dt><dd>{formatReading(viewingEntry.traceability.testingPressure, '')}</dd></div>
                    <div><dt>Laser terminal</dt><dd>{viewingEntry.traceability.laserResult || '—'}</dd></div>
                    <div><dt>OCV / IR</dt><dd>{formatReading(viewingEntry.traceability.ocv, 'V')} / {formatReading(viewingEntry.traceability.ir, 'mΩ')} ({viewingEntry.traceability.ocvIrResult || '—'})</dd></div>
                    <div><dt>OCV-IR tested</dt><dd>{viewingEntry.traceability.ocvIrAt ? formatDateTime(viewingEntry.traceability.ocvIrAt) : '—'}</dd></div>
                    <div><dt>Graded on conveyor</dt><dd>{viewingEntry.traceability.gradeAt ? formatDateTime(viewingEntry.traceability.gradeAt) : '—'}</dd></div>
                    <div><dt>Source file</dt><dd>{viewingEntry.traceability.sourceFile}</dd></div>
                  </dl>
                </>
              )}
              <div className="entry-form-actions entry-detail-actions"><button className="entry-submit" type="button" onClick={() => startEditing(viewingEntry)}>Edit</button></div>
            </>
          )}
        </Modal>
      )}
    </section>
  )
}
