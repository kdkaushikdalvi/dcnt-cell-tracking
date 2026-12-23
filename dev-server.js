import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jsonServer from 'json-server'

const root = path.dirname(fileURLToPath(import.meta.url))
const dbFile = path.join(root, 'db.json')
const port = Number(process.env.API_PORT ?? 3001)

const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'))
// Cell entries were stored as formEntries before; carry older databases over.
if (db.formEntries && !db.cellEntries) { db.cellEntries = db.formEntries; delete db.formEntries }
db.scans ??= []
db.modules ??= []
fs.writeFileSync(dbFile, JSON.stringify(db, null, 2))

const server = jsonServer.create()
server.use(jsonServer.defaults())
server.use(jsonServer.bodyParser)
server.use(jsonServer.router(dbFile))
server.listen(port, '0.0.0.0', () => {
  console.log(`Development API on http://localhost:${port}`)
})
