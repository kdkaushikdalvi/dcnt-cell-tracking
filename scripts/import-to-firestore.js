// Copies users, cell entries, cell groups and route lines from db.json into Firestore.
// Usage: npm run firebase:import [path/to/db.json]   (reads the Firebase config from .env.local)
// Re-running is safe: documents keep their ids, so they are overwritten, not duplicated.
import fs from 'node:fs'
import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { initializeFirestore, doc, writeBatch, terminate } from 'firebase/firestore'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map(([, key, value]) => [key, value.replace(/^["']|["']$/g, '')]),
)

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}
if (!config.apiKey || !config.projectId || !config.appId) {
  console.error('Fill in VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID in .env.local first.')
  process.exit(1)
}

const source = process.argv[2] ?? 'db.json'
const data = JSON.parse(fs.readFileSync(source, 'utf8'))
const employeeCode = env.FIREBASE_IMPORT_EMPLOYEE_CODE?.trim().toLowerCase()
const password = env.FIREBASE_IMPORT_PASSWORD
if (!employeeCode || !password) {
  console.error('Add FIREBASE_IMPORT_EMPLOYEE_CODE and FIREBASE_IMPORT_PASSWORD to .env.local for a Firebase Auth account.')
  process.exit(1)
}
const app = initializeApp(config)
const firebaseAuth = getAuth(app)
await signInWithEmailAndPassword(firebaseAuth, `${employeeCode}@dcnt-cell-tracking.firebaseapp.com`, password)
const firestore = initializeFirestore(app, { ignoreUndefinedProperties: true })

// Existing local users cannot be imported as Auth users because db.json stores only SHA-256 hashes.
// Data collections are imported by an authenticated employee; new accounts belong in Firebase Auth.
for (const name of ['cellEntries', 'cellGroups', 'routeLines']) {
  // Older db.json files call cell entries formEntries.
  const docs = data[name] ?? (name === 'cellEntries' ? data.formEntries : null) ?? []
  // Firestore batches hold at most 500 writes.
  for (let start = 0; start < docs.length; start += 400) {
    const batch = writeBatch(firestore)
    for (const item of docs.slice(start, start + 400)) batch.set(doc(firestore, name, String(item.id)), item)
    await batch.commit()
  }
  console.log(`${name}: ${docs.length} imported`)
}

await terminate(firestore)
await signOut(firebaseAuth)
console.log(`Done: ${source} → Firestore project ${config.projectId}`)
