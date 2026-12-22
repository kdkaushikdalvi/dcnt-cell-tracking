import { useEffect, useState, type FormEvent } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { entriesApi } from '../../services/api'
import { getSession } from '../../lib/session'
import CameraScanner, { readCodeFromImage } from './CameraScanner'
import type { ProductionEntry, ProductionEntryDraft } from '../../types'

const emptyEntry: ProductionEntryDraft = {
  cell: '',
  chemistry: 'LFP',
  cellType: '100',
  make: 'EVE',
  testingPersonEmployeeCode: '',
  helper: '',
}

interface CellEntryFormProps {
  onSaved: (entry: ProductionEntry) => void
  onCancel: () => void
  /** Pre-fills the Cell field, e.g. with a code scanned on the grading screen. */
  initialCell?: string
}

export default function CellEntryForm({ onSaved, onCancel, initialCell = '' }: CellEntryFormProps) {
  // Testing person is always the logged-in user's employee code.
  const [form, setForm] = useState<ProductionEntryDraft>(() => ({ ...emptyEntry, cell: initialCell, testingPersonEmployeeCode: getSession()?.empcode ?? '' }))
  const [error, setError] = useState('')
  const [scanStatus, setScanStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)

  useEffect(() => {
    let active = true
    let cursor = Date.now()
    const poll = async () => {
      try {
        const scansUrl = import.meta.env.DEV
          ? `/api/scans?createdAt_gte=${cursor + 1}`
          : `/api/scans?after=${cursor}`
        const response = await fetch(scansUrl)
        if (!response.ok) return
        const scans = await response.json() as Array<{ value: string, createdAt: number }>
        if (!active || scans.length === 0) return
        cursor = Math.max(cursor, ...scans.map((scan) => scan.createdAt))
        acceptScannedValue(scans[scans.length - 1].value)
      } catch { /* The phone inbox is optional when running an older server. */ }
    }
    const timer = window.setInterval(() => { void poll() }, 800)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  function setField<K extends keyof ProductionEntryDraft>(key: K, value: ProductionEntryDraft[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const empcode = getSession()?.empcode
    if (!empcode) {
      setError('Your session has expired. Please log in again.')
      return
    }
    setSaving(true)
    try {
      const entry = await entriesApi.create({ ...form, testingPersonEmployeeCode: empcode })
      onSaved(entry)
    } catch {
      setError('Could not submit the entry. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  function acceptScannedValue(value: string) {
    setField('cell', value)
    window.dispatchEvent(new CustomEvent('cell-code-scanned', { detail: value }))
    setScanStatus('Cell filled from code.')
    setCameraOpen(false)
  }

  async function scanImage(file: File | undefined) {
    if (!file) return
    setScanStatus('Reading code…')
    try {
      const value = await readCodeFromImage(file)
      if (value) acceptScannedValue(value)
      else setScanStatus('No QR code or barcode found in that image.')
    } catch {
      setScanStatus('Could not read that image. Try a clearer QR code or barcode image.')
    }
  }

  return (
    <>
      <form className="entry-form entry-form-modal" onSubmit={handleSubmit}>
        <div className="entry-form-grid entry-form-layout">
          <div className="entry-field field-full cell-entry-field"><label htmlFor="cell-value">Cell <RequiredMark /></label>
            <div className="cell-input-row"><input id="cell-value" value={form.cell} onChange={(event) => setField('cell', event.target.value)} placeholder="Enter cell or scan a code" required />
            <div className="cell-scan-actions"><button type="button" className="scan-button" title="Scan a QR code or barcode with the camera" onClick={() => { setScanStatus(''); setCameraOpen(true) }}><Camera size={17} className="icon icon--blue" /><span>Scan</span></button><label className="scan-button" htmlFor="cell-barcode-image" title="Attach a photo of a QR code or barcode"><ImagePlus size={17} className="icon icon--purple" /><span>Attach</span></label><input id="cell-barcode-image" className="file-input-hidden" type="file" accept="image/*" onChange={(event) => { void scanImage(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /></div></div>
            {scanStatus && <span className={`scan-message ${scanStatus.startsWith('No ') || scanStatus.startsWith('Could not') ? 'scan-error' : ''}`} role="status">{scanStatus}</span>}
          </div>
          <label className="entry-field field-third"><span>Chemistry <RequiredMark /></span>
            <select required value={form.chemistry} onChange={(event) => setField('chemistry', event.target.value as ProductionEntryDraft['chemistry'])}>
              <option value="LFP">LFP</option>
              <option value="NMC">NMC</option>
            </select>
          </label>
          <label className="entry-field field-third"><span>Cell Type <RequiredMark /></span>
            <select required value={form.cellType} onChange={(event) => setField('cellType', event.target.value as ProductionEntryDraft['cellType'])}>
              <option value="100">100</option>
              <option value="150">150</option>
              <option value="230">230</option>
              <option value="314">314</option>
            </select>
          </label>
          <label className="entry-field field-third"><span>Make <RequiredMark /></span>
            <select required value={form.make} onChange={(event) => setField('make', event.target.value as ProductionEntryDraft['make'])}>
              <option value="EVE">EVE</option>
              <option value="GP">GP</option>
            </select>
          </label>
          <label className="entry-field field-half"><span>Testing Person / Employee Code <RequiredMark /></span>
            <input className="input-locked" value={form.testingPersonEmployeeCode} readOnly aria-readonly="true" title="Filled from your login" />
          </label>
          <label className="entry-field field-half"><span>Helper <span className="optional-tag">(optional)</span></span>
            <input value={form.helper} onChange={(event) => setField('helper', event.target.value)} placeholder="Enter helper name" />
          </label>
        </div>
        <div className="entry-form-footer">
          {error ? <p className="entry-status entry-error" role="alert">{error}</p> : <span />}
          <div className="entry-form-actions">
            <button className="entry-cancel" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="entry-submit" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save entry'}</button>
          </div>
        </div>
      </form>
      {cameraOpen && <CameraScanner onDetected={acceptScannedValue} onClose={() => setCameraOpen(false)} />}
    </>
  )
}

function RequiredMark() {
  return <span className="required-mark" aria-hidden="true">*</span>
}

