// Production server: serves the built app (dist/) and the json-server API under /api, on one port.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jsonServer from 'json-server'

const root = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(root, 'dist')
const dbFile = path.resolve(root, process.env.DB_FILE ?? 'db.json')
const port = Number(process.env.PORT ?? 3000)

// Every collection the app reads or writes; json-server returns 404 for missing ones.
const COLLECTIONS = ['users', 'formEntries', 'cellGroups', 'routeLines']

fs.mkdirSync(path.dirname(dbFile), { recursive: true })
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, 'utf8')) : {}
for (const name of COLLECTIONS) db[name] ??= []
fs.writeFileSync(dbFile, JSON.stringify(db, null, 2))

const server = jsonServer.create()
server.use(jsonServer.defaults({ static: dist }))
server.use('/api', jsonServer.router(dbFile))
// Client-side routes (/login, /cell-groups, …) all load the app.
server.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))

server.listen(port, '0.0.0.0', () => {
  console.log(`App and API on http://localhost:${port} (database: ${dbFile})`)
})
