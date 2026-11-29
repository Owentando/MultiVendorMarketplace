import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import api from '../services/api.js'
import ProductCard from '../components/ProductCard.jsx'

export default function Home() {
  const [featured, setFeatured] = useState([])
  const [categories, setCategories] = useState([])
  const [q, setQ] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api.get('/products', { params: { sort: 'popular', limit: 8 } }).then((r) => setFeatured(r.data.products)).catch(() => {})
    api.get('/categories').then((r) => setCategories(r.data.categories)).catch(() => {})
  }, [])

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div className="hero-copy">
            <p className="hero-kicker"><span aria-hidden="true" />A marketplace for independent sellers</p>
            <h1>Buy from many stalls.<br /><span>Pay once.</span></h1>
            <p className="lead">Fill one basket with products from different sellers. We hold your payment and only pay the seller after you confirm your order arrived.</p>
            <form className="hero-search" onSubmit={(e) => { e.preventDefault(); navigate(`/products?q=${encodeURIComponent(q)}`) }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try &quot;ceramic mug&quot; or &quot;keyboard&quot;" aria-label="Search products" />
              <button className="btn btn-primary">Search</button>
            </form>
            <p className="hero-assurance"><ShieldCheck size={17} aria-hidden="true" /> Buyer protection built into every order</p>
          </div>
          <aside className="hero-trust-card" aria-label="How payment protection works">
            <div className="hero-card-heading">
              <span className="hero-shield"><ShieldCheck size={24} aria-hidden="true" /></span>
              <div>
                <p className="hero-card-kicker">SHOP WITH CONFIDENCE</p>
                <h2>Protected at every step</h2>
              </div>
            </div>
            <ol className="steps">
              <li><strong>You pay</strong><span>Your payment is held securely by Mandi.</span></li>
              <li><strong>The seller ships</strong><span>Follow your order and tracking updates.</span></li>
              <li><strong>You confirm delivery</strong><span>The seller is paid after your order arrives.</span></li>
            </ol>
            <p className="hero-card-foot">One basket. One checkout. More great finds.</p>
          </aside>
        </div>
      </section>

      <section className="container section">
        <h2>Shop by category</h2>
        <div className="chips">
          {categories.map((c) => (
            <Link key={c.id} to={`/products?category=${c.slug}`} className="chip">
              {c.name} <span className="muted">{c.product_count}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>Popular right now</h2>
          <Link to="/products?sort=popular">See all products</Link>
        </div>
        {featured.length === 0 ? (
          <p className="muted">No products yet. If this is a fresh install, run <code>npm run seed</code> in the server folder.</p>
        ) : (
          <div className="grid-products">{featured.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        )}
      </section>
    </>
  )
}
