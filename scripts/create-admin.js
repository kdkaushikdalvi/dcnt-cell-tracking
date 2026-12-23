// Creates a Firebase Auth account plus its users/{uid} profile, like the registration page does.
// Usage: npm run firebase:create-admin [employeeCode] [name]   (defaults: admin, Administrator)
// A random password is generated, printed once, and saved to .env.local as FIREBASE_IMPORT_* for the import script.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { initializeApp } from 'firebase/app'
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth'
import { initializeFirestore, doc, setDoc, terminate } from 'firebase/firestore'

const envText = fs.readFileSync('.env.local', 'utf8')
const env = Object.fromEntries(
  envText.split(/\r?\n/)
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
  console.error('Fill in the VITE_FIREBASE_* values in .env.local first.')
  process.exit(1)
}

const empcode = (process.argv[2] ?? 'admin').trim().toLowerCase()
const name = process.argv[3] ?? 'Administrator'
const password = crypto.randomBytes(12).toString('base64url')

const app = initializeApp(config)
const auth = getAuth(app)
let credential
try {
  credential = await createUserWithEmailAndPassword(auth, `${empcode}@dcnt-cell-tracking.firebaseapp.com`, password)
} catch (cause) {
  const messages = {
    'auth/email-already-in-use': `Employee code "${empcode}" already has an account. Reset its password in Firebase console → Authentication, or pick another code.`,
    'auth/operation-not-allowed': 'Enable Email/Password in Firebase console → Authentication → Sign-in method, then run this again.',
    'auth/configuration-not-found': 'Firebase Authentication is not set up yet: open Authentication in the console, click Get started, enable Email/Password, then run this again.',
  }
  console.error(messages[cause.code] ?? cause.message)
  process.exit(1)
}

const firestore = initializeFirestore(app, { ignoreUndefinedProperties: true })
const uid = credential.user.uid
try {
  await setDoc(doc(firestore, 'users', uid), { id: uid, name, empcode, createdAt: new Date().toISOString() })
} catch (cause) {
  await credential.user.delete()
  console.error(`Could not save the profile (account removed again): ${cause.message}\nCheck that Firestore exists and firestore.rules is published.`)
  process.exit(1)
}
await terminate(firestore)
await signOut(auth)

const withoutImport = envText.replace(/^FIREBASE_IMPORT_(EMPLOYEE_CODE|PASSWORD)=.*\r?\n?/gm, '').replace(/\s*$/, '\n')
fs.writeFileSync('.env.local', `${withoutImport}FIREBASE_IMPORT_EMPLOYEE_CODE=${empcode}\nFIREBASE_IMPORT_PASSWORD=${password}\n`)

console.log(`Created account\n  Employee code: ${empcode}\n  Password:      ${password}\n  Name:          ${name}\n(Also saved to .env.local for npm run firebase:import.)`)
