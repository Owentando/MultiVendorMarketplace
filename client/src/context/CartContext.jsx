import { createContext, useContext, useEffect, useMemo, useState } from 'react'

const CartContext = createContext(null)

// The cart lives in the browser. It only stores product ids and quantities that matter;
// prices shown here are a preview, the server re-prices everything at checkout.
export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mandi_cart')) || []
    } catch {
      return []
    }
  })

  useEffect(() => {
    localStorage.setItem('mandi_cart', JSON.stringify(items))
  }, [items])

  const value = useMemo(() => {
    const add = (product, quantity = 1, color = '') =>
      setItems((prev) => {
        const selectedColor = color || ''
        const found = prev.find((i) => i.productId === product.id && (i.color || '') === selectedColor)
        const otherColorQuantity = prev
          .filter((i) => i.productId === product.id && (i.color || '') !== selectedColor)
          .reduce((sum, i) => sum + i.quantity, 0)
        const availableStock = product.stock - otherColorQuantity
        if (availableStock <= (found ? found.quantity : 0)) return prev
        const next = Math.min((found ? found.quantity : 0) + quantity, availableStock)
        const line = {
          productId: product.id,
          color: selectedColor,
          name: product.name,
          priceCents: product.price_cents,
          image: product.images?.[0] || '',
          vendorId: product.vendor_id,
          vendorName: product.vendor_name,
          stock: product.stock,
          quantity: next,
        }
        return found
          ? prev.map((i) => (i.productId === product.id && (i.color || '') === selectedColor ? line : i))
          : [...prev, line]
      })
    const setQuantity = (productId, color, quantity) =>
      setItems((prev) =>
        prev.map((i) => {
          if (i.productId !== productId || (i.color || '') !== (color || '')) return i
          const otherColorQuantity = prev
            .filter((other) => other.productId === productId && (other.color || '') !== (color || ''))
            .reduce((sum, other) => sum + other.quantity, 0)
          return { ...i, quantity: Math.max(1, Math.min(quantity, Math.max(1, i.stock - otherColorQuantity))) }
        }),
      )
    const remove = (productId, color) =>
      setItems((prev) => prev.filter((i) => i.productId !== productId || (i.color || '') !== (color || '')))
    const clear = () => setItems([])

    // Group lines by vendor: each vendor becomes one "stall" in the cart and one order at checkout.
    const stalls = []
    for (const line of items) {
      let stall = stalls.find((s) => s.vendorId === line.vendorId)
      if (!stall) {
        stall = { vendorId: line.vendorId, vendorName: line.vendorName, lines: [], subtotalCents: 0 }
        stalls.push(stall)
      }
      stall.lines.push(line)
      stall.subtotalCents += line.priceCents * line.quantity
    }

    return {
      items,
      stalls,
      count: items.reduce((n, i) => n + i.quantity, 0),
      subtotalCents: stalls.reduce((n, s) => n + s.subtotalCents, 0),
      add,
      setQuantity,
      remove,
      clear,
    }
  }, [items])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext)
