import { Link, useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { useCart } from '../context/CartContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ProductImage } from '../components/ProductCard.jsx'
import { Empty, Notice } from '../components/ui.jsx'
import { money } from '../utils/format.js'
import { useCurrency } from '../context/CurrencyContext.jsx'

// Each seller is shown as its own "stall" under a striped awning. One stall becomes one order.
export default function Cart() {
  const { stalls, setQuantity, remove } = useCart()
  const { currency, convertCents } = useCurrency()
  const { user } = useAuth()
  const navigate = useNavigate()

  if (stalls.length === 0) {
    return (
      <div className="container narrow section">
        <Empty title="Your cart is empty">Browse the shop and add products from any seller.</Empty>
        <Link className="btn btn-primary" to="/products">Browse products</Link>
      </div>
    )
  }

  const checkout = () => navigate(user ? '/checkout' : '/login', { state: { from: '/checkout' } })

  return (
    <div className="container section">
      <h1 className="page-title">Your cart</h1>
      <div className="cart-layout">
        <div>
          {stalls.map((stall) => (
            <section className="stall" key={stall.vendorId}>
              <header className="stall-head"><h2>{stall.vendorName}</h2></header>
              {stall.lines.map((line) => (
                <div className="cart-line" key={`${line.productId}-${line.color || ''}`}>
                  <ProductImage className="cart-img" src={line.image} name={line.name} />
                  <div className="cart-info">
                    <Link to={`/products/${line.productId}`}>{line.name}</Link>
                    {line.color && <span className="muted small">Color: {line.color}</span>}
                    <span className="muted small">{money(convertCents(line.priceCents), currency)} each</span>
                  </div>
                  <label className="inline qty">
                    <span className="sr-only">Quantity for {line.name}{line.color ? ` in ${line.color}` : ''}</span>
                    <input type="number" min="1" max={line.stock} value={line.quantity} onChange={(e) => setQuantity(line.productId, line.color, Number(e.target.value) || 1)} />
                  </label>
                  <strong>{money(convertCents(line.priceCents) * line.quantity, currency)}</strong>
                  <button className="icon-btn" onClick={() => remove(line.productId, line.color)} aria-label={`Remove ${line.name}${line.color ? ` in ${line.color}` : ''}`}><Trash2 size={18} /></button>
                </div>
              ))}
              <footer className="stall-foot"><span>Subtotal for this seller</span><strong>{money(stall.lines.reduce((sum, line) => sum + convertCents(line.priceCents) * line.quantity, 0), currency)}</strong></footer>
            </section>
          ))}
        </div>

        <aside className="card summary">
          <h2 className="h3">Summary</h2>
          <div className="sum-row"><span>Items</span><strong>{money(stalls.reduce((sum, stall) => sum + stall.lines.reduce((stallSum, line) => stallSum + convertCents(line.priceCents) * line.quantity, 0), 0), currency)}</strong></div>
          <p className="muted small">The platform fee and final total are calculated at checkout.</p>
          {user && user.role !== 'buyer' && <Notice>Only buyer accounts can check out.</Notice>}
          <button className="btn btn-primary btn-block" onClick={checkout} disabled={user && user.role !== 'buyer'}>Go to checkout</button>
        </aside>
      </div>
    </div>
  )
}
