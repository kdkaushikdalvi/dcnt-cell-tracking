import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Boxes, Check, ChevronDown, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/Modal'
import { entriesApi, groupsApi } from '../services/api'
import { formatDateTime, formatRange, formatReading } from '../lib/format'
import type { CellGroup, ProductionEntry } from '../types'
import { DATABASE_HINT } from '../lib/firebase'

export default function CellGroupsPage() {
  const [groups, setGroups] = useState<CellGroup[]>([])
  const [entries, setEntries] = useState<ProductionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  // Rename in place: one group at a time.
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState('')
  const [pendingUngroup, setPendingUngroup] = useState<CellGroup | null>(null)
  const [ungrouping, setUngrouping] = useState(false)
  const [ungroupError, setUngroupError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [groupList, entryList] = await Promise.all([groupsApi.list(), entriesApi.list()])
      setGroups(groupList)
      setEntries(entryList)
    } catch {
      setLoadError(`Could not load cell groups. ${DATABASE_HINT}`)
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

  const entriesById = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries])

  // Each group with its cells; cells deleted since grouping are skipped.
  const groupCards = useMemo(() => {
    const term = query.trim().toLowerCase()
    return groups
      .map((group) => ({
        group,
        cells: group.entryIds.map((id) => entriesById.get(id)).filter((entry): entry is ProductionEntry => Boolean(entry)),
      }))
      .filter(({ group, cells }) => !term
        || group.name.toLowerCase().includes(term)
        || cells.some((cell) => cell.cell.toLowerCase().includes(term)))
  }, [groups, entriesById, query])

  const totalCells = groups.reduce((sum, group) => sum + group.entryIds.filter((id) => entriesById.has(id)).length, 0)

  function toggleCollapsed(id: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function startRename(group: CellGroup) {
    setRenamingId(group.id)
    setRenameValue(group.name)
    setRenameError('')
  }

  async function saveRename(event: FormEvent<HTMLFormElement>, group: CellGroup) {
    event.preventDefault()
    const name = renameValue.trim().replace(/\s+/g, ' ')
    if (!name) return setRenameError('Enter a name.')
    if (name === group.name) return setRenamingId(null)
    if (groups.some((other) => other.id !== group.id && other.name.toLowerCase() === name.toLowerCase())) {
      return setRenameError('That name is already used.')
    }
    try {
      const updated = await groupsApi.rename(group.id, name)
      setGroups((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      setRenamingId(null)
      setNotice(`Renamed to “${updated.name}”`)
    } catch {
      setRenameError('Could not rename. Try again.')
    }
  }

  const closeUngroup = useCallback(() => {
    if (ungrouping) return
    setPendingUngroup(null)
    setUngroupError('')
  }, [ungrouping])

  async function confirmUngroup() {
    if (!pendingUngroup) return
    setUngrouping(true)
    setUngroupError('')
    try {
      await groupsApi.remove(pendingUngroup.id)
      setGroups((current) => current.filter((group) => group.id !== pendingUngroup.id))
      setNotice(`Group “${pendingUngroup.name}” removed; its cells are back in Sorted Cells`)
      setPendingUngroup(null)
    } catch {
      setUngroupError('Could not remove the group. Please try again.')
    } finally {
      setUngrouping(false)
    }
  }

  return (
    <AppLayout title="Cell Groups">
      <section className="entry-content">
        <div className="entries-heading">
          <div className="page-heading">
            <h1>Cell Groups</h1>
          </div>
        </div>

        <div className="entries-card groups-card">
          <div className="entries-toolbar">
            <div className="entries-count">
              <strong>{groups.length}</strong> {groups.length === 1 ? 'group' : 'groups'} · {totalCells} {totalCells === 1 ? 'cell' : 'cells'}
            </div>
            {notice && <span className="entry-status" role="status"><Check size={15} className="icon icon--green" /> {notice}</span>}
            <div className="entries-tools">
              <label className="entries-search">
                <Search size={16} className="icon icon--blue" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search groups or cells…" aria-label="Search cell groups" />
              </label>
              <button className="icon-button" aria-label="Refresh groups" onClick={() => void load()}><RefreshCw size={17} className="icon icon--teal" /></button>
            </div>
          </div>

          {loading ? (
            <div className="entries-state"><span className="loader" /> Loading groups…</div>
          ) : loadError ? (
            <div className="entries-state entry-error">{loadError}</div>
          ) : groups.length === 0 ? (
            <div className="entries-state">
              <div className="empty-state-icon icon-chip icon-chip--orange"><Boxes size={24} /></div>
              <strong>No groups yet</strong>
              <span>On <Link to="/">Sorted Cells</Link>, click “Make group”, select cells and create a group.</span>
            </div>
          ) : groupCards.length === 0 ? (
            <div className="entries-state">No groups match “{query}”.</div>
          ) : (
            <div className="group-list">
              {groupCards.map(({ group, cells }) => {
                const isCollapsed = !expanded.has(group.id)
                const bodyId = `group-body-${group.id}`
                return (
                  <section key={group.id} className={`group-section ${isCollapsed ? 'is-collapsed' : ''}`} aria-label={group.name}>
                    <header className="group-section-header">
                      <button
                        type="button"
                        className="group-collapse"
                        aria-expanded={!isCollapsed}
                        aria-controls={bodyId}
                        aria-label={isCollapsed ? `Show cells in ${group.name}` : `Hide cells in ${group.name}`}
                        onClick={() => toggleCollapsed(group.id)}
                      >
                        <ChevronDown size={18} />
                      </button>
                      <span className="icon-chip icon-chip--purple"><Boxes size={17} /></span>

                      <div className="group-title">
                        {renamingId === group.id ? (
                          <form className="group-rename" onSubmit={(event) => void saveRename(event, group)}>
                            <input
                              autoFocus
                              maxLength={60}
                              value={renameValue}
                              aria-label="Group name"
                              onChange={(event) => { setRenameValue(event.target.value); setRenameError('') }}
                              onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setRenamingId(null) } }}
                            />
                            <button type="submit" className="icon-button" aria-label="Save name"><Check size={16} className="icon icon--green" /></button>
                            <button type="button" className="icon-button" aria-label="Cancel rename" onClick={() => setRenamingId(null)}><X size={16} /></button>
                            {renameError && <span className="group-rename-error" role="alert">{renameError}</span>}
                          </form>
                        ) : (
                          <h2>{group.name}</h2>
                        )}
                        <p>Created {formatDateTime(group.createdAt)}{group.createdBy && ` by ${group.createdBy}`}</p>
                      </div>

                      <dl className="group-stats">
                        <div><dt>Cells</dt><dd>{cells.length}</dd></div>
                        <div><dt>Voltage</dt><dd>{formatRange(cells.map((cell) => cell.voltage), 'V')}</dd></div>
                        <div><dt>IR</dt><dd>{formatRange(cells.map((cell) => cell.ir), 'mΩ')}</dd></div>
                      </dl>

                      <div className="row-actions">
                        <button className="icon-button row-action row-action--edit" aria-label={`Rename ${group.name}`} title="Rename" onClick={() => startRename(group)}>
                          <Pencil size={16} />
                        </button>
                        <button className="icon-button row-action row-action--delete" aria-label={`Remove group ${group.name}`} title="Remove group" onClick={() => setPendingUngroup(group)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </header>

                    <div className="group-section-body" id={bodyId}>
                      <div className="group-section-inner">
                        {cells.length === 0 ? (
                          <p className="group-empty">The cells in this group have been deleted.</p>
                        ) : (
                          <div className="entries-table-wrap">
                            <table className="entries-table">
                              <thead>
                                <tr>
                                  <th>#</th>
                                  <th>Cell</th>
                                  <th>Chemistry</th>
                                  <th>Cell Type</th>
                                  <th>Make</th>
                                  <th>Voltage</th>
                                  <th>IR</th>
                                </tr>
                              </thead>
                              <tbody>
                                {cells.map((cell, index) => (
                                  <tr key={cell.id}>
                                    <td className="cell-num">{index + 1}</td>
                                    <td className="cell-strong">{cell.cell}</td>
                                    <td><span className="tag">{cell.chemistry}</span></td>
                                    <td>{cell.cellType}</td>
                                    <td>{cell.make}</td>
                                    <td className={cell.voltage == null ? 'cell-empty' : 'cell-reading'}>{formatReading(cell.voltage, 'V')}</td>
                                    <td className={cell.ir == null ? 'cell-empty' : 'cell-reading'}>{formatReading(cell.ir, 'mΩ')}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </div>

        {pendingUngroup && (
          <Modal title="Remove this group?" onClose={closeUngroup}>
            <div className="delete-dialog">
              <p>
                Group <strong>{pendingUngroup.name}</strong> will be removed. Its {pendingUngroup.entryIds.length}{' '}
                {pendingUngroup.entryIds.length === 1 ? 'cell goes' : 'cells go'} back to the Sorted Cells list — no cell data is deleted.
              </p>
              {ungroupError && <p className="entry-status entry-error" role="alert">{ungroupError}</p>}
              <div className="entry-form-actions">
                <button className="entry-cancel" type="button" onClick={closeUngroup} disabled={ungrouping}>Cancel</button>
                <button className="entry-submit danger-button" type="button" onClick={() => void confirmUngroup()} disabled={ungrouping}>
                  <Trash2 size={16} /> {ungrouping ? 'Removing…' : 'Remove group'}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </AppLayout>
  )
}
