import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, type Query, setDoc, updateDoc, where } from 'firebase/firestore'
import { db, firebaseEnabled } from '../lib/firebase'
import type { CellGroup, LocalUser, LocalUserDraft, ModuleRecord, ProductionEntry, ProductionEntryDraft, RouteLine, RouteLineDraft, TestResult, TraceabilityResult } from '../types'

type Collection = 'users' | 'cellEntries' | 'cellGroups' | 'routeLines' | 'modules' | 'scans'
type Doc = { id: string }

/** The few operations the app needs, backed by Firestore when configured, else by json-server. */
interface Store {
  list<T extends Doc>(name: Collection, sortBy: string, order: 'asc' | 'desc'): Promise<T[]>
  /** Documents whose `field` equals `value`. */
  findBy<T extends Doc>(name: Collection, field: string, value: string): Promise<T[]>
  create<T extends Doc>(name: Collection, data: T): Promise<T>
  patch<T extends Doc>(name: Collection, id: string, changes: object): Promise<T>
  /** Overwrites an existing document. */
  replace<T extends Doc>(name: Collection, data: T): Promise<T>
  remove(name: Collection, id: string): Promise<void>
  /** Scan inbox: scans newer than `after` (ms), oldest first. */
  scansAfter(after: number): Promise<Scan[]>
}

export type Scan = { id: string, value: string, createdAt: number }

function sortDocs<T>(docs: T[], sortBy: string, order: 'asc' | 'desc') {
  const key = (item: T) => String((item as Record<string, unknown>)[sortBy] ?? '')
  return docs.sort((a, b) => (order === 'asc' ? 1 : -1) * key(a).localeCompare(key(b)))
}

function firestoreStore(firestore: NonNullable<typeof db>): Store {
  const read = async <T>(q: Query) =>
    (await getDocs(q)).docs.map((snapshot) => ({ ...(snapshot.data() as object), id: snapshot.id }) as T)

  return {
    list: (name, sortBy, order) => read(query(collection(firestore, name), orderBy(sortBy, order))),
    // Sorted here rather than in the query, so no composite index is needed.
    findBy: async (name, field, value) =>
      sortDocs(await read(query(collection(firestore, name), where(field, '==', value))), 'createdAt', 'desc'),
    create: async (name, data) => {
      await setDoc(doc(firestore, name, data.id), data)
      return data
    },
    patch: async <T extends Doc>(name: Collection, id: string, changes: object) => {
      const ref = doc(firestore, name, id)
      await updateDoc(ref, { ...changes })
      return { ...(await getDoc(ref)).data(), id } as T
    },
    replace: async (name, data) => {
      await setDoc(doc(firestore, name, data.id), data)
      return data
    },
    remove: (name, id) => deleteDoc(doc(firestore, name, id)),
    scansAfter: (after) =>
      read(query(collection(firestore, 'scans'), where('createdAt', '>', after), orderBy('createdAt', 'asc'), limit(100))),
  }
}

