import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, ShieldCheck, ShoppingBasket, Sparkles, Store } from 'lucide-react'
import api, { errMsg } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { Notice } from '../components/ui.jsx'

const homeFor = (user) => (user.role === 'vendor' ? '/vendor' : user.role === 'admin' ? '/admin' : '/')

function AuthLayout({ kind, children }) {
  const isSignup = kind === 'signup'
  return (
    <section className={`auth-page auth-page-${kind}`}>
      <div className={`container auth-layout auth-layout-${kind}`}>
        <aside className="auth-story">
          <Link to="/" className="brand auth-brand"><Store size={23} aria-hidden="true" /> Mandi</Link>
          <div className="auth-story-copy">
            <p className="auth-eyebrow"><Sparkles size={15} aria-hidden="true" /> {isSignup ? 'YOUR MARKETPLACE STARTS HERE' : 'A BETTER WAY TO SHOP SMALL'}</p>
            <h2>{isSignup ? 'Find your people. Share what you love.' : 'Good finds are even better together.'}</h2>
            <p>{isSignup
              ? 'Join a thoughtful community of independent sellers and curious shoppers.'
              : 'Discover independent sellers, fill one basket and check out with confidence.'}</p>
            <div className="auth-promise">
              <span className="auth-promise-icon"><ShieldCheck size={19} aria-hidden="true" /></span>
              <span><strong>Protected checkout</strong><small>Your order is looked after from payment to delivery.</small></span>
            </div>
          </div>
          <div className="auth-market-art" aria-hidden="true">
            <span className="auth-art-orbit auth-art-orbit-one" />
            <span className="auth-art-orbit auth-art-orbit-two" />
            <div className="auth-art-card auth-art-card-left">
              <span className="auth-art-swatch swatch-saffron" />
              <span><strong>Made with care</strong><small>From independent sellers</small></span>
            </div>
            <div className="auth-art-bag"><ShoppingBasket size={43} strokeWidth={1.6} /></div>
            <div className="auth-art-card auth-art-card-right">
              <span className="auth-art-check"><ShieldCheck size={16} /></span>
              <span><strong>One easy checkout</strong><small>Many lovely finds</small></span>
            </div>
          </div>
          <p className="auth-story-note">A little more personal. A lot more Mandi.</p>
        </aside>
        <div className="auth-content">{children}</div>
      </div>
    </section>
  )
}

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const user = await login(form.email, form.password)
      navigate(location.state?.from && user.role === 'buyer' ? location.state.from : homeFor(user), { replace: true })
    } catch (err) {
      setError(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout kind="login">
      <form className="card form-stack auth-form" onSubmit={submit}>
        <div className="auth-form-heading">
          <p className="auth-form-kicker">WELCOME BACK</p>
          <h1 className="h2">Log in to Mandi</h1>
          <p className="muted">Your next great find is just around the corner.</p>
        </div>
        <label>Email<input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Password<input type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <div className="auth-forgot"><Link to="/forgot-password">Forgot password?</Link></div>
        <Notice kind="error">{error}</Notice>
        <button className="btn btn-primary btn-block auth-submit" disabled={busy}>{busy ? 'Logging in...' : <>Log in <ArrowRight size={17} aria-hidden="true" /></>}</button>
        <p className="small muted auth-switch">New to Mandi? <Link to="/register">Create an account</Link></p>
      </form>
    </AuthLayout>
  )
}

