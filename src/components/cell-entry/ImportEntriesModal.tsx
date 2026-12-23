import { useState, type ChangeEvent } from 'react'
import { CircleAlert, Download, FileUp, Upload } from 'lucide-react'
import { readSheet } from 'read-excel-file/browser'
import Modal from '../Modal'
import { entriesApi } from '../../services/api'
import { getSession } from '../../lib/session'
import type { ProductionEntry, ProductionEntryDraft, TestResult, TraceabilityResult } from '../../types'
import { DATABASE_HINT } from '../../lib/firebase'

const CHEMISTRIES = ['LFP', 'NMC'] as const
const CELL_TYPES = ['100', '150', '230', '314'] as const
const MAKES = ['EVE', 'GP'] as const

type Chemistry = ProductionEntryDraft['chemistry']
type CellType = ProductionEntryDraft['cellType']
type Make = ProductionEntryDraft['make']

const TEMPLATE = 'Cell,Chemistry,Cell Type,Make,Testing Person / Employee Code,Helper,Voltage,IR\n' +
  'CELL-0001,LFP,314,EVE,E1234,,3.25,0.18\n'

/** Header text (any case/spacing) → draft field, for the cell-entry table layout. */
const HEADER_ALIASES: Record<string, keyof ProductionEntryDraft> = {
  cell: 'cell', cellid: 'cell', barcode: 'cell',
  chemistry: 'chemistry',
  celltype: 'cellType', type: 'cellType',
  make: 'make',
  testingpersonemployeecode: 'testingPersonEmployeeCode', testingperson: 'testingPersonEmployeeCode', employeecode: 'testingPersonEmployeeCode', empcode: 'testingPersonEmployeeCode',
  helper: 'helper',
  voltage: 'voltage', v: 'voltage',
  ir: 'ir',
}

/** One row of the file, checked and ready to save (or skipped, with the reason). */
interface ParsedRow {
  line: number
  cell?: string
  /** Full entry for a cell-entry table row. */
  draft?: ProductionEntryDraft
  /** Results for a tester report row. */
  testResult?: TestResult
  /** Results for a traceability report row. */
  traceability?: TraceabilityResult
  /** Module report: the module this cell was built into. */
  moduleCode?: string
  /** Pack report: the pack this cell's module was built into. */
  packCode?: string
  /** Tester row whose barcode is already in the list: its results are attached to that entry. */
  existingId?: string
  error?: string
}

interface ParsedFile {
  /** 'module' is a traceability report with a Module Code column; 'pack' also has a Pack Code column. */
  kind: 'entries' | 'tester' | 'traceability' | 'module' | 'pack'
  rows: ParsedRow[]
  /** Module and pack reports: how many modules the file lists. */
  moduleCount?: number
  /** Pack report: how many packs the file lists. */
  packCount?: number
  /** Tester and traceability reports: cell type read from the barcodes (e.g. "…314AH…"), when they all agree. */
  detectedCellType?: CellType
  step?: string
}

type Grid = string[][]

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '')

/** Splits CSV (or tab-separated) text into rows, honouring quoted fields ("a, b" and "" escapes). */
function parseCsv(text: string, delimiter = ','): Grid {
  const rows: Grid = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0]
/** Real .xlsx workbooks are ZIP archives ("PK"). */
const ZIP_SIGNATURE = [0x50, 0x4b]

async function readGrid(file: File): Promise<Grid> {
  if (/\.csv$/i.test(file.name)) return parseCsv((await file.text()).replace(/^\uFEFF/, ''))
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  const isZip = ZIP_SIGNATURE.every((byte, i) => head[i] === byte)
  if (/\.xls$/i.test(file.name) || !isZip) {
    // The line's report software saves tab-separated text with an .xls (or .xlsx) name, not a real Excel workbook.
    if (OLE_SIGNATURE.every((byte, i) => head[i] === byte)) throw new Error('Old binary .xls workbook')
    return parseCsv((await file.text()).replace(/^\uFEFF/, ''), '\t')
  }
  const data = await readSheet(file)
  return data.map((row) => row.map((cell) => {
    if (cell == null) return ''
    if (cell instanceof Date) return cell.toISOString()
    return String(cell)
  }))
}

function pick<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return allowed.find((option) => option.toLowerCase() === value.trim().toLowerCase())
}

