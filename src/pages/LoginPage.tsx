import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import BrandLogo from '../components/BrandLogo'
import { saveSession } from '../lib/session'
import { signInWithEmailAndPassword } from 'firebase/auth'
import { auth, emailForEmployeeCode, firebaseEnabled } from '../lib/firebase'
import { usersApi } from '../services/api'

export default function LoginPage() {
  const navigate = useNavigate()
  const [empcode, setEmpcode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      if (firebaseEnabled && auth) {
        const credential = await signInWithEmailAndPassword(auth, emailForEmployeeCode(empcode), password)
        const profile = await usersApi.findById(credential.user.uid)
        if (!profile) throw new Error('Account profile is missing. Contact an administrator.')
        saveSession(profile)
      } else {
        // Local preview mode remains available when Firebase config is not set.
        saveSession({ id: `mock-${empcode.trim() || 'user'}`, name: empcode.trim() || 'Demo User', empcode: empcode.trim() || 'demo' })
      }
      navigate('/', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith('Account profile')
        ? cause.message
        : 'Could not sign in. Check your employee code and password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="registration-page">
      <section className="registration-card">
        <div className="registration-brand"><BrandLogo className="registration-brand-logo" /></div>
        <p className="registration-eyebrow">WELCOME BACK</p>
        <h1>Log in</h1>
        <p className="registration-description">Enter your employee code and password to continue.</p>
        <form className="registration-form" onSubmit={handleSubmit}>
          <label htmlFor="login-empcode">Employee code</label>
          <div className="registration-input-wrap">
            <span className="empcode-icon">#</span>
            <input id="login-empcode" name="empcode" autoComplete="username" value={empcode} onChange={(event) => setEmpcode(event.target.value)} placeholder="Enter your employee code" required />
          </div>

          <label htmlFor="login-password">Password</label>
          <div className="registration-input-wrap">
            <input id="login-password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" required />
          </div>

          {error && <p className="registration-error" role="alert">{error}</p>}
          <button className="registration-submit" type="submit" disabled={saving}>{saving ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="registration-footer">New here? <Link to="/registration">Create an account</Link></p>
      </section>
    </main>
  )
}
