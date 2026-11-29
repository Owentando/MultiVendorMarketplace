import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import api, { errMsg } from '../services/api.js'
import { useCart } from '../context/CartContext.jsx'
import { useCurrency } from '../context/CurrencyContext.jsx'
import { Notice } from '../components/ui.jsx'
import { money } from '../utils/format.js'

function PayForm({ checkoutRef, totalCents, currency, onPaid }) {
  const stripe = useStripe()
  const elements = useElements()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pay = async (e) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setBusy(true)
    setError('')
    const { error: stripeError } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: { return_url: `${window.location.origin}/orders` },
    })
    if (stripeError) {
      setError(stripeError.message)
      setBusy(false)
      return
    }
    try {
      // Ask the server to check with Stripe now, so orders turn PAID immediately.
      await api.post('/checkout/confirm', { checkoutRef })
    } catch {
      /* the webhook will finish the job if this call fails */
    }
    onPaid()
  }

  return (
    <form onSubmit={pay} className="form-stack">
      <PaymentElement />
      <Notice kind="error">{error}</Notice>
      <button className="btn btn-primary btn-block" disabled={!stripe || busy}>{busy ? 'Processing payment...' : `Pay ${money(totalCents, currency)}`}</button>
      <p className="muted small">Test mode: use card 4242 4242 4242 4242, any future expiry, any CVC.</p>
    </form>
  )
}

export default function Checkout() {
  const { items, clear } = useCart()
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [feePercent, setFeePercent] = useState(0)
  const [address, setAddress] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [session, setSession] = useState(null) // { clientSecret, checkoutRef }
  const [stripePromise, setStripePromise] = useState(null)
  const [demoPayment, setDemoPayment] = useState(false)

  const payload = useMemo(() => items.map((i) => ({ productId: i.productId, quantity: i.quantity, color: i.color || null })), [items])

  // Ask the server to price the cart: per-vendor totals and the platform fee.
  useEffect(() => {
    if (!payload.length || session) return
    let active = true
    api.post('/checkout/preview', { items: payload, currency })
      .then((r) => { if (active) { setSummary(r.data.summary); setFeePercent(r.data.feePercent); setError('') } })
      .catch((e) => { if (active) setError(errMsg(e)) })
    return () => { active = false }
  }, [payload, session, currency])

  useEffect(() => {
    api.get('/payments/config').then((r) => {
      setDemoPayment(Boolean(r.data.demoPayment))
      if (r.data.publishableKey) setStripePromise(loadStripe(r.data.publishableKey))
    }).catch(() => {})
  }, [])

  if (!items.length && !session) {
    return <div className="container narrow section"><p>Your cart is empty. <Link to="/products">Browse products</Link></p></div>
  }

  const start = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api.post('/checkout', { items: payload, shippingAddress: address, currency })
      setSession({ clientSecret: r.data.clientSecret, checkoutRef: r.data.checkoutRef, demoPayment: r.data.demoPayment, currency: r.data.totals.currency })
      setDemoPayment(Boolean(r.data.demoPayment))
      setSummary(r.data.totals)
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  const paid = () => { clear(); navigate('/orders?placed=1') }
  const demoPay = async () => {
    setBusy(true)
    setError('')
    try {
      await api.post('/checkout/confirm', { checkoutRef: session.checkoutRef })
      paid()
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container section">
      <h1 className="page-title">Checkout</h1>
      <Notice kind="error">{error}</Notice>
      <div className="cart-layout">
        <div>
          {!session ? (
            <form className="card form-stack" onSubmit={start}>
              <h2 className="h3">Delivery address</h2>
              <label>Where should we send your orders?
                <textarea rows="3" required minLength="8" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Name, street, city, postcode" />
              </label>
              <button className="btn btn-primary" disabled={busy || !summary}>{busy ? 'Reserving your items...' : 'Continue to payment'}</button>
              <p className="muted small">Your items are reserved for a short time while you pay.</p>
            </form>
          ) : (
            <div className="card">
              <h2 className="h3">Payment</h2>
              {session.demoPayment || demoPayment ? (
                <div className="form-stack">
                  <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={demoPay}>
                    {busy ? 'Processing payment...' : `Complete demo payment ${money(summary.totalCents, summary.currency)}`}
                  </button>
                </div>
              ) : stripePromise ? (
                <Elements stripe={stripePromise} options={{ clientSecret: session.clientSecret }}>
                  <PayForm checkoutRef={session.checkoutRef} totalCents={summary.totalCents} currency={session.currency} onPaid={paid} />
                </Elements>
              ) : (
                <Notice kind="error">Stripe is not configured. Add your test keys to server/.env and restart the server.</Notice>
              )}
            </div>
          )}
        </div>

        <aside className="card summary">
          <h2 className="h3">Order summary</h2>
          {summary?.groups.map((g) => (
            <div className="sum-group" key={g.vendorId}>
              <strong>{g.vendorName}</strong>
              {g.items.map((i) => (
                <div className="sum-row small" key={i.productId}><span>{i.quantity} x {i.name}</span><span>{money(i.unitPriceCents * i.quantity, summary.currency)}</span></div>
              ))}
              <div className="sum-row small"><span>Platform fee ({feePercent}%)</span><span>{money(g.feeCents, summary.currency)}</span></div>
              <div className="sum-row"><span>Seller total</span><strong>{money(g.totalCents, summary.currency)}</strong></div>
            </div>
          ))}
          {summary && (
            <>
              {summary.currency === 'zar' && <p className="muted small">Exchange rate: 1 USD = {Number(summary.exchangeRate).toFixed(4)} ZAR.</p>}
              <div className="sum-row sum-total"><span>Total to pay</span><strong>{money(summary.totalCents, summary.currency)}</strong></div>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
