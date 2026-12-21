import type { CellGroup, LocalUser, LocalUserDraft, ProductionEntry, ProductionEntryDraft, RouteLine, RouteLineDraft, TestResult, TraceabilityResult } from '../types'

// Dev: the separate json-server. Production build: the same server, under /api (see server.js).
const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3001' : '/api')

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

export const usersApi = {
  findByEmpcode: async (empcode: string) => {
    const users = await request<LocalUser[]>(`/users?empcode=${encodeURIComponent(empcode)}`)
    return users[0] ?? null
  },
  create: (draft: LocalUserDraft) =>
    request<LocalUser>('/users', {
      method: 'POST',
      body: JSON.stringify({ ...draft, id: crypto.randomUUID(), createdAt: new Date().toISOString() }),
    }),
}

export const entriesApi = {
  list: () => request<ProductionEntry[]>('/formEntries?_sort=createdAt&_order=desc'),
  findByCell: (cell: string) =>
    request<ProductionEntry[]>(`/formEntries?cell=${encodeURIComponent(cell)}&_sort=createdAt&_order=desc`),
  remove: (id: string) => request<void>(`/formEntries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  update: (id: string, draft: ProductionEntryDraft) =>
    request<ProductionEntry>(`/formEntries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(draft),
    }),
  saveTestResult: (id: string, testResult: TestResult) =>
    request<ProductionEntry>(`/formEntries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ testResult }),
    }),
  /** Stores a traceability row from the production line report, and the module and pack the cell went into (module / pack report). */
  saveTraceability: (id: string, traceability: TraceabilityResult, links: { moduleCode?: string, packCode?: string } = {}) =>
    request<ProductionEntry>(`/formEntries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        traceability,
        ...(links.moduleCode && { moduleCode: links.moduleCode }),
        ...(links.packCode && { packCode: links.packCode }),
      }),
    }),
  /** Takes cells out of their module (the cells themselves are kept). */
  clearModule: (id: string) =>
    request<ProductionEntry>(`/formEntries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ moduleCode: null }),
    }),
  /** Takes cells out of their pack (the cells and their modules are kept). */
  clearPack: (id: string) =>
    request<ProductionEntry>(`/formEntries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ packCode: null }),
    }),
  create: (draft: ProductionEntryDraft) => {
    const now = new Date().toISOString()
    return request<ProductionEntry>('/formEntries', {
      method: 'POST',
      body: JSON.stringify({ ...draft, id: crypto.randomUUID(), dateTime: now, createdAt: now }),
    })
  },
}

export const groupsApi = {
  list: () => request<CellGroup[]>('/cellGroups?_sort=createdAt&_order=desc'),
  create: (group: Pick<CellGroup, 'name' | 'entryIds' | 'createdBy'>) =>
    request<CellGroup>('/cellGroups', {
      method: 'POST',
      body: JSON.stringify({ ...group, id: crypto.randomUUID(), createdAt: new Date().toISOString() }),
    }),
  rename: (id: string, name: string) =>
    request<CellGroup>(`/cellGroups/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id: string) => request<void>(`/cellGroups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export const routesApi = {
  list: () => request<RouteLine[]>('/routeLines?_sort=createdAt&_order=asc'),
  create: (draft: RouteLineDraft & Pick<RouteLine, 'createdBy'>) =>
    request<RouteLine>('/routeLines', {
      method: 'POST',
      body: JSON.stringify({ ...draft, id: crypto.randomUUID(), createdAt: new Date().toISOString() }),
    }),
  update: (id: string, draft: RouteLineDraft) =>
    request<RouteLine>(`/routeLines/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }),
    }),
  remove: (id: string) => request<void>(`/routeLines/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
