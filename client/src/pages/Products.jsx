import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { errMsg } from '../services/api.js'
import ProductCard from '../components/ProductCard.jsx'
import { Empty, Notice } from '../components/ui.jsx'
import { useCurrency } from '../context/CurrencyContext.jsx'

// All filters live in the URL, so a filtered view can be bookmarked or shared.
export default function Products() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState({ products: [], pagination: { total: 0, pages: 1, page: 1 }, facets: { categories: [] } })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState(params.get('q') || '')
  const { currency } = useCurrency()

  const get = (k, d = '') => params.get(k) || d
  const set = (changes) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v === null || v === false) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in changes)) next.delete('page') // a new filter starts again from page 1
    setParams(next)
  }

  const key = params.toString()
  useEffect(() => {
    setLoading(true)
    api
      .get('/products', { params: { ...Object.fromEntries(params), currency } })
      .then((r) => { setData(r.data); setError('') })
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, currency])

  const { pagination, facets } = data

  return (
    <div className="container section">
      <h1 className="page-title">{get('q') ? `Results for "${get('q')}"` : 'All products'}</h1>
      <div className="shop-layout">
        <aside className="filters" aria-label="Filters">
          <form onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() }) }}>
            <label htmlFor="q">Search</label>
            <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or description" />
          </form>

          <fieldset>
            <legend>Category</legend>
            <button className={`filter-opt ${!get('category') ? 'on' : ''}`} onClick={() => set({ category: '' })}>All categories</button>
            {facets.categories.map((c) => (
              <button key={c.slug} className={`filter-opt ${get('category') === c.slug ? 'on' : ''}`} onClick={() => set({ category: c.slug })}>
                {c.name} <span className="muted">{c.count}</span>
              </button>
            ))}
          </fieldset>

          <fieldset>
            <legend>Price ({currency})</legend>
            <div className="row">
              <input type="number" min="0" placeholder="Min" aria-label="Minimum price" defaultValue={get('minPrice')} onBlur={(e) => set({ minPrice: e.target.value })} />
              <input type="number" min="0" placeholder="Max" aria-label="Maximum price" defaultValue={get('maxPrice')} onBlur={(e) => set({ maxPrice: e.target.value })} />
            </div>
          </fieldset>

          <fieldset>
            <legend>Rating</legend>
            <select value={get('minRating')} onChange={(e) => set({ minRating: e.target.value })} aria-label="Minimum rating">
              <option value="">Any rating</option>
              <option value="4.5">4.5 stars and up</option>
              <option value="4">4 stars and up</option>
              <option value="3">3 stars and up</option>
            </select>
          </fieldset>

          <label className="check">
            <input type="checkbox" checked={get('inStock') === 'true'} onChange={(e) => set({ inStock: e.target.checked ? 'true' : '' })} />
            In stock only
          </label>

          <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setParams({}) }}>Clear all filters</button>
        </aside>

        <div>
          <div className="list-head">
            <p className="muted">{loading ? 'Loading...' : `${pagination.total} product${pagination.total === 1 ? '' : 's'}`}</p>
            <label className="inline">
              Sort by
              <select value={get('sort', get('q') ? 'relevance' : 'newest')} onChange={(e) => set({ sort: e.target.value })}>
                {get('q') && <option value="relevance">Best match</option>}
                <option value="newest">Newest</option>
                <option value="popular">Most popular</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="rating">Top rated</option>
              </select>
            </label>
          </div>

          <Notice kind="error">{error}</Notice>
          {!loading && !error && data.products.length === 0 ? (
            <Empty title="No products match these filters">Try a different search, or clear the filters.</Empty>
          ) : (
            <div className="grid-products">{data.products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
          )}

          {pagination.pages > 1 && (
            <nav className="pagination" aria-label="Pages">
              <button className="btn btn-ghost btn-sm" disabled={pagination.page <= 1} onClick={() => set({ page: pagination.page - 1 })}>Previous</button>
              <span>Page {pagination.page} of {pagination.pages}</span>
              <button className="btn btn-ghost btn-sm" disabled={pagination.page >= pagination.pages} onClick={() => set({ page: pagination.page + 1 })}>Next</button>
            </nav>
          )}
        </div>
      </div>
    </div>
  )
}