// Always /api: in dev Vite proxies it to json-server (vite.config.ts); in production server.js serves it.
const API_URL = import.meta.env.VITE_API_URL ?? '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })

  if (!response.ok) {
    throw new Error(`Local database request failed (${response.status})`)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

const jsonServerStore: Store = {
  list: (name, sortBy, order) => request(`/${name}?_sort=${sortBy}&_order=${order}`),
  findBy: (name, field, value) =>
    request(`/${name}?${field}=${encodeURIComponent(value)}&_sort=createdAt&_order=desc`),
  create: (name, data) => request(`/${name}`, { method: 'POST', body: JSON.stringify(data) }),
  patch: (name, id, changes) =>
    request(`/${name}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  replace: (name, data) =>
    request(`/${name}/${encodeURIComponent(data.id)}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (name, id) => request(`/${name}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // dev-server.js exposes json-server filters; server.js has its own in-memory inbox.
  scansAfter: (after) => request(import.meta.env.DEV ? `/scans?createdAt_gte=${after + 1}` : `/scans?after=${after}`),
}

const store: Store = db ? firestoreStore(db) : jsonServerStore

export const usersApi = {
  findByEmpcode: async (empcode: string) => {
    const users = await store.findBy<LocalUser>('users', 'empcode', empcode)
    return users[0] ?? null
  },
  findById: async (id: string) => {
    if (firebaseEnabled && db) {
      const user = await getDoc(doc(db, 'users', id))
      return user.exists() ? ({ ...user.data(), id: user.id } as LocalUser) : null
    }
    const users = await store.findBy<LocalUser>('users', 'id', id)
    return users[0] ?? null
  },
  create: (draft: LocalUserDraft, id: string = crypto.randomUUID()) =>
    store.create<LocalUser>('users', { ...draft, id, createdAt: new Date().toISOString() }),
}

export const entriesApi = {
  list: () => store.list<ProductionEntry>('cellEntries', 'createdAt', 'desc'),
  findByCell: (cell: string) => store.findBy<ProductionEntry>('cellEntries', 'cell', cell),
  remove: (id: string) => store.remove('cellEntries', id),
  update: (id: string, draft: ProductionEntryDraft) => store.patch<ProductionEntry>('cellEntries', id, draft),
  saveTestResult: (id: string, testResult: TestResult) =>
    store.patch<ProductionEntry>('cellEntries', id, { testResult }),
  /** Stores a traceability row from the production line report, and the module and pack the cell went into (module / pack report). */
  saveTraceability: (id: string, traceability: TraceabilityResult, links: { moduleCode?: string, packCode?: string } = {}) =>
    store.patch<ProductionEntry>('cellEntries', id, {
      traceability,
      ...(links.moduleCode && { moduleCode: links.moduleCode }),
      ...(links.packCode && { packCode: links.packCode }),
    }),
  /** Takes cells out of their module (the cells themselves are kept). */
  clearModule: (id: string) => store.patch<ProductionEntry>('cellEntries', id, { moduleCode: null }),
  /** Takes cells out of their pack (the cells and their modules are kept). */
  clearPack: (id: string) => store.patch<ProductionEntry>('cellEntries', id, { packCode: null }),
  create: (draft: ProductionEntryDraft) => {
    const now = new Date().toISOString()
    return store.create<ProductionEntry>('cellEntries', { ...draft, id: crypto.randomUUID(), dateTime: now, createdAt: now } as ProductionEntry)
  },
}

export const groupsApi = {
  list: () => store.list<CellGroup>('cellGroups', 'createdAt', 'desc'),
  create: (group: Pick<CellGroup, 'name' | 'entryIds' | 'createdBy'>) =>
    store.create<CellGroup>('cellGroups', { ...group, id: crypto.randomUUID(), createdAt: new Date().toISOString() }),
  rename: (id: string, name: string) => store.patch<CellGroup>('cellGroups', id, { name }),
  remove: (id: string) => store.remove('cellGroups', id),
}

export const modulesApi = {
  /** Document id for a module code ('/' is not allowed in Firestore ids). */
  idFor: (code: string) => encodeURIComponent(code),
  list: () => store.list<ModuleRecord>('modules', 'createdAt', 'desc'),
  /** Creates the record, or overwrites it when `exists`. */
  save: (record: ModuleRecord, exists: boolean) =>
    exists ? store.replace<ModuleRecord>('modules', record) : store.create<ModuleRecord>('modules', record),
  remove: (id: string) => store.remove('modules', id),
}

export const routesApi = {
  list: () => store.list<RouteLine>('routeLines', 'createdAt', 'asc'),
  create: (draft: RouteLineDraft & Pick<RouteLine, 'createdBy'>) =>
    store.create<RouteLine>('routeLines', { ...draft, id: crypto.randomUUID(), createdAt: new Date().toISOString() } as RouteLine),
  update: (id: string, draft: RouteLineDraft) =>
    store.patch<RouteLine>('routeLines', id, { ...draft, updatedAt: new Date().toISOString() }),
  remove: (id: string) => store.remove('routeLines', id),
}

/** Inbox that lets a phone (wireless scanner page) deliver codes to the desktop browser. */
export const scansApi = {
  send: (value: string) => store.create<Scan>('scans', { id: crypto.randomUUID(), value, createdAt: Date.now() }),
  after: (cursor: number) => store.scansAfter(cursor),
}
