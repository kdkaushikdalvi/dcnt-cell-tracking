export interface LocalUser {
  id: string
  name: string
  empcode: string
  passwordHash?: string
  createdAt: string
}

export type LocalUserDraft = Pick<LocalUser, 'name' | 'empcode'> & Partial<Pick<LocalUser, 'passwordHash'>>

export interface ProductionEntry {
  id: string
  cell: string
  chemistry: 'LFP' | 'NMC'
  cellType: '100' | '150' | '230' | '314'
  make: 'EVE' | 'GP'
  testingPersonEmployeeCode: string
  helper: string
  // Grading readings, recorded from the Start grading screen.
  voltage?: number
  ir?: number
  gradedAt?: string
  // Imported from a charge/discharge tester report.
  testResult?: TestResult
  // Imported from a line traceability report (thickness, laser, OCV-IR, grading conveyor).
  traceability?: TraceabilityResult
  /** Battery module the cell was built into, from a module traceability report (e.g. "M2KCBE516314AHF5E6203421"). */
  moduleCode?: string
  /** Battery pack the cell's module was built into, from a pack traceability report (e.g. "P2KCBE516314AHF5E6203421"). */
  packCode?: string
  dateTime: string
  createdAt: string
}

/** Key results for one cell from a charge/discharge tester report (.xlsx). */
export interface TestResult {
  cabinet: string
  channel: string
  startedAt?: string
  endedAt?: string
  /** The discharge step the readings come from, e.g. "6:(1-6) CC DChg". */
  step: string
  capacityAh: number
  energyWh?: number
  endVoltage?: number
  sourceFile: string
  importedAt: string
}

/** One cell's row from the production line's traceability report (.xls). */
export interface TraceabilityResult {
  thickness?: number
  testingPressure?: number
  thicknessResult?: string
  thicknessAt?: string
  laserResult?: string
  laserAt?: string
  ocv?: number
  ir?: number
  ocvIrResult?: string
  ocvIrAt?: string
  /** Grading conveyor grade, e.g. "GRADE2" or "NG". */
  grade?: string
  gradeAt?: string
  ngReasons?: string
  sourceFile: string
  importedAt: string
}

// dateTime is stamped automatically when the entry is saved.
export type ProductionEntryDraft = Omit<ProductionEntry, 'id' | 'createdAt' | 'dateTime'>

/** A named set of graded cells, made from the Cell Entry list. */
export interface CellGroup {
  id: string
  name: string
  entryIds: string[]
  createdBy: string
  createdAt: string
}

/** A battery module's own record (Firestore `modules`), kept in step with its cells' moduleCode by the Modules page. */
export interface ModuleRecord {
  /** The module code, URI-encoded so it is a valid document id. */
  id: string
  code: string
  cellIds: string[]
  cellCodes: string[]
  cellCount: number
  /** The pack the module went into, when all its cells share one. */
  packCode?: string
  createdAt: string
  updatedAt: string
}

/** One station on a production route, e.g. "Compression". */
export interface RouteStep {
  id: string
  name: string
}

/** A configured production line: its stations, in the order work flows through them. */
export interface RouteLine {
  id: string
  name: string
  steps: RouteStep[]
  createdBy: string
  createdAt: string
  updatedAt?: string
}

export type RouteLineDraft = Pick<RouteLine, 'name' | 'steps'>
