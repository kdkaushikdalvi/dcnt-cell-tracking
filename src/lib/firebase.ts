import { initializeApp } from 'firebase/app'
import { initializeFirestore, type Firestore } from 'firebase/firestore'
import { getAuth, type Auth } from 'firebase/auth'
import { getAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics'

// Web app config from Firebase console → Project settings → General → Your apps (put it in .env.local).
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

/** True when the Firebase web config is present; otherwise the app keeps using the local json-server. */
export const firebaseEnabled = Boolean(config.apiKey && config.projectId && config.appId)

/** What to check when a database request fails, for error messages. */
export const DATABASE_HINT = firebaseEnabled
  ? 'Check your connection, and that the rules in firestore.rules are published in the Firebase console.'
  : 'Is the local database running? (npm run server)'

/** Firestore database, or null when Firebase is not configured. */
export const app = firebaseEnabled ? initializeApp(config) : null
export const db: Firestore | null = app
  // Firestore rejects undefined fields; drop them like JSON.stringify did for json-server.
  ? initializeFirestore(app, { ignoreUndefinedProperties: true })
  : null
export const auth: Auth | null = app ? getAuth(app) : null

export const analyticsPromise: Promise<Analytics | null> = app
  ? isSupported().then((supported) => supported ? getAnalytics(app) : null).catch(() => null)
  : Promise.resolve(null)

export async function trackPageView(path: string) {
  const analytics = await analyticsPromise
  if (analytics) logEvent(analytics, 'page_view', { page_path: path })
}

/** Firebase Auth needs an email address; map the app's employee-code login to a stable internal email. */
export function emailForEmployeeCode(empcode: string) {
  const normalized = empcode.trim().toLowerCase()
  if (!/^[a-z0-9._+-]{1,40}$/.test(normalized)) throw new Error('Enter a valid employee code.')
  return `${normalized}@dcnt-cell-tracking.firebaseapp.com`
}
