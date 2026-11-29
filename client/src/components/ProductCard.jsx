import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Star } from 'lucide-react'
import { money } from '../utils/format.js'
import { useCurrency } from '../context/CurrencyContext.jsx'

export function ProductImage({ src, name, className = '' }) {
  const [failedSrc, setFailedSrc] = useState('')
  return src && failedSrc !== src ? (
    <img className={className} src={src} alt={name} loading="lazy" onError={() => setFailedSrc(src)} />
  ) : (
    <div className={`img-fallback ${className}`} role="img" aria-label={`${name} image unavailable`}>{name?.[0]}</div>
  )
}

export function Stars({ value, count }) {
  const rounded = Math.round(value || 0)
  return (
    <span className="stars" aria-label={`Rated ${Number(value || 0).toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} fill={n <= rounded ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
      {count !== undefined && <span className="muted"> ({count})</span>}
    </span>
  )
}

export default function ProductCard({ product }) {
  const { currency, convertCents } = useCurrency()
  return (
    <Link to={`/products/${product.id}`} className="product-card">
      <div className="product-img">
        <ProductImage src={product.images?.[0]} name={product.name} />
        {product.stock === 0 && <span className="badge badge-out">Sold out</span>}
        {product.stock > 0 && product.stock <= 5 && <span className="badge badge-low">Only {product.stock} left</span>}
      </div>
      <div className="product-body">
        <h3>{product.name}</h3>
        <p className="muted small">{product.vendor_name}</p>
        <div className="product-meta">
          <span className="price">{money(convertCents(product.price_cents), currency)}</span>
          <Stars value={product.rating} count={product.review_count} />
        </div>
        {product.colors?.length > 0 && (
          <p className="product-colors">Colors: {product.colors.slice(0, 3).join(', ')}{product.colors.length > 3 ? ', +' + (product.colors.length - 3) : ''}</p>
        )}
      </div>
    </Link>
  )
}
