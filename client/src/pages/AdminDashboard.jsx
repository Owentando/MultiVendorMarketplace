import { useCallback, useEffect, useState } from 'react'
import api, { errMsg } from '../services/api.js'
import { DataTable, Notice, StatusBadge, Tabs } from '../components/ui.jsx'
import { dateTime, day, money } from '../utils/format.js'

// Loads a list from the API and reloads after every action.
function useList(url, key) {
  const [rows, setRows] = useState([])
  const load = useCallback(() => api.get(url).then((r) => setRows(r.data[key])), [url, key])
  useEffect(() => { load() }, [load])
  return [rows, load]
}

function Overview() {
  const [data, setData] = useState(null)
  useEffect(() => { api.get('/admin/stats').then((r) => setData(r.data)) }, [])
  if (!data) return null
  const t = data.totals
  const max = Math.max(1, ...data.ordersPerDay.map((d) => d.orders))
  return (
    <>
      <div className="stats">
        {[['Platform revenue (USD equivalent)', money(t.platform_revenue_cents)], ['Held in escrow (USD equivalent)', money(t.escrow_held_cents)], ['Orders', t.total_orders], ['Users', t.total_users],
          ['Open disputes', t.open_disputes], ['Pending payouts', t.pending_payouts], ['Vendors to review', t.pending_vendors]].map(([l, v]) => (
          <div className="stat" key={l}><span className="muted small">{l}</span><strong>{v}</strong></div>
        ))}
      </div>
      <h2 className="h3">Orders per day (last 30 days)</h2>
      <p className="muted small">Revenue figures are shown as USD equivalents using the exchange rate saved with each order.</p>
      {data.ordersPerDay.length === 0 ? <p className="muted">No orders yet.</p> : (
        <ul className="bars">
          {data.ordersPerDay.map((d) => (
            <li key={d.day}><span className="small">{day(d.day)}</span><span className="bar" style={{ width: `${(d.orders / max) * 100}%` }} /><span className="small">{d.orders} orders, {money(d.revenue_cents)}</span></li>
          ))}
        </ul>
      )}
      <h2 className="h3">Revenue per vendor</h2>
      <DataTable rows={data.revenuePerVendor.map((v, i) => ({ ...v, id: i }))} columns={[
        { key: 'vendor_name', label: 'Vendor' }, { key: 'orders', label: 'Orders' }, { key: 'revenue_cents', label: 'Revenue', money: true },
      ]} />
    </>
  )
}

function Vendors({ run }) {
  const [rows, load] = useList('/admin/vendors', 'vendors')
  return (
    <DataTable empty="No vendors yet." rows={rows.map((r) => ({ ...r, id: r.user_id }))} columns={[
      { key: 'business_name', label: 'Business' }, { key: 'email', label: 'Owner email' }, { key: 'tax_id', label: 'Tax ID' },
      { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v.status} /> },
      { key: 'actions', label: '', render: (v) => (
        <div className="actions">
          {v.status !== 'APPROVED' && <button className="btn btn-primary btn-sm" onClick={() => run(() => api.patch(`/admin/vendors/${v.user_id}`, { status: 'APPROVED' }), 'Vendor approved.', load)}>Approve</button>}
          {v.status !== 'REJECTED' && <button className="btn btn-ghost btn-sm" onClick={() => { const reason = window.prompt('Reason for rejecting?'); if (reason) run(() => api.patch(`/admin/vendors/${v.user_id}`, { status: 'REJECTED', reason }), 'Vendor rejected.', load) }}>Reject</button>}
        </div>
      ) },
    ]} />
  )
}

function Products({ run }) {
  const [rows, load] = useList('/admin/products', 'products')
  return (
    <DataTable rows={rows} columns={[
      { key: 'name', label: 'Product' }, { key: 'vendor_name', label: 'Vendor' }, { key: 'price_cents', label: 'Price', money: true }, { key: 'stock', label: 'Stock' },
      { key: 'status', label: 'Status', render: (p) => <>{p.status}{p.is_flagged && <span className="badge status-DISPUTED">Flagged</span>}</> },
      { key: 'actions', label: '', render: (p) => p.status === 'REMOVED' ? null : (
        <div className="actions">
          <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.patch(`/admin/products/${p.id}/flag`, { flagged: !p.is_flagged, reason: p.is_flagged ? null : window.prompt('Why flag this product?') || 'Flagged by admin' }), p.is_flagged ? 'Flag removed.' : 'Product flagged and hidden.', load)}>{p.is_flagged ? 'Unflag' : 'Flag'}</button>
          <button className="btn btn-danger btn-sm" onClick={() => window.confirm(`Remove "${p.name}" from the marketplace?`) && run(() => api.delete(`/admin/products/${p.id}`), 'Product removed.', load)}>Remove</button>
        </div>
      ) },
    ]} />
  )
}

function Orders() {
  const [rows] = useList('/admin/orders', 'orders')
  return (
    <DataTable rows={rows} columns={[
    { key: 'id', label: 'Order' }, { key: 'buyer_name', label: 'Buyer' }, { key: 'vendor_name', label: 'Vendor' },
    { key: 'subtotal_cents', label: 'Vendor share', money: 'currency' }, { key: 'fee_cents', label: 'Fee', money: 'currency' }, { key: 'total_cents', label: 'Total', money: 'currency' },
      { key: 'status', label: 'Status', render: (o) => <StatusBadge status={o.status} /> }, { key: 'created_at', label: 'Placed', render: (o) => dateTime(o.created_at) },
    ]} />
  )
}

