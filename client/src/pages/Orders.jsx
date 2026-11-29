import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api, { errMsg } from '../services/api.js'
import { Empty, Notice, StatusBadge } from '../components/ui.jsx'
import { dateTime, money } from '../utils/format.js'

const STATUS_HELP = {
  PENDING: 'Waiting for payment.',
  PAID: 'Paid. Your money is held until you confirm delivery.',
  SHIPPED: 'On its way. Confirm once it arrives.',
  DELIVERED: 'Delivered. The seller has been paid or will be soon.',
  DISPUTED: 'Your refund request is being reviewed by an admin.',
  REFUNDED: 'Refunded to your card.',
  CANCELLED: 'Cancelled.',
}

function OrderCard({ order, reload, setMessage }) {
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(false)
  const [events, setEvents] = useState(null)

  const run = async (fn, okText) => {
    try {
      await fn()
      setMessage({ kind: 'ok', text: okText })
      reload()
    } catch (err) {
      setMessage({ kind: 'error', text: errMsg(err) })
    }
  }

  const loadHistory = async () => {
    if (events) return setEvents(null)
    const r = await api.get(`/orders/${order.id}`)
    setEvents(r.data.events)
  }

  const canRefund = ['PAID', 'SHIPPED', 'DELIVERED'].includes(order.status)

  return (
    <article className="card order">
      <header className="order-head">
        <div>
          <h2 className="h3">Order #{order.id} from {order.vendor_name}</h2>
          <p className="muted small">{dateTime(order.created_at)}</p>
        </div>
        <StatusBadge status={order.status} />
      </header>
      <p className="muted small">{STATUS_HELP[order.status]}</p>

      <ul className="order-items">
        {order.items?.map((i, n) => (
          <li key={n}><span>{i.quantity} x <Link to={`/products/${i.productId}`}>{i.name}</Link>{i.color && <span className="muted small"> · {i.color}</span>}</span><span>{money(i.unitPriceCents * i.quantity, order.currency)}</span></li>
        ))}
        <li className="muted"><span>Platform fee</span><span>{money(order.fee_cents, order.currency)}</span></li>
        <li className="total"><span>Total</span><strong>{money(order.total_cents, order.currency)}</strong></li>
      </ul>

      {order.tracking_number && <p className="small">Tracking number: <strong>{order.tracking_number}</strong></p>}
      {order.dispute && <Notice kind={order.dispute.status === 'REJECTED' ? 'error' : 'info'}>Refund request {order.dispute.status.toLowerCase()}: "{order.dispute.reason}"{order.dispute.adminNote ? ` Admin note: ${order.dispute.adminNote}` : ''}</Notice>}

      <div className="actions">
        {order.status === 'SHIPPED' && <button className="btn btn-primary btn-sm" onClick={() => run(() => api.post(`/orders/${order.id}/confirm-delivery`), 'Thanks, delivery confirmed.')}>Confirm delivery</button>}
        {order.status === 'PENDING' && <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.post(`/orders/${order.id}/cancel`), 'Order cancelled.')}>Cancel order</button>}
        {canRefund && !asking && <button className="btn btn-ghost btn-sm" onClick={() => setAsking(true)}>Request refund</button>}
        <button className="btn btn-ghost btn-sm" onClick={loadHistory}>{events ? 'Hide history' : 'Order history'}</button>
      </div>

      {asking && (
        <form className="form-stack" onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/orders/${order.id}/refund-request`, { reason }), 'Refund request sent.'); setAsking(false) }}>
          <label>What went wrong?<textarea required rows="2" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="actions"><button className="btn btn-danger btn-sm">Send refund request</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking(false)}>Never mind</button></div>
        </form>
      )}

      {events && (
        <ol className="timeline">
          {events.map((e, i) => (
            <li key={i}><strong>{e.from_status ? `${e.from_status} to ${e.to_status}` : e.to_status}</strong> by {e.actor_role} <span className="muted small">{dateTime(e.created_at)}{e.note ? ` - ${e.note}` : ''}</span></li>
          ))}
        </ol>
      )}
    </article>
  )
}

export default function Orders() {
  const [params] = useSearchParams()
  const [orders, setOrders] = useState(null)
  const [message, setMessage] = useState({ kind: 'info', text: params.get('placed') ? 'Payment received. Your orders will show as Paid in a moment.' : '' })

  const load = useCallback(() => api.get('/orders').then((r) => setOrders(r.data.orders)).catch((e) => setMessage({ kind: 'error', text: errMsg(e) })), [])
  useEffect(() => { load() }, [load])

  // Right after paying, the webhook may still be in flight: refresh once shortly after.
  useEffect(() => {
    if (!params.get('placed')) return
    const t = setTimeout(load, 3000)
    return () => clearTimeout(t)
  }, [params, load])

  return (
    <div className="container narrow-wide section">
      <h1 className="page-title">My orders</h1>
      <Notice kind={message.kind}>{message.text}</Notice>
      {orders && orders.length === 0 && <Empty title="No orders yet">When you buy something it will appear here.</Empty>}
      {orders?.map((o) => <OrderCard key={o.id} order={o} reload={load} setMessage={setMessage} />)}
    </div>
  )
}
