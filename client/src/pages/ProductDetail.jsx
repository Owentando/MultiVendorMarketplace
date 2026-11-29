import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import api, { errMsg } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useCart } from '../context/CartContext.jsx'
import { useCurrency } from '../context/CurrencyContext.jsx'
import { ProductImage, Stars } from '../components/ProductCard.jsx'
import { Notice } from '../components/ui.jsx'
import { day, money } from '../utils/format.js'

export default function ProductDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { add } = useCart()
  const { currency, convertCents } = useCurrency()
  const navigate = useNavigate()
  const [product, setProduct] = useState(null)
  const [reviews, setReviews] = useState([])
  const [error, setError] = useState('')
  const [qty, setQty] = useState(1)
  const [selectedColor, setSelectedColor] = useState('')
  const [added, setAdded] = useState(false)
  const [review, setReview] = useState({ rating: 5, comment: '' })
  const [reviewMsg, setReviewMsg] = useState({ kind: 'info', text: '' })

  const load = () =>
    api.get(`/products/${id}`).then((r) => {
      setProduct(r.data.product)
      setSelectedColor(r.data.product.colors?.[0] || '')
      setReviews(r.data.reviews)
    }).catch((e) => setError(errMsg(e)))

  useEffect(() => { load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id])

  if (error) return <div className="container narrow"><Notice kind="error">{error}</Notice><Link to="/products">Back to products</Link></div>
  if (!product) return <div className="container"><p className="muted">Loading...</p></div>

  const canBuy = user?.role === 'buyer'
  const addToCart = () => { add(product, qty, selectedColor); setAdded(true) }

  const submitReview = async (e) => {
    e.preventDefault()
    try {
      await api.post(`/products/${id}/reviews`, review)
      setReviewMsg({ kind: 'ok', text: 'Thanks, your review is posted.' })
      load()
    } catch (err) {
      setReviewMsg({ kind: 'error', text: errMsg(err) })
    }
  }

  return (
    <div className="container section">
      <p className="crumbs"><Link to="/products">Products</Link> / {product.category || 'Uncategorised'}</p>
      <div className="detail">
        <ProductImage className="detail-img" src={product.images?.[0]} name={product.name} />
        <div>
          <h1>{product.name}</h1>
          <p className="muted">Sold by <strong>{product.vendor_name}</strong></p>
          <Stars value={product.rating} count={product.review_count} />
          <p className="price price-lg">{money(convertCents(product.price_cents), currency)}</p>
          <p className={product.stock > 0 ? 'stock-ok' : 'stock-out'}>
            {product.stock === 0 ? 'Sold out' : product.stock <= 5 ? `Only ${product.stock} left in stock` : 'In stock'}
          </p>

          {product.colors?.length > 0 && (
            <label className="color-select">
              Color
              <select value={selectedColor} onChange={(e) => { setSelectedColor(e.target.value); setAdded(false) }}>
                {product.colors.map((color) => <option key={color} value={color}>{color}</option>)}
              </select>
            </label>
          )}
          {canBuy && product.stock > 0 && (
            <div className="buy-row">
              <label className="inline">Quantity
                <input type="number" min="1" max={product.stock} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(product.stock, Number(e.target.value) || 1)))} />
              </label>
              <button className="btn btn-primary" onClick={addToCart}>Add to cart</button>
              {added && <button className="btn btn-ghost" onClick={() => navigate('/cart')}>View cart</button>}
            </div>
          )}
          {added && user?.role === 'buyer' && <Notice kind="ok">Added to your cart.</Notice>}
          {!user && product.stock > 0 && <Notice><Link to="/login">Log in</Link> or <Link to="/register">create an account</Link> to add this item to your cart.</Notice>}
          {user && user.role !== 'buyer' && <Notice>Only buyer accounts can add items to the cart.</Notice>}

          <p className="escrow-note"><ShieldCheck size={18} aria-hidden="true" /> Your payment is held until you confirm this order arrived.</p>
          <h2 className="h3">About this product</h2>
          <p className="prose">{product.description || 'The seller has not added a description yet.'}</p>
        </div>
      </div>

      <section className="section">
        <h2>Reviews</h2>
        {reviews.length === 0 && <p className="muted">No reviews yet.</p>}
        {reviews.map((r) => (
          <article className="review" key={r.id}>
            <Stars value={r.rating} />
            <p>{r.comment}</p>
            <p className="muted small">{r.buyer_name} on {day(r.created_at)}</p>
          </article>
        ))}
        {user?.role === 'buyer' && (
          <form className="card form-stack" onSubmit={submitReview}>
            <h3>Review this product</h3>
            <label>Rating
              <select value={review.rating} onChange={(e) => setReview({ ...review, rating: Number(e.target.value) })}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
              </select>
            </label>
            <label>Comment
              <textarea rows="3" value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} />
            </label>
            <Notice kind={reviewMsg.kind}>{reviewMsg.text}</Notice>
            <button className="btn btn-primary">Post review</button>
          </form>
        )}
      </section>
    </div>
  )
}
