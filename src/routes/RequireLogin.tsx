import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { clearSession, getSession, hasSession } from '../lib/session'
import { onAuthStateChanged } from 'firebase/auth'
import { auth, firebaseEnabled } from '../lib/firebase'

export default function RequireLogin({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(!firebaseEnabled)
  const [firebaseUser, setFirebaseUser] = useState(Boolean(auth?.currentUser))

  useEffect(() => {
    if (!firebaseEnabled || !auth) return
    return onAuthStateChanged(auth, (user) => {
      setFirebaseUser(Boolean(user))
      setAuthReady(true)
      if (!user) clearSession()
    })
  }, [])

  if (!authReady) return <div className="entries-state"><span className="loader" /> Checking sign-in...</div>
  const valid = hasSession() && Boolean(getSession()) && (!firebaseEnabled || firebaseUser)
  return valid ? <>{children}</> : <Navigate to="/login" replace />
}
