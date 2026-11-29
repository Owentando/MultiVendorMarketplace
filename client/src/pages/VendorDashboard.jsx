import { useCallback, useEffect, useState } from 'react'
import api, { errMsg } from '../services/api.js'
import { DataTable, Empty, Notice, StatusBadge, Tabs } from '../components/ui.jsx'
import { dateTime, money } from '../utils/format.js'

const blankProduct = { name: '', description: '', price: '', stock: '', categoryId: '', images: '', colors: '' }

function Overview({ stats, profile }) {
  if (!stats) return null
  const cards = [
    ['Sales (USD equivalent)', money(stats.sales_cents)],
    ['Held in escrow (USD equivalent)', money(stats.in_escrow_cents)],
    ['Payouts pending (USD equivalent)', money(stats.pending_payout_cents)],
    ['Paid out (USD equivalent)', money(stats.paid_out_cents)],
    ['Orders to ship', stats.to_ship],
  ]
  return (
    <>
      {profile?.status === 'PENDING' && <Notice>Your business details are waiting for admin approval. You can add products once approved.</Notice>}
      {profile?.status === 'REJECTED' && <Notice kind="error">Your details were rejected: {profile.reject_reason}. Update them in the Business tab to try again.</Notice>}
      <div className="stats">{cards.map(([label, value]) => <div className="stat" key={label}><span className="muted small">{label}</span><strong>{value}</strong></div>)}</div>
    </>
  )
}

function Products({ categories, notify }) {
  const [products, setProducts] = useState([])
  const [form, setForm] = useState(blankProduct)
  const [editing, setEditing] = useState(null)
  const load = useCallback(() => api.get('/vendors/products').then((r) => setProducts(r.data.products)), [])
  useEffect(() => { load() }, [load])

  const bind = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })
  const reset = () => { setForm(blankProduct); setEditing(null) }

  const save = async (e) => {
    e.preventDefault()
    try {
      if (editing) await api.put(`/vendors/products/${editing}`, form)
      else await api.post('/vendors/products', form)
      notify('ok', editing ? 'Product updated.' : 'Product added.')
      reset()
      load()
    } catch (err) { notify('error', errMsg(err)) }
  }

  const edit = (p) => {
    setEditing(p.id)
    setForm({ name: p.name, description: p.description, price: (p.price_cents / 100).toFixed(2), stock: p.stock, categoryId: p.category_id || '', images: (p.images || []).join('\n'), colors: (p.colors || []).join(', ') })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const act = async (fn, text) => { try { const r = await fn(); notify('ok', r?.data?.message || text); load() } catch (err) { notify('error', errMsg(err)) } }

  return (
    <>
      <form className="card form-grid" onSubmit={save}>
        <h2 className="h3 span-2">{editing ? 'Edit product' : 'Add a product'}</h2>
        <label>Name<input required {...bind('name')} /></label>
        <label>Category
          <select {...bind('categoryId')}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
        <label>Price (USD)<input required inputMode="decimal" placeholder="19.99" {...bind('price')} /></label>
        <label>Stock<input required type="number" min="0" {...bind('stock')} /></label>
        <label className="span-2">Available colors (optional)<input placeholder="Black, White, Pink" {...bind('colors')} /></label>
        <p className="muted small span-2">Separate colors with commas. All color choices share the stock quantity and product photos.</p>
        <label className="span-2">Description<textarea rows="3" {...bind('description')} /></label>
        <label className="span-2">Image addresses (one per line)<textarea rows="2" placeholder="https://..." {...bind('images')} /></label>
        <div className="actions span-2">
          <button className="btn btn-primary">{editing ? 'Save changes' : 'Add product'}</button>
          {editing && <button type="button" className="btn btn-ghost" onClick={reset}>Cancel</button>}
        </div>
      </form>

      <DataTable
        empty="You have not listed any products yet."
        rows={products}
        columns={[
          { key: 'name', label: 'Product' },
          { key: 'price_cents', label: 'Price', money: true },
          { key: 'stock', label: 'Stock' },
          { key: 'status', label: 'Status', render: (p) => <>{p.status}{p.is_flagged && <span className="badge status-DISPUTED">Flagged</span>}</> },
          { key: 'actions', label: '', render: (p) => (
            <div className="actions">
              <button className="btn btn-ghost btn-sm" onClick={() => edit(p)}>Edit</button>
              <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.patch(`/vendors/products/${p.id}/archive`, { archived: p.status === 'ACTIVE' }), p.status === 'ACTIVE' ? 'Archived.' : 'Restored.')}>{p.status === 'ACTIVE' ? 'Archive' : 'Restore'}</button>
              <button className="btn btn-danger btn-sm" onClick={() => window.confirm(`Delete "${p.name}"?`) && act(() => api.delete(`/vendors/products/${p.id}`), 'Deleted.')}>Delete</button>
            </div>
          ) },
        ]}
      />
    </>
  )
}