export function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [role, setRole] = useState('buyer')
  const [form, setForm] = useState({ name: '', email: '', password: '', businessName: '', taxId: '', bankAccount: '', privacyNoticeAcknowledged: false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const user = await register({ ...form, role })
      navigate(homeFor(user), { replace: true })
    } catch (err) {
      setError(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout kind="signup">
      <form className="card form-stack auth-form" onSubmit={submit}>
        <div className="auth-form-heading">
          <p className="auth-form-kicker">COME ON IN</p>
          <h1 className="h2">Create your account</h1>
          <p className="muted">Choose how you'd like to join the marketplace.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Account type">
          <button type="button" role="radio" aria-checked={role === 'buyer'} className={role === 'buyer' ? 'on' : ''} onClick={() => setRole('buyer')}><ShoppingBasket size={17} aria-hidden="true" /> I want to buy</button>
          <button type="button" role="radio" aria-checked={role === 'vendor'} className={role === 'vendor' ? 'on' : ''} onClick={() => setRole('vendor')}><Store size={17} aria-hidden="true" /> I want to sell</button>
        </div>
        <label>Full name<input required autoComplete="name" {...bind('name')} /></label>
        <label>Email<input type="email" required autoComplete="email" {...bind('email')} /></label>
        <label>Password<input type="password" required minLength="8" autoComplete="new-password" {...bind('password')} /><span className="muted small">At least 8 characters.</span></label>

        {role === 'vendor' && (
          <fieldset className="form-stack">
            <legend>Seller verification</legend>
            <p className="muted small">An admin reviews these details before you can list products.</p>
            <label>Business name<input required {...bind('businessName')} /></label>
            <label>Tax ID<input required {...bind('taxId')} /></label>
            <label>Bank account (placeholder)<input required placeholder="For this demo, any text such as IBAN-PLACEHOLDER" {...bind('bankAccount')} /></label>
          </fieldset>
        )}
        <div className="privacy-ack">
          <input
            id="privacyNoticeAcknowledged"
            type="checkbox"
            required
            checked={form.privacyNoticeAcknowledged}
            onChange={(e) => setForm({ ...form, privacyNoticeAcknowledged: e.target.checked })}
          />
          <div>
            <label htmlFor="privacyNoticeAcknowledged">I acknowledge that I have read the Privacy Notice.</label>
            <Link to="/privacy" target="_blank" rel="noreferrer">Read the Privacy Notice</Link>
          </div>
        </div>
        <Notice kind="error">{error}</Notice>
        <button className="btn btn-primary btn-block auth-submit" disabled={busy}>{busy ? 'Creating account...' : <>Create account <ArrowRight size={17} aria-hidden="true" /></>}</button>
        <p className="small muted auth-switch">Already part of Mandi? <Link to="/login">Log in</Link></p>
      </form>
    </AuthLayout>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState({ kind: 'info', text: '' })

  const submit = async (e) => {
    e.preventDefault()
    try {
      const r = await api.post('/auth/forgot-password', { email })
      setMsg({ kind: 'ok', text: r.data.message })
    } catch (err) {
      setMsg({ kind: 'error', text: errMsg(err) })
    }
  }

  return (
    <div className="container narrow section">
      <form className="card form-stack" onSubmit={submit}>
        <h1 className="h2">Reset your password</h1>
        <p className="muted">Enter your email and we will send a reset link. In development the link is printed in the server console.</p>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <Notice kind={msg.kind}>{msg.text}</Notice>
        <button className="btn btn-primary">Send reset link</button>
        <p className="small"><Link to="/login">Back to log in</Link></p>
      </form>
    </div>
  )
}

export function ResetPassword() {
  const [params] = useSearchParams()
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState({ kind: 'info', text: '' })
  const [done, setDone] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    try {
      await api.post('/auth/reset-password', { email: params.get('email'), token: params.get('token'), password })
      setMsg({ kind: 'ok', text: 'Password updated.' })
      setDone(true)
    } catch (err) {
      setMsg({ kind: 'error', text: errMsg(err) })
    }
  }

  return (
    <div className="container narrow section">
      <form className="card form-stack" onSubmit={submit}>
        <h1 className="h2">Choose a new password</h1>
        <label>New password<input type="password" required minLength="8" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <Notice kind={msg.kind}>{msg.text}</Notice>
        {done ? <Link className="btn btn-primary" to="/login">Log in</Link> : <button className="btn btn-primary">Save new password</button>}
      </form>
    </div>
  )
}
