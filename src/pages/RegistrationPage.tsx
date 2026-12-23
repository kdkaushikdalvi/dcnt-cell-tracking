import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, LockKeyhole, UserRound } from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import { usersApi } from '../services/api'
import { hashPassword } from '../lib/auth'
import { createUserWithEmailAndPassword, deleteUser } from 'firebase/auth'
import { auth, emailForEmployeeCode, firebaseEnabled } from '../lib/firebase'

export default function RegistrationPage() {
  const [name, setName] = useState('')
  const [empcode, setEmpcode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [complete, setComplete] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      if (firebaseEnabled && auth) {
        const credential = await createUserWithEmailAndPassword(auth, emailForEmployeeCode(empcode), password)
        try {
          await usersApi.create({ name: name.trim(), empcode: empcode.trim() }, credential.user.uid)
        } catch (cause) {
          await deleteUser(credential.user)
          throw cause
        }
      } else {
        const existing = await usersApi.findByEmpcode(empcode.trim())
        if (existing) {
          setError('That employee code is already registered.')
          return
        }
        const passwordHash = await hashPassword(password)
        await usersApi.create({ name: name.trim(), empcode: empcode.trim(), passwordHash })
      }
      setComplete(true)
    } catch (cause) {
      const code = (cause as { code?: string })?.code
      setError(code === 'auth/email-already-in-use' ? 'That employee code is already registered.'
        : code === 'auth/weak-password' ? 'Choose a stronger password (at least 6 characters).'
        : code === 'auth/operation-not-allowed' ? 'Enable Email/Password under Firebase Authentication sign-in methods.'
        : cause instanceof Error && cause.message ? cause.message
        : 'Could not create your account. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (complete) {
    return (
      <main className="registration-page">
        <section className="registration-card success-card">
          <div className="registration-brand"><BrandLogo className="registration-brand-logo" /></div>
          <div className="success-mark"><Check size={23} /></div>
          <p className="registration-eyebrow">YOU’RE ALL SET</p>
          <h1>Welcome, {name.trim()}.</h1>
          <p className="registration-description">Your account is ready. Log in to continue.</p>
          <button className="registration-submit" onClick={() => navigate('/login', { replace: true })}>Go to login <ArrowLeft size={16} /></button>
        </section>
      </main>
    )
  }

  return (
    <main className="registration-page">
      <section className="registration-card">
        <div className="registration-brand"><BrandLogo className="registration-brand-logo" /></div>
        <p className="registration-eyebrow">A FRESH START</p>
        <h1>Create your account</h1>
        <p className="registration-description">Add your details to set up your personal workspace.</p>
        <form className="registration-form" onSubmit={handleSubmit}>
          <label htmlFor="name">Name</label>
          <div className="registration-input-wrap"><UserRound size={17} className="icon icon--blue" /><input id="name" name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your full name" required maxLength={80} /></div>

          <label htmlFor="empcode">Employee code</label>
          <div className="registration-input-wrap"><span className="empcode-icon">#</span><input id="empcode" name="empcode" autoComplete="username" value={empcode} onChange={(event) => setEmpcode(event.target.value)} placeholder="Enter your employee code" required maxLength={40} /></div>

          <label htmlFor="password">Password</label>
          <div className="registration-input-wrap"><LockKeyhole size={17} className="icon icon--purple" /><input id="password" name="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required minLength={8} /></div>
          {error && <p className="registration-error" role="alert">{error}</p>}
          <button className="registration-submit" type="submit" disabled={saving}>{saving ? 'Creating account…' : 'Create account'} {!saving && <ArrowLeft className="submit-arrow" size={16} />}</button>
        </form>
        <p className="registration-footer">Already have a workspace? <Link to="/login">Log in</Link></p>
      </section>
    </main>
  )
}