function Orders({ notify }) {
  const [orders, setOrders] = useState(null)
  const [tracking, setTracking] = useState({})
  const load = useCallback(() => api.get('/vendors/orders').then((r) => setOrders(r.data.orders)), [])
  useEffect(() => { load() }, [load])

  const ship = async (id) => {
    try { await api.patch(`/vendors/orders/${id}/ship`, { trackingNumber: tracking[id] || '' }); notify('ok', `Order #${id} marked as shipped.`); load() }
    catch (err) { notify('error', errMsg(err)) }
  }

  if (!orders) return null
  if (!orders.length) return <Empty title="No orders yet">Paid orders from buyers will appear here.</Empty>
  return orders.map((o) => (
    <article className="card order" key={o.id}>
      <header className="order-head">
        <div><h2 className="h3">Order #{o.id} for {o.buyer_name}</h2><p className="muted small">{dateTime(o.created_at)}</p></div>
        <StatusBadge status={o.status} />
      </header>
      <ul className="order-items">
        {o.items?.map((i, n) => <li key={n}><span>{i.quantity} x {i.name}{i.color ? ` · ${i.color}` : ''}</span><span>{money(i.unitPriceCents * i.quantity, o.currency)}</span></li>)}
        <li className="total"><span>You receive</span><strong>{money(o.subtotal_cents, o.currency)}</strong></li>
      </ul>
      <p className="small muted">Ship to: {o.shipping_address}</p>
      {o.tracking_number && <p className="small">Tracking: <strong>{o.tracking_number}</strong></p>}
      {o.status === 'PAID' && (
        <div className="actions">
          <input placeholder="Tracking number (optional)" aria-label="Tracking number" value={tracking[o.id] || ''} onChange={(e) => setTracking({ ...tracking, [o.id]: e.target.value })} />
          <button className="btn btn-primary btn-sm" onClick={() => ship(o.id)}>Mark as shipped</button>
        </div>
      )}
    </article>
  ))
}

function Payouts() {
  const [payouts, setPayouts] = useState([])
  useEffect(() => { api.get('/vendors/payouts').then((r) => setPayouts(r.data.payouts)) }, [])
  return (
    <>
      <p className="muted">A payout is created when the buyer confirms delivery. An admin approves it, then it is released to you.</p>
      <DataTable empty="No payouts yet." rows={payouts} columns={[
        { key: 'id', label: 'Payout' }, { key: 'order_id', label: 'Order' },
        { key: 'amount_cents', label: 'Amount', money: 'currency' },
        { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
        { key: 'updated_at', label: 'Updated', render: (p) => dateTime(p.updated_at) },
      ]} />
    </>
  )
}

function Business({ profile, reload, notify }) {
  const [form, setForm] = useState({ businessName: '', taxId: '', bankAccount: '', stripeAccountId: '' })
  useEffect(() => {
    if (profile) setForm({ businessName: profile.business_name, taxId: profile.tax_id, bankAccount: profile.bank_account, stripeAccountId: profile.stripe_account_id || '' })
  }, [profile])
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })
  const save = async (e) => {
    e.preventDefault()
    try { await api.put('/vendors/me', form); notify('ok', 'Business details saved.'); reload() } catch (err) { notify('error', errMsg(err)) }
  }
  return (
    <form className="card form-stack" onSubmit={save}>
      <h2 className="h3">Business details <StatusBadge status={profile?.status || 'PENDING'} /></h2>
      <label>Business name<input required {...bind('businessName')} /></label>
      <label>Tax ID<input required {...bind('taxId')} /></label>
      <label>Bank account (placeholder)<input required {...bind('bankAccount')} /></label>
      <label>Stripe connected account id (optional)<input placeholder="acct_..." {...bind('stripeAccountId')} />
        <span className="muted small">With a test connected account here, payouts are real Stripe transfers. Without one they are recorded as simulated.</span>
      </label>
      <button className="btn btn-primary">Save details</button>
    </form>
  )
}

export default function VendorDashboard() {
  const [tab, setTab] = useState('overview')
  const [stats, setStats] = useState(null)
  const [profile, setProfile] = useState(null)
  const [categories, setCategories] = useState([])
  const [msg, setMsg] = useState({ kind: 'info', text: '' })
  const notify = (kind, text) => setMsg({ kind, text })

  const loadProfile = useCallback(() => api.get('/vendors/me').then((r) => setProfile(r.data.profile)), [])
  useEffect(() => {
    loadProfile()
    api.get('/vendors/stats').then((r) => setStats(r.data.stats))
    api.get('/categories').then((r) => setCategories(r.data.categories))
  }, [loadProfile, tab])

  return (
    <div className="container section">
      <h1 className="page-title">{profile?.business_name || 'Vendor dashboard'}</h1>
      <Tabs active={tab} onChange={(t) => { setTab(t); setMsg({ kind: 'info', text: '' }) }} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'products', label: 'Products' }, { id: 'orders', label: 'Orders', badge: stats?.to_ship },
        { id: 'payouts', label: 'Payouts' }, { id: 'business', label: 'Business' },
      ]} />
      <Notice kind={msg.kind}>{msg.text}</Notice>
      <div className="tab-body">
        {tab === 'overview' && <Overview stats={stats} profile={profile} />}
        {tab === 'products' && <Products categories={categories} notify={notify} />}
        {tab === 'orders' && <Orders notify={notify} />}
        {tab === 'payouts' && <Payouts />}
        {tab === 'business' && <Business profile={profile} reload={loadProfile} notify={notify} />}
      </div>
    </div>
  )
}
