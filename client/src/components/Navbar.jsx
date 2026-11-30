import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Search, ShoppingBasket, Store } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useCart } from '../context/CartContext.jsx'
import { useCurrency } from '../context/CurrencyContext.jsx'

export default function Navbar() {
  const { user, logout } = useAuth()
  const { count } = useCart()
  const { currency, rates, rateError, setCurrency } = useCurrency()
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  const submit = (e) => {
    e.preventDefault()
    navigate(`/products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
  }

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand">
          <Store size={22} aria-hidden="true" /> Mandi
        </Link>

        <form className="nav-search" onSubmit={submit} role="search">
          <Search size={16} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />
        </form>

        <nav className="nav-links" aria-label="Main">
          <label className="currency-control">
            <span className="sr-only">Display and checkout currency</span>
            <select aria-label="Display and checkout currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="USD">USD</option>
              <option value="ZAR" disabled={!rates.ZAR}>ZAR</option>
            </select>
          </label>
          {currency === 'ZAR' && rates.ZAR && <span className="currency-rate small">1 USD ≈ {rates.ZAR.toFixed(2)} ZAR</span>}
          <NavLink to="/products">Shop</NavLink>
          <NavLink to="/privacy">Privacy</NavLink>
          {user?.role === 'buyer' && <NavLink to="/orders">My orders</NavLink>}
          {user?.role === 'vendor' && <NavLink to="/vendor">Vendor dashboard</NavLink>}
          {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          {(!user || user.role === 'buyer') && (
            <NavLink to="/cart" className="cart-link" aria-label={`Cart, ${count} items`}>
              <ShoppingBasket size={18} aria-hidden="true" />
              Cart
              {count > 0 && <span className="cart-count">{count}</span>}
            </NavLink>
          )}
          {user ? (
            <>
              <NavLink to="/profile">{user.name.split(' ')[0]}</NavLink>
              <button className="btn btn-ghost btn-sm" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <Link to="/register" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
        </nav>
      </div>
      {rateError && <p className="currency-warning small" role="status">ZAR exchange rates are unavailable. USD remains available.</p>}
    </header>
  )
}