/** "Start time：12/17/2026 4:01:12 PM" or "2026-12-18 14:39:29" → ISO string (raw text if unreadable). */
function parseTesterDate(value: string): string | undefined {
  const text = value.replace(/^[^0-9]*[:：]\s*/, '').trim()
  if (!text) return undefined
  const date = new Date(/^\d{4}-\d{2}-\d{2} /.test(text) ? text.replace(' ', 'T') : text)
  return Number.isNaN(date.getTime()) ? text : date.toISOString()
}

function toNumber(value: string | undefined): number | undefined {
  if (value == null || value.trim() === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

/**
 * Charge/discharge tester report: row 1 has the column names (Cabinet, Channel, Barcode, …),
 * row 2 labels each test step ("6:(1-6) CC DChg"). Results come from the last discharge step.
 */
function isTesterReport(grid: Grid) {
  const header = grid[0]?.map(normalise) ?? []
  return header.includes('barcode') && header.includes('channel') && (grid[1] ?? []).some((cell) => /^\d+\s*:\s*\(/.test(cell))
}

function parseTesterReport(grid: Grid, fileName: string, existing: Map<string, ProductionEntry>): ParsedFile | string {
  const header = grid[0].map(normalise)
  const steps = grid[1]
  const col = (name: string, from = 0, to = header.length) => {
    for (let i = from; i < to; i++) if (header[i] === name) return i
    return -1
  }

  const stepStarts = steps.map((cell, i) => (/^\d+\s*:\s*\(/.test(cell) ? i : -1)).filter((i) => i >= 0)
  const dischargeStart = [...stepStarts].reverse().find((i) => /dchg/i.test(steps[i]))
  if (dischargeStart == null) return 'This report has no discharge (DChg) step to take the capacity from.'
  const dischargeEnd = stepStarts.find((i) => i > dischargeStart) ?? header.length

  const columns = {
    cabinet: col('cabinet'),
    channel: col('channel'),
    barcode: col('barcode'),
    start: col('starttime'),
    end: col('endtime'),
    capacity: col('capacityah', dischargeStart, dischargeEnd),
    energy: col('electricitywh', dischargeStart, dischargeEnd),
    endVoltage: col('endvoltagev', dischargeStart, dischargeEnd),
  }
  if (columns.capacity < 0) return `Could not find Capacity(Ah) for step “${steps[dischargeStart]}”.`

  const importedAt = new Date().toISOString()
  const seen = new Set<string>()
  const cellTypes = new Set<string>()
  const rows = grid.slice(2).map((cells, index): ParsedRow => {
    const line = index + 3
    const get = (i: number) => (i >= 0 ? (cells[i] ?? '').trim() : '')
    const cell = get(columns.barcode)
    if (!cell) return { line, error: 'Barcode is empty' }
    const key = cell.toLowerCase()
    if (seen.has(key)) return { line, cell, error: `${cell} appears twice in the file` }
    const capacityAh = toNumber(get(columns.capacity))
    if (capacityAh == null) return { line, cell, error: 'Capacity is missing' }
    seen.add(key)

    const typeMatch = cell.match(/(100|150|230|314)AH/i)
    cellTypes.add(typeMatch?.[1] ?? '')
    return {
      line,
      cell,
      existingId: existing.get(key)?.id,
      testResult: {
        cabinet: get(columns.cabinet),
        channel: get(columns.channel),
        startedAt: parseTesterDate(get(columns.start)),
        endedAt: parseTesterDate(get(columns.end)),
        step: steps[dischargeStart].trim(),
        capacityAh,
        // The tester signs discharge energy negative; store it as a magnitude like capacity.
        energyWh: (() => { const wh = toNumber(get(columns.energy)); return wh == null ? undefined : Math.abs(wh) })(),
        endVoltage: toNumber(get(columns.endVoltage)),
        sourceFile: fileName,
        importedAt,
      },
    }
  })

  const [onlyType] = cellTypes
  return {
    kind: 'tester',
    rows,
    step: steps[dischargeStart].trim(),
    detectedCellType: cellTypes.size === 1 ? pick(onlyType, CELL_TYPES) : undefined,
  }
}

/** "21-12-2026 11:37:29" or "21-12-26 11:37" (day first; the module report uses a 2-digit year) → ISO string (raw text if unreadable). */
function parseDayFirstDate(value: string): string | undefined {
  const text = value.trim()
  if (!text) return undefined
  const match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!match) return text
  const [, day, month, year, hour = '0', minute = '0', second = '0'] = match
  const fullYear = year.length === 2 ? 2000 + +year : +year
  const date = new Date(fullYear, +month - 1, +day, +hour, +minute, +second)
  return Number.isNaN(date.getTime()) ? text : date.toISOString()
}

/**
 * Production line traceability report: Cell Code, Thickness, …, OCV_Value, IR_Value, …, Grading Conveyor Grade, NG Reasons.
 * The module report adds a first column, Module Code, filled in only on the first cell of each module.
 * The pack report adds Pack Code before it, filled in only on the first cell of each pack.
 */
function isTraceabilityReport(grid: Grid) {
  const header = grid[0]?.map(normalise) ?? []
  return header.includes('cellcode') && header.includes('ocvvalue') && header.includes('irvalue')
}

function parseTraceabilityReport(grid: Grid, fileName: string, existing: Map<string, ProductionEntry>): ParsedFile {
  const header = grid[0].map(normalise)
  const col = (name: string) => header.indexOf(name)
  const columns = {
    pack: col('packcode'),
    module: col('modulecode'),
    cell: col('cellcode'),
    thickness: col('thickness'),
    testingPressure: col('testingpressure'),
    thicknessResult: col('thicknesscellresult'),
    thicknessAt: col('thicknessdatetime'),
    laserResult: col('laserterminalfinalresult'),
    laserAt: col('laserterminaldatetime'),
    ocv: col('ocvvalue'),
    ir: col('irvalue'),
    ocvIrResult: col('ocvircellresult'),
    ocvIrAt: col('ocvirdatetime'),
    grade: col('gradingconveyorgrade'),
    gradeAt: col('gradingconveyordatetime'),
    ngReasons: col('ngreasons'),
  }

  const importedAt = new Date().toISOString()
  const seen = new Set<string>()
  const cellTypes = new Set<string>()
  const modules = new Set<string>()
  const packs = new Set<string>()
  // Blank Pack / Module Code cells belong to the pack / module named above them.
  let currentPack = ''
  let currentModule = ''
  const rows = grid.slice(1).map((cells, index): ParsedRow => {
    const line = index + 2
    const get = (i: number) => (i >= 0 ? (cells[i] ?? '').trim() : '')
    const text = (i: number) => get(i) || undefined
    if (get(columns.pack)) {
      currentPack = get(columns.pack)
      // A new pack starts a new module, so a module never runs on from the previous pack.
      currentModule = ''
    }
    if (get(columns.module)) currentModule = get(columns.module)
    const packCode = columns.pack >= 0 ? currentPack || undefined : undefined
    const moduleCode = columns.module >= 0 ? currentModule || undefined : undefined
    const cell = get(columns.cell)
    if (!cell) return { line, error: 'Cell Code is empty' }
    // The line writes ERROR when it could not read the cell's barcode.
    if (/^error$/i.test(cell)) return { line, error: 'The line could not read this barcode (Cell Code is ERROR)' }
    const key = cell.toLowerCase()
    if (seen.has(key)) return { line, cell, error: `${cell} appears twice in the file` }
    if (columns.pack >= 0 && !packCode) return { line, cell, error: 'No Pack Code above this cell' }
    if (columns.module >= 0 && !moduleCode) return { line, cell, error: 'No Module Code above this cell' }
    seen.add(key)
    if (moduleCode) modules.add(moduleCode)
    if (packCode) packs.add(packCode)

    const traceability: TraceabilityResult = {
      thickness: toNumber(get(columns.thickness)),
      testingPressure: toNumber(get(columns.testingPressure)),
      thicknessResult: text(columns.thicknessResult),
      thicknessAt: parseDayFirstDate(get(columns.thicknessAt)),
      laserResult: text(columns.laserResult),
      laserAt: parseDayFirstDate(get(columns.laserAt)),
      ocv: toNumber(get(columns.ocv)),
      ir: toNumber(get(columns.ir)),
      ocvIrResult: text(columns.ocvIrResult),
      ocvIrAt: parseDayFirstDate(get(columns.ocvIrAt)),
      grade: text(columns.grade),
      gradeAt: parseDayFirstDate(get(columns.gradeAt)),
      ngReasons: text(columns.ngReasons),
      sourceFile: fileName,
      importedAt,
    }

    const typeMatch = cell.match(/(100|150|230|314)AH/i)
    cellTypes.add(typeMatch?.[1] ?? '')
    return { line, cell, moduleCode, packCode, existingId: existing.get(key)?.id, traceability }
  })

  const [onlyType] = cellTypes
  return {
    kind: columns.pack >= 0 ? 'pack' : columns.module >= 0 ? 'module' : 'traceability',
    rows,
    moduleCount: columns.module >= 0 ? modules.size : undefined,
    packCount: columns.pack >= 0 ? packs.size : undefined,
    detectedCellType: cellTypes.size === 1 ? pick(onlyType, CELL_TYPES) : undefined,
  }
}

function parseEntriesTable(grid: Grid, existing: Map<string, ProductionEntry>): ParsedFile | string {
  const [header, ...body] = grid
  const columns = header.map((name) => HEADER_ALIASES[normalise(name)])
  const missing = (['cell', 'chemistry', 'cellType', 'make'] as const).filter((key) => !columns.includes(key))
  if (missing.length) return `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Download the template to see the expected headers.`

  const fallbackEmpcode = getSession()?.empcode ?? ''
  const seen = new Set<string>()
  const rows = body.map((cells, index): ParsedRow => {
    const line = index + 2
    const value = (key: keyof ProductionEntryDraft) => (cells[columns.indexOf(key)] ?? '').trim()
    const cell = value('cell')
    if (!cell) return { line, error: 'Cell is empty' }
    const key = cell.toLowerCase()
    if (existing.has(key)) return { line, cell, error: `${cell} already exists` }
    if (seen.has(key)) return { line, cell, error: `${cell} appears twice in the file` }

    const chemistry = pick(value('chemistry'), CHEMISTRIES)
    const cellType = pick(value('cellType'), CELL_TYPES)
    const make = pick(value('make'), MAKES)
    if (!chemistry) return { line, cell, error: `Chemistry must be ${CHEMISTRIES.join(' or ')}` }
    if (!cellType) return { line, cell, error: `Cell Type must be ${CELL_TYPES.join(', ')}` }
    if (!make) return { line, cell, error: `Make must be ${MAKES.join(' or ')}` }

    const draft: ProductionEntryDraft = {
      cell, chemistry, cellType, make,
      testingPersonEmployeeCode: value('testingPersonEmployeeCode') || fallbackEmpcode,
      helper: value('helper'),
    }
    const voltage = value('voltage')
    const ir = value('ir')
    if (voltage || ir) {
      const v = toNumber(voltage)
      const r = toNumber(ir)
      if (v == null || r == null) return { line, cell, error: 'Voltage and IR must both be numbers, or both empty' }
      draft.voltage = v
      draft.ir = r
    }
    seen.add(key)
    return { line, cell, draft }
  })
  return { kind: 'entries', rows }
}

/** Runs a database request, retrying twice: a write can fail briefly while db.json is locked (e.g. by OneDrive sync). */
async function withRetry<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request()
    } catch (error) {
      if (attempt >= 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'cell-entries-template.csv'
  link.click()
  URL.revokeObjectURL(url)
}

interface ImportEntriesModalProps {
  existingEntries: ProductionEntry[]
  /** Opened from the Modules or Pack page: the copy is about module or pack reports. */
  variant?: 'cells' | 'modules' | 'packs'
  /** New entries, existing entries that received results, and the cells that could not be saved. */
  onImported: (created: ProductionEntry[], updated: ProductionEntry[], failedCells: string[]) => void
  onClose: () => void
}

export default function ImportEntriesModal({ existingEntries, variant = 'cells', onImported, onClose }: ImportEntriesModalProps) {
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParsedFile | null>(null)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState(0)
  // Tester reports carry no cell details, so they are chosen once for the whole file.
  const [chemistry, setChemistry] = useState<Chemistry>('LFP')
  const [cellType, setCellType] = useState<CellType>('314')
  const [make, setMake] = useState<Make>('EVE')

  const rows = parsed?.rows ?? []
  const validRows = rows.filter((row) => !row.error)
  const invalidRows = rows.filter((row) => row.error)
  const updateCount = validRows.filter((row) => row.existingId).length
  const newCount = validRows.length - updateCount

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileName(file.name)
    setError('')
    setParsed(null)
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      setError('Please choose a .xls, .xlsx or .csv file.')
      return
    }
    setReading(true)
    try {
      const grid = (await readGrid(file)).filter((row) => row.some((cell) => cell.trim() !== ''))
      if (!grid.length) { setError('The file is empty.'); return }
      const existing = new Map(existingEntries.map((entry) => [entry.cell.toLowerCase(), entry]))
      const result = isTraceabilityReport(grid) ? parseTraceabilityReport(grid, file.name, existing)
        : isTesterReport(grid) ? parseTesterReport(grid, file.name, existing)
        : parseEntriesTable(grid, existing)
      if (typeof result === 'string') { setError(result); return }
      if (!result.rows.length) { setError('The file has a header but no rows.'); return }
      if (result.detectedCellType) setCellType(result.detectedCellType)
      setParsed(result)
    } catch {
      setError('Could not read this file. Is it a traceability report (.xls), an Excel (.xlsx) or a CSV file? Old binary .xls workbooks must be saved as .xlsx first.')
    } finally {
      setReading(false)
    }
  }

  async function runImport() {
    setImporting(true)
    setError('')
    setProgress(0)
    const created: ProductionEntry[] = []
    const updated: ProductionEntry[] = []
    const failedCells: string[] = []
    const empcode = getSession()?.empcode ?? ''
    // A row that still fails after retries is skipped and reported, so one bad write does not stop the rest.
    for (const [index, row] of validRows.entries()) {
      // Kept across the two steps below, so a retried save never creates the same cell twice.
      let newId: string | undefined
      try {
        if (row.traceability) {
          newId = row.existingId ? undefined : (await withRetry(() => entriesApi.create({
            cell: row.cell!, chemistry, cellType, make, testingPersonEmployeeCode: empcode, helper: '',
          }))).id
          const id = row.existingId ?? newId!
          const entry = await withRetry(() => entriesApi.saveTraceability(id, row.traceability!, { moduleCode: row.moduleCode, packCode: row.packCode }))
          ;(row.existingId ? updated : created).push(entry)
        } else if (row.testResult && row.existingId) {
          updated.push(await withRetry(() => entriesApi.saveTestResult(row.existingId!, row.testResult!)))
        } else if (row.testResult) {
          created.push(await withRetry(() => entriesApi.create({
            cell: row.cell!, chemistry, cellType, make,
            testingPersonEmployeeCode: empcode, helper: '', testResult: row.testResult,
          })))
        } else {
          created.push(await withRetry(() => entriesApi.create(row.draft!)))
        }
      } catch {
        failedCells.push(row.cell ?? `row ${row.line}`)
      }
      setProgress(index + 1)
    }
    setImporting(false)
    if (failedCells.length === validRows.length) {
      setError(`Nothing could be saved. ${DATABASE_HINT}`)
      return
    }
    onImported(created, updated, failedCells)
  }

  const close = () => { if (!importing) onClose() }
  const busy = importing || reading
  // The Pack page only takes pack reports: anything else would add cells without packs.
  const wrongForPacks = variant === 'packs' && parsed != null && parsed.kind !== 'pack'

  return (
    <Modal
      title={variant === 'packs' ? 'Import pack report' : variant === 'modules' ? 'Import module report' : 'Import cell entries'}
      eyebrow={variant === 'packs' ? 'BATTERY PACK' : variant === 'modules' ? 'MODULES' : 'SORTED CELLS'}
      onClose={close}
    >
      <div className="import-dialog">
        {variant === 'packs' ? (
          <p className="import-hint">
            Upload a <strong>pack traceability report</strong>: the line report with <strong>Pack Code</strong> and <strong>Module Code</strong> columns.
            Each cell is added (or updated) with its line results and linked to its module and pack.
          </p>
        ) : variant === 'modules' ? (
          <p className="import-hint">
            Upload a <strong>module traceability report (.xls)</strong>: the line report with a <strong>Module Code</strong> column.
            Each cell is added (or updated) with its line results and linked to its module.
          </p>
        ) : (
        <p className="import-hint">
          Upload a <strong>line traceability or module report (.xls)</strong>, a <strong>charge/discharge tester report (.xlsx)</strong>, or a cell list (.xlsx or .csv) with the columns
          Cell, Chemistry, Cell Type, Make, and optionally Testing Person / Employee Code, Helper, Voltage and IR.
          <button type="button" className="import-template-link" onClick={downloadTemplate}><Download size={14} /> Download template</button>
        </p>
        )}

        <label className={`import-drop ${busy ? 'import-drop--disabled' : ''}`}>
          <FileUp size={26} className="icon icon--blue" />
          <span>{reading ? 'Reading…' : fileName || 'Choose an Excel or CSV file'}</span>
          <input type="file" accept=".xls,.xlsx,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void handleFile(event)} disabled={busy} />
        </label>

        {variant === 'modules' && parsed && parsed.kind !== 'module' && parsed.kind !== 'pack' && (
          <p className="import-hint">This file has no Module Code column, so its cells will not be linked to modules.</p>
        )}

        {wrongForPacks && (
          <p className="entry-status entry-error" role="alert">
            This file has no <strong>Pack Code</strong> column, so it has no packs to import.
            {parsed?.kind === 'module' && <> Its first column is Module Code: it is a module report, whatever its name says. Import it from Modules.</>}
            {' '}Choose the report whose first column is <strong>Pack Code</strong>.
          </p>
        )}

        {parsed && parsed.kind !== 'entries' && !wrongForPacks && (
          <>
            <p className="import-hint">
              {parsed.kind === 'tester'
                ? <>Tester report: results from step <strong>{parsed.step}</strong>.</>
                : parsed.kind === 'pack'
                  ? <>Pack report: <strong>{parsed.packCount} {parsed.packCount === 1 ? 'pack' : 'packs'}</strong> with <strong>{parsed.moduleCount} {parsed.moduleCount === 1 ? 'module' : 'modules'}</strong>, and thickness, laser, OCV-IR and grade for each cell.</>
                : parsed.kind === 'module'
                  ? <>Module report: <strong>{parsed.moduleCount} {parsed.moduleCount === 1 ? 'module' : 'modules'}</strong>, with thickness, laser, OCV-IR and grade for each cell.</>
                  : <>Traceability report: thickness, laser, OCV-IR and grade for each cell. Cells that passed OCV-IR are graded with their OCV and IR.</>}
              {' '}Choose the details for the new cells in this file.
            </p>
            <div className="import-batch-fields">
              <label className="entry-field"><span>Chemistry</span>
                <select value={chemistry} onChange={(event) => setChemistry(event.target.value as Chemistry)} disabled={importing}>
                  {CHEMISTRIES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <label className="entry-field"><span>Cell Type</span>
                <select value={cellType} onChange={(event) => setCellType(event.target.value as CellType)} disabled={importing}>
                  {CELL_TYPES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <label className="entry-field"><span>Make</span>
                <select value={make} onChange={(event) => setMake(event.target.value as Make)} disabled={importing}>
                  {MAKES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
            </div>
          </>
        )}

        {rows.length > 0 && !wrongForPacks && (
          <div className="group-summary">
            <div><span>Rows</span><strong>{rows.length}</strong></div>
            <div><span>New</span><strong>{newCount}</strong></div>
            {parsed?.kind !== 'entries' && <div><span>Update</span><strong>{updateCount}</strong></div>}
            <div><span>Skipped</span><strong>{invalidRows.length}</strong></div>
          </div>
        )}

        {updateCount > 0 && !wrongForPacks && (
          <p className="import-hint">{updateCount} {updateCount === 1 ? 'barcode is' : 'barcodes are'} already in the list: their {parsed?.kind === 'traceability' || parsed?.kind === 'module' || parsed?.kind === 'pack' ? 'line results' : 'test results'} will be added to the existing {updateCount === 1 ? 'entry' : 'entries'}.</p>
        )}

        {invalidRows.length > 0 && !wrongForPacks && (
          <ul className="import-errors" aria-label="Rows that will be skipped">
            {invalidRows.map((row) => (
              <li key={row.line}><CircleAlert size={14} /> Row {row.line}: {row.error}</li>
            ))}
          </ul>
        )}

        {error && <p className="entry-status entry-error" role="alert">{error}</p>}

        <div className="entry-form-actions">
          <button className="entry-cancel" type="button" onClick={close} disabled={importing}>Cancel</button>
          <button className="entry-submit add-entry-button" type="button" onClick={() => void runImport()} disabled={busy || !validRows.length || wrongForPacks}>
            <Upload size={16} /> {importing ? `Importing ${progress}/${validRows.length}…` : `Import ${validRows.length || ''} ${validRows.length === 1 ? 'row' : 'rows'}`}
          </button>
        </div>
      </div>
    </Modal>
  )
}