function Disputes({ run }) {
  const [rows, load] = useList('/admin/disputes', 'disputes')
  const resolve = (d, decision) => {
    const note = window.prompt(decision === 'approve' ? 'Note for the buyer (optional)' : 'Why is the request rejected?') || ''
    run(() => api.post(`/admin/disputes/${d.id}/resolve`, { decision, note }), decision === 'approve' ? 'Dispute approved.' : 'Request rejected.', load)
  }
  return (
    <DataTable empty="No refund requests." rows={rows} columns={[
      { key: 'order_id', label: 'Order' }, { key: 'buyer_name', label: 'Buyer' }, { key: 'vendor_name', label: 'Vendor' },
      { key: 'total_cents', label: 'Amount', money: 'currency' }, { key: 'reason', label: 'Reason' },
      { key: 'status', label: 'Status', render: (d) => <StatusBadge status={d.status} /> },
      { key: 'actions', label: '', render: (d) => d.status === 'OPEN' && (
        <div className="actions">
          <button className="btn btn-primary btn-sm" onClick={() => resolve(d, 'approve')}>Approve refund</button>
          <button className="btn btn-ghost btn-sm" onClick={() => resolve(d, 'reject')}>Reject</button>
        </div>
      ) },
    ]} />
  )
}

function Payouts({ run }) {
  const [rows, load] = useList('/admin/payouts', 'payouts')
  return (
    <DataTable empty="No payouts yet." rows={rows} columns={[
      { key: 'id', label: 'Payout' }, { key: 'order_id', label: 'Order' }, { key: 'vendor_name', label: 'Vendor' }, { key: 'amount_cents', label: 'Amount', money: 'currency' },
      { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> }, { key: 'note', label: 'Note' },
      { key: 'actions', label: '', render: (p) => p.status === 'PENDING' && (
        <div className="actions">
          <button className="btn btn-primary btn-sm" onClick={() => run(() => api.post(`/admin/payouts/${p.id}/approve`), 'Payout approved and queued for release.', load)}>Approve</button>
          <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.post(`/admin/payouts/${p.id}/reject`, { note: window.prompt('Reason?') || '' }), 'Payout rejected.', load)}>Reject</button>
        </div>
      ) },
    ]} />
  )
}

function Ledger() {
  const [rows] = useList('/admin/ledger', 'entries')
  return (
    <DataTable empty="No transactions yet." rows={rows} columns={[
      { key: 'id', label: '#' }, { key: 'order_id', label: 'Order' }, { key: 'entry_type', label: 'Type' },
      { key: 'amount_cents', label: 'Amount', money: 'currency' }, { key: 'description', label: 'Description' }, { key: 'created_at', label: 'When', render: (e) => dateTime(e.created_at) },
    ]} />
  )
}

function Users({ run }) {
  const [rows, load] = useList('/admin/users', 'users')
  return (
    <DataTable rows={rows} columns={[
      { key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' },
      { key: 'is_active', label: 'Active', render: (u) => (u.is_active ? 'Yes' : 'No') },
      { key: 'actions', label: '', render: (u) => u.role !== 'admin' && (
        <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.patch(`/admin/users/${u.id}/active`, { active: !u.is_active }), u.is_active ? 'User deactivated.' : 'User reactivated.', load)}>{u.is_active ? 'Deactivate' : 'Reactivate'}</button>
      ) },
    ]} />
  )
}

export default function AdminDashboard() {
  const [tab, setTab] = useState('overview')
  const [msg, setMsg] = useState({ kind: 'info', text: '' })

  const run = async (fn, okText, after) => {
    try {
      const response = await fn()
      setMsg({ kind: 'ok', text: response?.data?.demoPayment ? 'Dispute approved (demo payment).' : okText })
      after?.()
    } catch (err) { setMsg({ kind: 'error', text: errMsg(err) }) }
  }

  return (
    <div className="container section">
      <div className="section-head">
        <h1 className="page-title">Admin</h1>
        <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.post('/admin/reindex'), 'Search index rebuild queued.')}>Rebuild search index</button>
      </div>
      <Tabs active={tab} onChange={(t) => { setTab(t); setMsg({ kind: 'info', text: '' }) }} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'vendors', label: 'Vendors' }, { id: 'products', label: 'Products' }, { id: 'orders', label: 'Orders' },
        { id: 'disputes', label: 'Disputes' }, { id: 'payouts', label: 'Payouts' }, { id: 'ledger', label: 'Ledger' }, { id: 'users', label: 'Users' },
      ]} />
      <Notice kind={msg.kind}>{msg.text}</Notice>
      <div className="tab-body" key={tab}>
        {tab === 'overview' && <Overview />}
        {tab === 'vendors' && <Vendors run={run} />}
        {tab === 'products' && <Products run={run} />}
        {tab === 'orders' && <Orders />}
        {tab === 'disputes' && <Disputes run={run} />}
        {tab === 'payouts' && <Payouts run={run} />}
        {tab === 'ledger' && <Ledger />}
        {tab === 'users' && <Users run={run} />}
      </div>
    </div>
  )
}
